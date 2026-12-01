begin;
select plan(3);

select is_empty(
  $$ select table_name from information_schema.role_table_grants
      where table_schema = 'public' and grantee in ('anon', 'authenticated') $$,
  'los roles de la Data API no tienen permiso sobre ninguna tabla'
);

create table public.prueba_data_api (id int);
select ok(not has_table_privilege('anon', 'public.prueba_data_api', 'select'), 'ni sobre una tabla nueva (anon)');
select ok(not has_table_privilege('authenticated', 'public.prueba_data_api', 'select'), 'ni sobre una tabla nueva (authenticated)');

select * from finish();
rollback;
