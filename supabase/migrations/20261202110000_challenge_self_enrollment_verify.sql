-- Verificar a migração de inscrição autónoma nos desafios
select routine_name, security_type
from information_schema.routines
where routine_schema = 'public'
  and routine_name = 'join_challenge';

select grantee, privilege_type
from information_schema.routine_privileges
where routine_schema = 'public'
  and routine_name = 'join_challenge'
order by grantee;
