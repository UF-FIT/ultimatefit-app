// Envia ao aluno, a partir de geral@ultimatefit.pt (Brevo), a fatura-recibo emitida no FIZ.
// Os dados e o PDF ficam em invoice_email_outbox; só a BD chama esta função (invoice_outbox_send), com o token do envio.
import { createClient } from 'npm:@supabase/supabase-js@2.111.0'

const APP_URL = (Deno.env.get('APP_URL') || 'https://app.ultimatefit.pt').replace(/\/$/, '')
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const esc = (v: unknown) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const euro = (n: number) => n.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const dateLabel = (d: string) => d.slice(8, 10) + '.' + d.slice(5, 7) + '.' + d.slice(0, 4)

function html(row: any, sender: string) {
  return `<!doctype html><html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f3f3f5;font-family:Arial,Helvetica,sans-serif;color:#111">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f3f5"><tr><td align="center" style="padding:26px 14px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#0a0a0a;padding:20px 28px;border-bottom:4px solid #ffd908"><img src="${APP_URL}/brand/ultimatefit-logo.png" width="170" alt="ULTIMATE FIT" style="display:block;height:auto"></td></tr>
<tr><td align="center" style="padding:26px 28px 6px">
<table role="presentation" cellspacing="0" cellpadding="0"><tr><td width="52" height="52" align="center" style="width:52px;height:52px;border-radius:26px;background:#ffd908;font-size:26px;font-weight:bold;color:#111;line-height:52px">&#10003;</td></tr></table>
<div style="font-size:24px;font-weight:900;letter-spacing:.02em;color:#111;margin-top:12px">PAGAMENTO RECEBIDO</div>
<div style="font-size:14px;color:#666;margin-top:4px">Obrigado, ${esc(row.first_name)}!</div>
<div style="font-size:40px;font-weight:900;color:#111;margin:16px 0 2px">${euro(Number(row.amount))}</div>
<div style="font-size:13px;color:#777">${esc(row.service)} · ${esc(row.period_label)}</div></td></tr>
<tr><td style="padding:18px 28px 6px;font-size:14px;color:#333;line-height:1.6">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px">
<tr><td style="padding:8px 0;color:#888;border-top:1px solid #eeeeee">Fatura-recibo</td><td align="right" style="padding:8px 0;border-top:1px solid #eeeeee">${esc(row.invoice_number)}</td></tr>
<tr><td style="padding:8px 0;color:#888;border-top:1px solid #eeeeee">Data</td><td align="right" style="padding:8px 0;border-top:1px solid #eeeeee">${dateLabel(String(row.issued_on))}</td></tr></table>
<p style="margin:14px 0 0">A fatura segue em anexo e já está comunicada às Finanças.</p></td></tr>
<tr><td align="center" style="padding:18px 28px 24px"><a href="${APP_URL}" style="display:inline-block;background:#ffd908;color:#111;font-weight:bold;font-size:13px;padding:11px 20px;border-radius:999px;text-decoration:none">ABRIR A APP ULTIMATE FIT</a></td></tr>
<tr><td align="center" style="background:#fafafa;padding:14px 28px;font-size:11px;color:#999">ULTIMATE FIT · Ovar · ${esc(sender)}</td></tr>
</table></td></tr></table></body></html>`
}

function text(row: any) {
  return `Olá ${row.first_name},\n\nPagamento recebido: ${euro(Number(row.amount))} (${row.service} · ${row.period_label}).\nSegue em anexo a fatura-recibo ${row.invoice_number}, de ${dateLabel(String(row.issued_on))}, já comunicada às Finanças.\n\nObrigado!\nULTIMATE FIT`
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_SECRET_KEY') || ''
  const brevoKey = Deno.env.get('BREVO_API_KEY') || ''
  const sender = (Deno.env.get('BREVO_SENDER_EMAIL') || 'geral@ultimatefit.pt').trim().toLowerCase()
  if (!serviceKey || !brevoKey) return json({ error: 'Configuração em falta.' }, 500)
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

  let id = '', token = ''
  try { const b = await req.json(); id = String(b.id || ''); token = String(b.token || '') } catch { return json({ error: 'Pedido inválido.' }, 400) }
  if (!/^[0-9a-f-]{36}$/i.test(id) || token.length < 32) return json({ error: 'Sem permissão.' }, 401)
  const { data: row } = await admin.from('invoice_email_outbox').select('*').eq('id', id).maybeSingle()
  // Só a BD (invoice_outbox_send) conhece o token de cada envio.
  if (!row || row.send_token !== token) return json({ error: 'Sem permissão.' }, 401)
  if (row.status === 'sent') return json({ ok: true, already: true })

  const fail = async (error: string, status = 502) => {
    await admin.from('invoice_email_outbox').update({ status: 'failed', error: error.slice(0, 1000) }).eq('id', id)
    return json({ error }, status)
  }
  // O PDF vem do link temporário do FIZ (storage.googleapis.com/fiz-userdata) ou já em base64.
  let pdfBase64 = String(row.pdf_base64 || '')
  if (!pdfBase64 && row.pdf_url) {
    if (!String(row.pdf_url).startsWith('https://storage.googleapis.com/fiz-userdata/')) return fail('Link do PDF inválido.', 400)
    const pdfRes = await fetch(row.pdf_url)
    if (!pdfRes.ok) return fail(`Não foi possível descarregar o PDF do FIZ (${pdfRes.status}).`)
    const bytes = new Uint8Array(await pdfRes.arrayBuffer())
    if (bytes.length > 5 * 1024 * 1024) return fail('O PDF tem mais de 5 MB.', 400)
    let bin = ''
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    pdfBase64 = btoa(bin)
  }
  if (!pdfBase64.startsWith('JVBERi0')) return fail('O anexo não é um PDF.', 400)

  const safeNumber = String(row.invoice_number).replace(/[^A-Za-z0-9_-]+/g, '-')
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'api-key': brevoKey },
    body: JSON.stringify({
      sender: { name: 'ULTIMATE FIT', email: sender },
      replyTo: { email: sender },
      to: [{ email: row.recipient, name: row.student_name }],
      bcc: row.bcc ? [{ email: row.bcc }] : undefined,
      subject: row.subject,
      htmlContent: html(row, sender),
      textContent: text(row),
      attachment: [{ name: `Fatura-recibo ${safeNumber}.pdf`, content: pdfBase64 }],
    }),
  })
  const payload = await res.json().catch(() => ({}))
  if (!res.ok) return fail(`Brevo ${res.status}: ${JSON.stringify(payload).slice(0, 400)}`)
  await admin.from('invoice_email_outbox').update({ status: 'sent', sent_at: new Date().toISOString(), provider_message_id: String(payload?.messageId || ''), error: null, pdf_url: null }).eq('id', id)
  return json({ ok: true })
})
