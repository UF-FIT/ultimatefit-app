-- ULTIMATE FIT APP
-- Desafios: número de participantes por desafio, sem expor nomes.
-- Permite ao aluno ver "N já aceitaram" antes de se inscrever.
-- Alunos e professores sem permissão global veem apenas desafios ativos ou concluídos.

begin;

create or replace function public.challenge_participant_counts()
returns table (challenge_id uuid, participants bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.current_profile_is_active() then
    raise exception 'Conta inativa.';
  end if;

  return query
  select c.id, count(cp.id) filter (where cp.status in ('active','completed'))::bigint
  from public.challenges c
  left join public.challenge_participants cp on cp.challenge_id = c.id
  where c.status in ('active','completed') or public.can_manage_challenges_global()
  group by c.id;
end;
$$;

revoke all on function public.challenge_participant_counts() from public, anon;
grant execute on function public.challenge_participant_counts() to authenticated;

commit;
