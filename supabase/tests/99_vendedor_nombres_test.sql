begin;
select plan(6);
create temporary table _tj on commit drop as select id from sucursal where codigo = 'TJ';
create function pg_temp.alta(l text, n text, ns text, a text) returns void language sql as $$
  insert into vendedor (login, nombre, nombres, apellidos, password_hash, sucursal_id)
    select l, n, ns, a, 'x', id from _tj $$;
select lives_ok($$ select pg_temp.alta('zz-pgtap-n1', 'Mario Eduardo Burgos Castro', 'Mario Eduardo', 'Burgos Castro') $$, 'completo');
select lives_ok($$ select pg_temp.alta('zz-pgtap-n2', 'Vendedor Viejo', null, null) $$, 'de antes, sin separar');
select throws_ok($$ select pg_temp.alta('zz-pgtap-n3', 'Ana', 'Ana', null) $$, '23514', null, 'sin apellidos');
select throws_ok($$ select pg_temp.alta('zz-pgtap-n4', 'Perez', null, 'Perez') $$, '23514', null, 'sin nombres');
select throws_ok($$ select pg_temp.alta('zz-pgtap-n5', 'Otra Cosa', 'Ana', 'Perez') $$, '23514', null, 'el completo no coincide');
select throws_ok($$ select pg_temp.alta('zz-pgtap-n6', 'Ana  Perez', 'Ana ', 'Perez') $$, '23514', null, 'sin recortar');
select * from finish();
rollback;
