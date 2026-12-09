-- Cada professor (administradores incluídos) só vê os pedidos de adesão dirigidos a si.
create or replace function public.pending_join_requests()
returns table(id uuid, trainer_id uuid, trainer_name text, full_name text, email text, phone text, birth_date date, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, r.trainer_id, p.full_name, r.full_name, r.email, r.phone, r.birth_date, r.created_at
    from public.join_requests r
    join public.trainer_profiles tp on tp.id = r.trainer_id
    join public.profiles p on p.id = tp.profile_id
   where r.status = 'pending'
     and r.trainer_id = public.current_trainer_id()
   order by r.created_at
$$;
