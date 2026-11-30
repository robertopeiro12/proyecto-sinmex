begin;
select plan(20);

-- Operacion -> Procesos (pieza 2, PR B): lo que la BASE garantiza. Prefijo `zz-pgtap-veh`.

select has_table('kilometraje_oficina', 'existe la tabla de kilometraje');
select has_table('mantenimiento_vehiculo', 'existe la tabla de mantenimiento');
select has_trigger('kilometraje_oficina', 'trg_kilometraje_oficina_updated', 'kilometraje mueve updated_at');
select has_trigger('mantenimiento_vehiculo', 'trg_mantenimiento_vehiculo_updated', 'mantenimiento mueve updated_at');
select is(
  (select count(*)::int from permiso
    where grupo = 'Operacion Comercial' and clave in ('proceso.kilometraje', 'proceso.mantenimiento')),
  2, 'existen los dos permisos');
select is(
  (select count(*)::int from perfil_permiso pp join permiso p on p.id = pp.permiso_id join perfil pf on pf.id = pp.perfil_id
    where p.clave in ('proceso.kilometraje', 'proceso.mantenimiento') and pf.nombre <> 'Administrador General'),
  0, 'ningun perfil los trae sembrados');

insert into usuario (login, nombre, password_hash, perfil_id, sucursal_id)
  select 'zz-pgtap-veh', 'Usuario', 'x', p.id, null from perfil p order by p.nombre limit 1;
insert into vendedor (login, nombre, password_hash, sucursal_id)
  values ('zz-pgtap-veh', 'Vendedor pgTAP Vehiculos', 'x', (select id from sucursal where codigo = 'TJ'));
insert into vehiculo (nombre, sucursal_id) values ('zz-pgtap-veh', (select id from sucursal where codigo = 'TJ'));
create temporary table _r on commit drop as
select (select id from sucursal where codigo = 'TJ') as tj,
       (select id from usuario where login = 'zz-pgtap-veh') as ua,
       (select id from vendedor where login = 'zz-pgtap-veh') as ven,
       (select id from vehiculo where nombre = 'zz-pgtap-veh') as veh;

select lives_ok($$
  insert into kilometraje_oficina (sucursal_id, fecha, vehiculo_id, vendedor_id, km_inicial, km_final, capturo_usuario_id)
    select tj, '2098-01-01', veh, ven, 10, 10, ua from _r;
  insert into kilometraje_oficina (sucursal_id, fecha, vehiculo_id, nombre, km_inicial, km_final, capturo_usuario_id)
    select tj, '2098-01-01', veh, 'Brayan Chofer', 10, 12.5, ua from _r
$$, 'con vendedor o con nombre, y dos el mismo dia');
select throws_ok($$ insert into kilometraje_oficina (sucursal_id, fecha, vehiculo_id, km_inicial, km_final, capturo_usuario_id)
  select tj, '2098-01-01', veh, 1, 2, ua from _r $$, '23514', null, 'sin quien');
select throws_ok($$ insert into kilometraje_oficina (sucursal_id, fecha, vehiculo_id, vendedor_id, nombre, km_inicial, km_final, capturo_usuario_id)
  select tj, '2098-01-01', veh, ven, 'X', 1, 2, ua from _r $$, '23514', null, 'vendedor y nombre a la vez');
select throws_ok($$ insert into kilometraje_oficina (sucursal_id, fecha, vehiculo_id, nombre, km_inicial, km_final, capturo_usuario_id)
  select tj, '2098-01-01', veh, ' X', 1, 2, ua from _r $$, '23514', null, 'nombre sin recortar');
select throws_ok($$ insert into kilometraje_oficina (sucursal_id, fecha, vehiculo_id, nombre, km_inicial, km_final, capturo_usuario_id)
  select tj, '2098-01-01', veh, 'X', 2, 1, ua from _r $$, '23514', null, 'km final menor');
select throws_ok($$ insert into kilometraje_oficina (sucursal_id, fecha, vehiculo_id, nombre, km_inicial, km_final, capturo_usuario_id)
  select tj, '2098-01-01', veh, 'X', -1, 1, ua from _r $$, '23514', null, 'km negativo');
select lives_ok($$
  insert into mantenimiento_vehiculo (origen, sucursal_id, fecha, vehiculo_id, nombre, comentario, capturo_usuario_id)
    select 'portal', tj, '2098-01-01', veh, 'Brayan', 'Balatas', ua from _r;
  insert into mantenimiento_vehiculo (origen, sucursal_id, fecha, vehiculo_id, vendedor_id, comentario)
    select 'app', tj, '2098-01-01', veh, ven, 'Balatas' from _r
$$, 'del portal y de la app');
select throws_ok($$ insert into mantenimiento_vehiculo (origen, sucursal_id, fecha, vehiculo_id, nombre, comentario)
  select 'portal', tj, '2098-01-01', veh, 'X', 'Y' from _r $$, '23514', null, 'nombre sin quien capturo');
select throws_ok($$ insert into mantenimiento_vehiculo (origen, sucursal_id, fecha, vehiculo_id, nombre, comentario, capturo_usuario_id)
  select 'portal', tj, '2098-01-01', veh, 'X', '', ua from _r $$, '23514', null, 'comentario vacio');
select throws_ok($$ insert into mantenimiento_vehiculo (origen, sucursal_id, fecha, vehiculo_id, nombre, comentario, capturo_usuario_id)
  select 'portal', tj, '2098-01-01', veh, 'X', repeat('a', 501), ua from _r $$, '23514', null, 'comentario largo');
select throws_ok($$ insert into mantenimiento_vehiculo (origen, sucursal_id, fecha, vehiculo_id, comentario, capturo_usuario_id)
  select 'portal', tj, '2098-01-01', veh, 'Y', ua from _r $$, '23514', null, 'mantenimiento sin quien');

select throws_ok($$ insert into mantenimiento_vehiculo (origen, sucursal_id, fecha, vehiculo_id, nombre, comentario)
  select 'app', tj, '2098-01-01', veh, 'X', 'Y' from _r $$, '23514', null, 'la app no manda nombre a mano');
select throws_ok($$ insert into mantenimiento_vehiculo (origen, sucursal_id, fecha, vehiculo_id, vendedor_id, comentario)
  select 'otro', tj, '2098-01-01', veh, ven, 'Y' from _r $$, '23514', null, 'origen desconocido');
select throws_ok($$ insert into mantenimiento_vehiculo (origen, sucursal_id, fecha, vehiculo_id, vendedor_id, comentario, capturo_usuario_id)
  select 'app', tj, '2098-01-01', veh, ven, 'Y', ua from _r $$, '23514', null, 'la app no lleva quien capturo');

select * from finish();
rollback;
