// Pedidos de adesão através do código/QR do PT.
// submit: público (cria a conta inativa + pedido + email ao PT)
// approve / reject: staff (PT do pedido ou administração)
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
const clean = (v: unknown, max = 160) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const esc = (v: string) => v.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const secretKey = getKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY')
  const appUrl = (Deno.env.get('APP_URL') || 'https://app.ultimatefit.pt').replace(/\/$/, '')
  const resendApiKey = Deno.env.get('RESEND_API_KEY') || ''
  const mailFrom = Deno.env.get('NOTIFICATION_EMAIL_FROM') || 'ULTIMATE FIT <no-reply@auth.ultimatefit.pt>'
  const admin = createClient(supabaseUrl, secretKey, { auth: { autoRefreshToken: false, persistSession: false } })

  async function sendMail(to: string, subject: string, title: string, lines: string[], cta?: { label: string; url: string }) {
    if (!resendApiKey || !to) return
    const html = `<div style="background:#050505;padding:32px 16px;font-family:Arial,sans-serif;color:#fff">
      <div style="max-width:480px;margin:0 auto;background:#111;border-radius:20px;padding:28px">
      <p style="margin:0 0 6px;color:#facc15;font-size:12px;font-weight:700;letter-spacing:2px">ULTIMATE FIT</p>
      <h1 style="margin:0 0 16px;font-size:22px;color:#fff">${esc(title)}</h1>
      ${lines.map(l => `<p style="margin:0 0 10px;font-size:15px;line-height:1.5;color:#d4d4d8">${l}</p>`).join('')}
      ${cta ? `<p style="margin:22px 0 0"><a href="${cta.url}" style="display:inline-block;background:#facc15;color:#0a0a0a;font-weight:700;text-decoration:none;padding:14px 24px;border-radius:999px">${esc(cta.label)}</a></p>` : ''}
      </div></div>`
    try {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: mailFrom, to: [to], reply_to: 'geral@ultimatefit.pt', subject, html }),
      })
    } catch { /* o email é um extra; não bloqueia o pedido */ }
  }

  let payload: Record<string, unknown>
  try { payload = await req.json() } catch { return json({ error: 'Pedido inválido.' }, 400) }
  const action = String(payload.action || '')

  // ---------------- QR do estúdio: professores para escolher (público) ----------------
  if (action === 'trainers') {
    const { data, error } = await admin.rpc('studio_join_trainers')
    if (error) return json({ error: 'Não foi possível carregar os professores.' }, 500)
    const rows = await Promise.all((data || []).map(async (row: Record<string, string>) => {
      let photo = ''
      if (row.avatar_path) {
        const { data: signed } = await admin.storage.from('professional-avatars').createSignedUrl(row.avatar_path, 3600)
        photo = signed?.signedUrl || ''
      }
      return { name: row.full_name, code: row.code, photo }
    }))
    return json({ trainers: rows })
  }

  // ---------------- Pedido público ----------------
  if (action === 'submit') {
    if (clean(payload.website)) return json({ ok: true }) // honeypot
    const code = clean(payload.code, 12).toUpperCase()
    const firstName = clean(payload.firstName, 80)
    const lastName = clean(payload.lastName, 80)
    const email = clean(payload.email, 200).toLowerCase()
    const phone = clean(payload.phone, 24).replace(/[^\d+ ]/g, '')
    const birthDate = clean(payload.birthDate, 10)
    const password = String(payload.password ?? '')

    if (firstName.length < 2 || lastName.length < 2) return json({ error: 'Indica o nome e o apelido.' }, 400)
    if (!/^\S+@\S+\.\S+$/.test(email)) return json({ error: 'Indica um email válido.' }, 400)
    if (phone.replace(/\D/g, '').length < 9) return json({ error: 'Indica um número de telemóvel válido.' }, 400)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || birthDate > new Date().toISOString().slice(0, 10)) return json({ error: 'Indica a data de nascimento.' }, 400)
    if (password.length < 8) return json({ error: 'A palavra-passe deve ter pelo menos 8 caracteres.' }, 400)

    const { data: codeRow } = await admin.from('trainer_join_codes').select('trainer_id').eq('code', code).maybeSingle()
    if (!codeRow) return json({ error: 'Este código já não é válido. Pede um código novo ao teu PT.' }, 404)

    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString()
    const { count } = await admin.from('join_requests').select('id', { count: 'exact', head: true }).gte('created_at', since)
    if ((count ?? 0) >= 20) return json({ error: 'Muitos pedidos recentes. Tenta novamente mais tarde.' }, 429)

    const { data: existing } = await admin.from('profiles').select('id').ilike('email', email).maybeSingle()
    if (existing) return json({ error: 'Já existe uma conta com este email. Entra com a tua palavra-passe ou recupera-a.' }, 409)

    const { data: trainer } = await admin.from('trainer_profiles').select('id,profile_id').eq('id', codeRow.trainer_id).single()
    const { data: trainerProfile } = trainer
      ? await admin.from('profiles').select('full_name,email,is_active,deleted_at').eq('id', trainer.profile_id).single()
      : { data: null }
    if (!trainer || !trainerProfile?.is_active || trainerProfile?.deleted_at) return json({ error: 'Este código já não é válido.' }, 404)

    const fullName = `${firstName} ${lastName}`
    let userId = ''
    try {
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email, password, email_confirm: true,
        user_metadata: { full_name: fullName, first_name: firstName, last_name: lastName },
        app_metadata: { app_role: 'student' },
      })
      if (createError || !created.user) {
        const msg = String(createError?.message || '')
        if (/already|registered|exists/i.test(msg)) return json({ error: 'Já existe uma conta com este email.' }, 409)
        if (/password/i.test(msg)) return json({ error: 'Escolhe uma palavra-passe mais segura (letras e números).' }, 400)
        throw createError ?? new Error('Não foi possível criar a conta.')
      }
      userId = created.user.id

      const { error: pErr } = await admin.from('profiles')
        .update({ full_name: fullName, first_name: firstName, last_name: lastName, phone, role: 'student', is_active: false })
        .eq('id', userId)
      if (pErr) throw pErr

      const { error: sErr } = await admin.from('student_profiles')
        .update({ birth_date: birthDate, status: 'inactive', created_by: trainer.profile_id })
        .eq('profile_id', userId)
      if (sErr) throw sErr

      const { error: rErr } = await admin.from('join_requests').insert({
        trainer_id: trainer.id, code, profile_id: userId, full_name: fullName, email, phone, birth_date: birthDate,
      })
      if (rErr) throw rErr
    } catch (err) {
      if (userId) await admin.auth.admin.deleteUser(userId).catch(() => {})
      console.error(err)
      return json({ error: 'Não foi possível enviar o pedido. Tenta novamente.' }, 500)
    }

    await sendMail(trainerProfile.email, `Novo pedido de cliente: ${fullName}`, 'Tens um novo pedido de cliente', [
      `<b style="color:#fff">${esc(fullName)}</b> usou o teu código <b style="color:#facc15">${esc(code)}</b> e pediu para ser teu cliente.`,
      `${esc(email)} · ${esc(phone)}`,
      'Aprova ou recusa o pedido na secção Alunos da app.',
    ], { label: 'Ver pedido', url: `${appUrl}/alunos` })

    return json({ ok: true, message: 'Pedido enviado.' })
  }

  // ---------------- Ações do staff ----------------
  if (action !== 'approve' && action !== 'reject') return json({ error: 'Ação desconhecida.' }, 400)
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'Sessão em falta.' }, 401)
  const { data: userData } = await admin.auth.getUser(token)
  if (!userData?.user) return json({ error: 'Sessão inválida.' }, 401)
  const { data: caller } = await admin.from('profiles').select('id,role,is_active,deleted_at').eq('id', userData.user.id).single()
  if (!caller?.is_active || caller.deleted_at || !['owner', 'admin', 'trainer'].includes(caller.role)) return json({ error: 'Sem permissão.' }, 403)
  const { data: callerTrainer } = await admin.from('trainer_profiles').select('id').eq('profile_id', caller.id).maybeSingle()

  const requestId = clean(payload.requestId, 64)
  const { data: request } = await admin.from('join_requests').select('*').eq('id', requestId).maybeSingle()
  if (!request) return json({ error: 'Pedido não encontrado.' }, 404)
  if (request.status !== 'pending') return json({ error: 'Este pedido já foi tratado.' }, 409)
  const isAdmin = ['owner', 'admin'].includes(caller.role)
  if (!isAdmin && request.trainer_id !== callerTrainer?.id) return json({ error: 'Este pedido é de outro professor.' }, 403)

  if (action === 'reject') {
    await admin.from('join_requests').update({ status: 'rejected', decided_at: new Date().toISOString(), decided_by: caller.id }).eq('id', request.id)
    // Remove a conta criada, para o email poder ser usado de novo no futuro
    const { error: delErr } = await admin.auth.admin.deleteUser(request.profile_id)
    if (delErr) {
      await admin.from('profiles').update({ deleted_at: new Date().toISOString(), is_active: false }).eq('id', request.profile_id)
    }
    return json({ ok: true, message: `Pedido de ${request.full_name} recusado.` })
  }

  // approve
  const { data: student, error: stErr } = await admin.from('student_profiles')
    .update({ status: 'active', start_date: new Date().toISOString().slice(0, 10), tracking_type: 'personal_training', archived_at: null, deleted_at: null })
    .eq('profile_id', request.profile_id).select('id').single()
  if (stErr || !student) return json({ error: 'Perfil do aluno não encontrado.' }, 500)

  const { error: profErr } = await admin.from('profiles').update({ is_active: true, deleted_at: null }).eq('id', request.profile_id)
  if (profErr) return json({ error: 'Não foi possível ativar a conta.' }, 500)

  await admin.from('trainer_students').update({ ended_at: new Date().toISOString(), ended_by: caller.id, is_primary: false, end_reason: 'reassignment' })
    .eq('student_id', student.id).is('ended_at', null)
  const { error: tsErr } = await admin.from('trainer_students').insert({ trainer_id: request.trainer_id, student_id: student.id, is_primary: true, assigned_by: caller.id })
  if (tsErr) return json({ error: 'Não foi possível associar o aluno ao professor.' }, 500)

  await admin.from('join_requests').update({ status: 'approved', decided_at: new Date().toISOString(), decided_by: caller.id }).eq('id', request.id)
  await admin.from('student_activity_log').insert({ student_id: student.id, actor_id: caller.id, action: 'student_created', metadata: { source: 'join_code', code: request.code } })

  await sendMail(request.email, 'A tua conta ULTIMATE FIT está ativa', `Bem-vindo, ${request.full_name.split(' ')[0]}!`, [
    'O teu PT aprovou o teu pedido. Já podes entrar na app com o teu email e a palavra-passe que escolheste.',
  ], { label: 'Entrar na app', url: appUrl })

  return json({ ok: true, message: `${request.full_name} foi aprovado e já pode entrar na app.`, studentId: student.id })
})
