-- Modalidades: Personal Training (individual), PT Duo (duo, 2 alunos), Group Training (group, 3+), Avaliação, Treino online.
alter table public.pt_sessions drop constraint if exists pt_sessions_kind_check;
alter table public.pt_sessions add constraint pt_sessions_kind_check check (kind = any (array['individual','duo','group','assessment','online']));
-- Até hoje todas as "aulas de grupo" eram de 2 alunos: passam a PT Duo.
update public.pt_sessions set kind='duo' where kind='group';
-- pt_save_session: duo = 2 participantes; group = 3 ou mais; restantes = 1.
do $$
declare def text;
begin
  def := pg_get_functiondef('public.pt_save_session'::regproc);
  def := replace(def,
    $a$(p_data->>'kind'<>'group' and n<>1) then raise exception 'Seleciona os participantes da sessão.'; end if;$a$,
    $b$(p_data->>'kind' not in ('group','duo') and n<>1) then raise exception 'Seleciona os participantes da sessão.'; end if;
 if p_data->>'kind'='duo' and n<>2 then raise exception 'O PT Duo tem 2 alunos.'; end if;
 if p_data->>'kind'='group' and n<3 then raise exception 'O Group Training tem 3 ou mais alunos.'; end if;$b$);
  if position('O PT Duo tem 2 alunos' in def)=0 then raise exception 'pt_save_session: linha esperada não encontrada'; end if;
  execute def;
end $$;
