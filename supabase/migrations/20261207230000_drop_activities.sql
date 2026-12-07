-- Secção Atividades eliminada da app: remove funções e tabelas.
drop function if exists public.register_for_activity(uuid);
drop function if exists public.cancel_activity_registration(uuid);
drop table if exists public.activity_registrations;
drop table if exists public.activities;
