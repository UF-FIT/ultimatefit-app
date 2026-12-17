-- Revertido (17 dez 2026): o Rui e o Manuel decidiram não registar quem recebe cada pagamento.
alter table public.studio_group_charges drop column if exists received_by;
alter table public.studio_financial_records drop column if exists received_by;
