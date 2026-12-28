-- Ecrãs do estúdio: televisões como painéis, geridos no Backoffice.
-- Só acrescenta tabelas novas (signage_*) e um bucket; não altera nada existente.

create table public.signage_screens (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  code text not null unique check (code ~ '^[a-z0-9]{6}$'),
  rotation smallint not null default 0 check (rotation in (0, 90, 270)),
  last_seen_at timestamptz,
  problem text,
  created_at timestamptz not null default now()
);

create table public.signage_media (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  kind text not null check (kind in ('image', 'video')),
  path text not null unique,
  thumb_path text,
  size_bytes bigint not null check (size_bytes > 0),
  created_at timestamptz not null default now()
);

create table public.signage_items (
  id uuid primary key default gen_random_uuid(),
  screen_id uuid not null references public.signage_screens(id) on delete cascade,
  media_id uuid not null references public.signage_media(id) on delete cascade,
  position integer not null,
  seconds smallint not null default 10 check (seconds between 3 and 300)
);
create index signage_items_screen_idx on public.signage_items (screen_id, position);
create index signage_items_media_idx on public.signage_items (media_id);

alter table public.signage_screens enable row level security;
alter table public.signage_media enable row level security;
alter table public.signage_items enable row level security;

revoke all on public.signage_screens, public.signage_media, public.signage_items from anon, authenticated;
grant select, insert, update, delete on public.signage_screens, public.signage_media, public.signage_items to authenticated;

create policy signage_screens_admin on public.signage_screens for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy signage_media_admin on public.signage_media for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy signage_items_admin on public.signage_items for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Guarda a lista de um ecrã de uma só vez (a televisão nunca vê uma lista a meio).
create function public.signage_save_items(p_screen uuid, p_items jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  perform 1 from public.signage_screens where id = p_screen for update;
  if not found then raise exception 'Ecrã não encontrado.'; end if;
  delete from public.signage_items where screen_id = p_screen;
  insert into public.signage_items (screen_id, media_id, position, seconds)
  select p_screen, (e.item->>'media_id')::uuid, e.ord::int,
         coalesce((e.item->>'seconds')::smallint, 10)
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) with ordinality as e(item, ord);
end $$;
revoke execute on function public.signage_save_items(uuid, jsonb) from public, anon;
grant execute on function public.signage_save_items(uuid, jsonb) to authenticated;

-- Única porta aberta sem login: devolve só a lista do ecrã com aquele código
-- e regista que a televisão está ligada.
create function public.signage_feed(p_code text, p_problem text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v public.signage_screens;
begin
  update public.signage_screens
     set last_seen_at = now(), problem = nullif(left(btrim(p_problem), 200), '')
   where code = lower(btrim(p_code))
  returning * into v;
  if not found then return null; end if;
  return jsonb_build_object(
    'name', v.name,
    'rotation', v.rotation,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'kind', m.kind, 'path', m.path, 'title', m.title,
        'size', m.size_bytes, 'seconds', i.seconds) order by i.position)
      from public.signage_items i join public.signage_media m on m.id = i.media_id
      where i.screen_id = v.id), '[]'::jsonb));
end $$;
revoke execute on function public.signage_feed(text, text) from public;
grant execute on function public.signage_feed(text, text) to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('signage-media', 'signage-media', true, 52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']);

create policy signage_media_storage_select on storage.objects for select to authenticated
  using (bucket_id = 'signage-media' and (select public.is_admin()));
create policy signage_media_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'signage-media' and (select public.is_admin()));
create policy signage_media_storage_delete on storage.objects for delete to authenticated
  using (bucket_id = 'signage-media' and (select public.is_admin()));
