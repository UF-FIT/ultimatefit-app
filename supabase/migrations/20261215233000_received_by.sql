-- Quem recebeu cada pagamento (Rui, Manuel ou conta/caixa do estúdio), para o acerto de contas mensal entre sócios.
alter table public.studio_group_charges
  add column if not exists received_by text
  check (received_by is null or received_by in ('partner_a','partner_b','studio'));

alter table public.studio_financial_records
  add column if not exists received_by text
  check (received_by is null or received_by in ('partner_a','partner_b','studio'));
