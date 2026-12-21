-- Envio por email (geral@ultimatefit.pt, via Brevo) das faturas-recibo emitidas no FIZ.
-- Aplicada em produção a 21 dez 2026 (migrações invoice_email_outbox + invoice_email_outbox_pdf_url).
create extension if not exists pg_net with schema extensions;

create table if not exists public.invoice_email_outbox (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  send_token text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  student_name text not null,
  first_name text not null,
  recipient text not null,
  bcc text default 'geral@ultimatefit.pt',
  subject text not null,
  invoice_number text not null,
  service text not null,
  period_label text not null,
  amount numeric(10,2) not null,
  issued_on date not null,
  pdf_base64 text,
  pdf_url text,
  status text not null default 'pending' check (status in ('pending','sending','sent','failed')),
  sent_at timestamptz,
  provider_message_id text,
  error text,
  constraint invoice_email_outbox_pdf_chk check (pdf_base64 is not null or pdf_url like 'https://storage.googleapis.com/fiz-userdata/%')
);
alter table public.invoice_email_outbox enable row level security;
revoke all on public.invoice_email_outbox from anon, authenticated;

create or replace function public.invoice_outbox_send(p_id uuid)
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare v_token text; v_req bigint;
begin
  update public.invoice_email_outbox set status = 'sending', error = null
   where id = p_id and status in ('pending','failed') returning send_token into v_token;
  if v_token is null then raise exception 'Envio inexistente ou já enviado'; end if;
  select net.http_post(
    url := 'https://puxxsvyquenxlvvvirka.supabase.co/functions/v1/send-fiz-invoice',
    headers := jsonb_build_object('Content-Type','application/json'),
    body := jsonb_build_object('id', p_id, 'token', v_token),
    timeout_milliseconds := 20000) into v_req;
  return v_req;
end $$;
revoke all on function public.invoice_outbox_send(uuid) from public, anon, authenticated;
