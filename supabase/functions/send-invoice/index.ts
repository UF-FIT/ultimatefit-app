// Envia por email ao aluno a fatura-recibo emitida no FIZ (PDF carregado na app).
// O PDF não fica guardado (o original está no FIZ); só se regista o envio em payment_invoices.
import { createClient } from 'npm:@supabase/supabase-js@2.111.0'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

function getKey(jsonName: string, legacyName: string) {
  const raw = Deno.env.get(jsonName)
  if (raw) {
    try { const parsed = JSON.parse(raw); return String(parsed.default ?? Object.values(parsed)[0] ?? '') } catch { return raw }
  }
  return Deno.env.get(legacyName) || ''
}
const esc = (v: unknown) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const monthLabel = (period: string) =>
  new Date(period.slice(0, 7) + '-01T12:00:00Z').toLocaleDateString('pt-PT', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const validEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const secretKey = getKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY')
  const publicKey = getKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY')
  const resendApiKey = Deno.env.get('RESEND_API_KEY') || ''
  const mailFrom = Deno.env.get('NOTIFICATION_EMAIL_FROM') || 'ULTIMATE FIT <no-reply@auth.ultimatefit.pt>'
  if (!supabaseUrl || !secretKey || !publicKey) return json({ error: 'Configuração Supabase em falta.' }, 500)
  if (!resendApiKey) return json({ error: 'RESEND_API_KEY não configurada.' }, 500)

  const authHeader = req.headers.get('Authorization') || ''
  const token = authHeader.replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'Sessão em falta.' }, 401)
  const admin = createClient(supabaseUrl, secretKey, { auth: { autoRefreshToken: false, persistSession: false } })
  const asUser = createClient(supabaseUrl, publicKey, { global: { headers: { Authorization: 'Bearer ' + token } }, auth: { persistSession: false } })
  const { data: userData, error: userError } = await admin.auth.getUser(token)
  if (userError || !userData.user) return json({ error: 'Sessão inválida.' }, 401)
  const userId = userData.user.id

  let body: { source?: string; payment_id?: string; invoice_number?: string; pdf_base64?: string }
  try { body = await req.json() } catch { return json({ error: 'Pedido inválido.' }, 400) }
  const source = body.source
  const paymentId = String(body.payment_id || '')
  const invoiceNumber = String(body.invoice_number || '').trim()
  if (source !== 'pt' && source !== 'pilates') return json({ error: 'Tipo de pagamento inválido.' }, 400)
  if (!/^[0-9a-f-]{36}$/i.test(paymentId)) return json({ error: 'Pagamento inválido.' }, 400)
  if (!invoiceNumber || invoiceNumber.length > 60) return json({ error: 'Indica o número da fatura.' }, 400)

  let pdf: Uint8Array
  try { pdf = Uint8Array.from(atob(String(body.pdf_base64 || '')), (c) => c.charCodeAt(0)) } catch { return json({ error: 'Ficheiro inválido.' }, 400) }
  if (pdf.length < 100 || pdf.length > 5 * 1024 * 1024) return json({ error: 'O PDF tem de ter até 5 MB.' }, 400)
  if (String.fromCharCode(...pdf.slice(0, 5)) !== '%PDF-') return json({ error: 'O ficheiro tem de ser o PDF da fatura.' }, 400)

  let recipient = '', name = '', description = '', ownerId = userId
  if (source === 'pt') {
    const { data: payment } = await asUser.from('student_payments').select('id,owner_id,student_id,kind,period,description,status').eq('id', paymentId).maybeSingle()
    if (!payment || payment.owner_id !== userId) return json({ error: 'Sem permissão para este pagamento.' }, 403)
    const { data: canManage } = await asUser.rpc('payment_can_manage', { p_student: payment.student_id })
    if (!canManage) return json({ error: 'Sem permissão para este aluno.' }, 403)
    const { data: perm } = await admin.from('student_module_permissions').select('invoice_enabled').eq('owner_id', userId).eq('student_id', payment.student_id).maybeSingle()
    if (!perm?.invoice_enabled) return json({ error: 'Este aluno não tem o envio de fatura eletrónica ativo.' }, 400)
    const { data: student } = await admin.from('student_profiles').select('profile_id').eq('id', payment.student_id).maybeSingle()
    const { data: profile } = student ? await admin.from('profiles').select('email,full_name').eq('id', student.profile_id).maybeSingle() : { data: null }
    recipient = String(profile?.email || '').trim()
    name = String(profile?.full_name || '').split(' ')[0]
    const kind = payment.kind === 'monthly' ? 'mensalidade de treino personalizado' : payment.kind === 'package' ? 'pack de treino personalizado' : (payment.description || 'treino personalizado')
    description = kind + ' de ' + monthLabel(payment.period)
  } else {
    const { data: allowed } = await asUser.rpc('studio_can_access')
    if (!allowed) return json({ error: 'Sem permissão para o Pilates.' }, 403)
    const { data: charge } = await admin.from('studio_group_charges').select('id,owner_id,member_id,period').eq('id', paymentId).maybeSingle()
    if (!charge) return json({ error: 'Mensalidade não encontrada.' }, 404)
    const { data: member } = await admin.from('studio_group_members').select('first_name,email,invoice_enabled').eq('id', charge.member_id).maybeSingle()
    if (!member?.invoice_enabled) return json({ error: 'Este aluno não tem o envio de fatura eletrónica ativo.' }, 400)
    recipient = String(member.email || '').trim()
    name = member.first_name
    ownerId = charge.owner_id
    description = 'mensalidade de Pilates de ' + monthLabel(charge.period)
  }
  if (!validEmail(recipient)) return json({ error: 'O aluno não tem um email válido registado.' }, 400)

  const safeNumber = invoiceNumber.replace(/[^A-Za-z0-9_-]+/g, '-')

  const b64 = String(body.pdf_base64)
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111;line-height:1.5">
<p>Olá ${esc(name)},</p>
<p>Segue em anexo a fatura-recibo n.º <strong>${esc(invoiceNumber)}</strong>, referente à ${esc(description)}.</p>
<p>Obrigado pela confiança.<br/>ULTIMATE FIT</p></div>`
  const send = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + resendApiKey, 'Content-Type': 'application/json', 'Idempotency-Key': `invoice-${source}-${paymentId}-${safeNumber}` },
    body: JSON.stringify({
      from: mailFrom, to: [recipient], reply_to: 'geral@ultimatefit.pt',
      subject: `Fatura-recibo ${invoiceNumber} · ULTIMATE FIT`, html,
      attachments: [{ filename: `Fatura-recibo ${safeNumber}.pdf`, content: b64 }],
    }),
  })
  if (!send.ok) return json({ error: 'O email não foi enviado. Tenta novamente.' }, 502)

  const { error: saveError } = await admin.from('payment_invoices').upsert({
    source, payment_id: paymentId, owner_id: ownerId, invoice_number: invoiceNumber,
    sent_to: recipient, sent_at: new Date().toISOString(), sent_by: userId,
  }, { onConflict: 'source,payment_id' })
  if (saveError) return json({ error: 'Email enviado, mas não foi possível registar o envio.' }, 500)
  return json({ ok: true, sent_to: recipient })
})
