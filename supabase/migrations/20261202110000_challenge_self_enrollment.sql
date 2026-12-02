-- ULTIMATE FIT APP
-- Desafios: inscrição autónoma do aluno.
-- O aluno pode aceitar um desafio ativo a partir da secção "Desafios".
-- A inscrição pelo administrador/professor (com permissão manage_challenges) mantém-se igual.
-- Não altera tabelas nem políticas existentes: acrescenta apenas uma função controlada.

begin;

create or replace function public.join_challenge(target_challenge_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_student_id uuid;
  target_status text;
  target_end date;
  participant_id uuid;
  participant_status text;
begin
  if not public.current_profile_is_active() then
    raise exception 'Conta inativa.';
  end if;

  caller_student_id := public.current_student_id();
  if caller_student_id is null then
    raise exception 'Só alunos se podem inscrever através desta opção.';
  end if;

  if exists (
    select 1 from public.student_profiles sp
    where sp.id = caller_student_id and sp.deleted_at is not null
  ) then
    raise exception 'Conta de aluno indisponível.';
  end if;

  select c.status, c.end_date into target_status, target_end
  from public.challenges c
  where c.id = target_challenge_id;

  if target_status is null then
    raise exception 'Desafio não encontrado.';
  end if;
  if target_status <> 'active' then
    raise exception 'Este desafio não está aberto a inscrições.';
  end if;
  if target_end < current_date then
    raise exception 'Este desafio já terminou.';
  end if;

  select cp.id, cp.status into participant_id, participant_status
  from public.challenge_participants cp
  where cp.challenge_id = target_challenge_id
    and cp.student_id = caller_student_id;

  if participant_id is null then
    insert into public.challenge_participants (challenge_id, student_id, status, assigned_by)
    values (target_challenge_id, caller_student_id, 'active', (select auth.uid()))
    returning id into participant_id;
  elsif participant_status = 'withdrawn' then
    update public.challenge_participants
    set status = 'active'
    where id = participant_id;
  end if;

  return participant_id;
end;
$$;

revoke all on function public.join_challenge(uuid) from public, anon;
grant execute on function public.join_challenge(uuid) to authenticated;

commit;
