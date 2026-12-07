-- QR do estúdio: lista pública de professores ativos (com o código de cliente de cada um).
-- Só é chamada pela edge function join-request (service role), que assina as fotografias.
create or replace function public.studio_join_trainers()
returns table(trainer_id uuid, full_name text, code text, avatar_path text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare r record;
begin
  for r in
    select tp.id
      from public.trainer_profiles tp
      join public.profiles p on p.id = tp.profile_id
     where p.is_active and p.deleted_at is null and p.role in ('admin','trainer')
       and not exists (select 1 from public.trainer_join_codes c where c.trainer_id = tp.id)
  loop
    insert into public.trainer_join_codes(trainer_id, code) values (r.id, public._new_join_code(r.id))
    on conflict (trainer_id) do nothing;
  end loop;
  return query
    select tp.id, p.full_name, c.code, coalesce(p.avatar_thumb_path, p.avatar_path)
      from public.trainer_profiles tp
      join public.profiles p on p.id = tp.profile_id
      join public.trainer_join_codes c on c.trainer_id = tp.id
     where p.is_active and p.deleted_at is null and p.role in ('admin','trainer')
     order by p.full_name;
end $$;
revoke all on function public.studio_join_trainers() from public, anon, authenticated;
grant execute on function public.studio_join_trainers() to service_role;
