// Pagamentos MB WAY via ifthenpay (API MB WAY v2 REST).
// create: envia o pedido para a app MB WAY do aluno (4 minutos para aceitar)
// status: consulta o pedido; quando pago, marca o pagamento como pago (método mbway)
// A chave MB WAY de cada professor fica em payment_gateway_keys e nunca sai desta função.
import { createClient } from 'npm:@supabase/supabase-js@2.111.0'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

const getKey = (list: string, single: string) => {
  const raw = Deno.env.get(list)
  if (raw) {
    try {
      const parsed = JSON.parse(raw)
      const first = Array.isArray(parsed) ? parsed[0] : Object.values(parsed ?? {})[0]
      if (typeof first === 'string' && first) return first
    } catch { /* ignore */ }
  }
  return Deno.env.get(single) || ''
}

const API = (Deno.env.get('IFTHENPAY_API_URL') || 'https://api.ifthenpay.com').replace(/\/$/, '')
const EXPIRY_MS = 5 * 60 * 1000
const months = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const kinds: Record<string, string> = { monthly: 'Mensalidade', package: 'Pack', session: 'Sessão', assessment: 'Avaliação', other: 'Pagamento' }

function lisbonToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(new Date())
}
function normalizePhone(raw: unknown) {
  let digits = String(raw ?? '').replace(/[^\d+]/g, '')
  if (digits.startsWith('+')) digits = digits.slice(1)
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (/^3519\d{8}$/.test(digits)) return digits.slice(3)
  if (/^9\d{8}$/.test(digits)) return digits
  const intl = digits.match(/^(\d{1,3})(\d{6,12})$/)
  if (String(raw ?? '').trim().startsWith('+') && intl) return `${intl[1]}#${intl[2]}`
  return ''
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405)

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, getKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'Sessão em falta.' }, 401)
  const { data: userData } = await admin.auth.getUser(token)
  const userId = userData?.user?.id
  if (!userId) return json({ error: 'Sessão inválida.' }, 401)
  const { data: caller } = await admin.from('profiles').select('id,role,is_active,deleted_at').eq('id', userId).single()
  if (!caller?.is_active || caller.deleted_at) return json({ error: 'Sem permissão.' }, 403)

  let payload: Record<string, unknown> = {}
  try { payload = await req.json() } catch { /* vazio */ }
  const action = String(payload.action || '')

  async function loadPayment(paymentId: string) {
    const { data: payment } = await admin.from('student_payments')
      .select('id,owner_id,student_id,kind,amount_cents,period,status,description').eq('id', paymentId).maybeSingle()
    if (!payment) return { error: 'Pagamento não encontrado.' }
    const { data: sp } = await admin.from('student_profiles').select('id,profile_id').eq('id', payment.student_id).maybeSingle()
    const { data: sprof } = sp?.profile_id ? await admin.from('profiles').select('phone').eq('id', sp.profile_id).maybeSingle() : { data: null }
    const student = sp ? { ...sp, phone: sprof?.phone || '' } : null
    const isStudent = student?.profile_id === userId
    const isStaff = caller.id === payment.owner_id || ['owner', 'admin'].includes(caller.role)
    if (!isStudent && !isStaff) return { error: 'Sem permissão para este pagamento.' }
    return { payment, student }
  }

  async function refresh(row: Record<string, any>) {
    if (row.status !== 'pending' || !row.request_id) return row
    const { data: keyRow } = await admin.from('payment_gateway_keys').select('mbway_key').eq('profile_id', row.owner_id).maybeSingle()
    if (!keyRow) return row
    let status = '', message = ''
    try {
      const url = `${API}/spg/payment/mbway/status?mbWayKey=${encodeURIComponent(keyRow.mbway_key)}&requestId=${encodeURIComponent(row.request_id)}`
      const res = await fetch(url)
      const body = await res.json().catch(() => ({}))
      status = String(body.Status ?? body.status ?? '')
      message = String(body.Message ?? body.message ?? '')
    } catch { return row }
    let next = 'pending'
    if (status === '000' && /success/i.test(message || 'success')) next = 'paid'
    else if (status === '020' || status === '122') next = 'rejected'
    else if (status === '101') next = 'expired'
    else if (Date.now() - Date.parse(row.created_at) > EXPIRY_MS + 60000) next = 'expired'
    if (next === 'pending') return row
    const { data: updated } = await admin.from('mbway_requests')
      .update({ status: next, message, updated_at: new Date().toISOString() })
      .eq('id', row.id).eq('status', 'pending').select('*').maybeSingle()
    if (next === 'paid') {
      await admin.from('student_payments').update({
        status: 'paid', paid_on: lisbonToday(), method: 'mbway',
        receipt_reference: `MB WAY ${row.request_id}`.slice(0, 200), updated_at: new Date().toISOString(),
      }).eq('id', row.payment_id).eq('status', 'pending')
    }
    return updated || { ...row, status: next }
  }

  const view = (row: Record<string, any>) => ({
    id: row.id, status: row.status, createdAt: row.created_at, expiresAt: new Date(Date.parse(row.created_at) + EXPIRY_MS).toISOString(),
    amountCents: row.amount_cents, phone: String(row.phone).replace(/^(.*)(\d{3})$/, (_m: string, a: string, b: string) => a.replace(/\d/g, '•') + b),
  })

  if (action === 'create') {
    const found = await loadPayment(String(payload.paymentId || ''))
    if ('error' in found) return json({ error: found.error }, 403)
    const { payment, student } = found
    if (payment.status !== 'pending') return json({ error: 'Este pagamento já não está pendente.' }, 409)
    const { data: keyRow } = await admin.from('payment_gateway_keys').select('mbway_key,enabled').eq('profile_id', payment.owner_id).maybeSingle()
    if (!keyRow?.enabled) return json({ error: 'O teu professor ainda não ativou pagamentos MB WAY.' }, 409)
    const phone = normalizePhone(payload.phone || student?.phone)
    if (!phone) return json({ error: 'Número de telemóvel inválido. Usa o número associado ao MB WAY.' }, 400)

    const { data: open } = await admin.from('mbway_requests').select('*').eq('payment_id', payment.id).eq('status', 'pending')
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
    if (open && Date.now() - Date.parse(open.created_at) < EXPIRY_MS) {
      const current = await refresh(open)
      if (current.status === 'pending' && current.phone === phone) return json({ request: view(current) })
      if (current.status === 'paid') return json({ request: view(current) })
    }

    const orderId = ('UF' + Date.now().toString(36).toUpperCase()).slice(0, 15)
    const [y, m] = String(payment.period).split('-')
    const description = `ULTIMATE FIT · ${kinds[payment.kind] || 'Pagamento'} ${months[Number(m) - 1] || ''} ${y || ''}`.trim().slice(0, 100)
    let body: Record<string, unknown> = {}
    try {
      const res = await fetch(`${API}/spg/payment/mbway`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mbWayKey: keyRow.mbway_key, orderId, amount: (payment.amount_cents / 100).toFixed(2), mobileNumber: phone, description }),
      })
      body = await res.json().catch(() => ({}))
    } catch {
      return json({ error: 'Não foi possível contactar o MB WAY. Tenta novamente.' }, 502)
    }
    const status = String(body.Status ?? '')
    const requestId = String(body.RequestId ?? '')
    if (status !== '000' || !requestId) {
      await admin.from('mbway_requests').insert({ payment_id: payment.id, owner_id: payment.owner_id, student_id: payment.student_id, order_id: orderId, phone, amount_cents: payment.amount_cents, status: 'error', message: String(body.Message ?? status), created_by: userId })
      return json({ error: status === '122' ? 'Pedido recusado. Confirma o número associado ao MB WAY.' : 'O MB WAY não aceitou o pedido. Tenta novamente daqui a pouco.' }, 502)
    }
    const { data: row, error } = await admin.from('mbway_requests').insert({
      payment_id: payment.id, owner_id: payment.owner_id, student_id: payment.student_id, order_id: orderId,
      request_id: requestId, phone, amount_cents: payment.amount_cents, status: 'pending', created_by: userId,
    }).select('*').single()
    if (error) return json({ error: 'Pedido enviado, mas não foi possível registá-lo.' }, 500)
    return json({ request: view(row) })
  }

  if (action === 'status') {
    const { data: row } = await admin.from('mbway_requests').select('*').eq('id', String(payload.requestId || '')).maybeSingle()
    if (!row) return json({ error: 'Pedido não encontrado.' }, 404)
    const found = await loadPayment(row.payment_id)
    if ('error' in found) return json({ error: found.error }, 403)
    return json({ request: view(await refresh(row)) })
  }

  return json({ error: 'Ação desconhecida.' }, 400)
})
