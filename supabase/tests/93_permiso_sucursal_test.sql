begin;
select plan(2);

select is(
  (select grupo from permiso where clave = 'sucursal.gestionar' and deleted_at is null),
  'General',
  'sucursal.gestionar existe y vive en el grupo General'
);

-- T-05 sembro 22 permisos desde el documento del cliente; despues se agregaron:
-- 23 sucursal.gestionar (T-08a), 24 precio.gestionar (T-18), 25 perfil.gestionar
-- (T-08b), 26 usuario.gestionar (T-13), 27 venta.asignar_factura (T-19),
-- 28 cuentas_cobrar.ver (T-22), 29 tesoreria.ver y 30 tesoreria.gestionar (T-28),
-- 31 motivo_visita.gestionar (T-39), 32 flujo_efectivo.ver (T-32),
-- 33 campo_egreso.gestionar y 34 gasto.ver (T-30/T-31), 35 dashboard.ver
-- (Dashboard) y 36 nota_papel.revisar (casilla Entregada de las notas),
-- 37-41 operacion.entrada/envio/merma/consumo/descuento y 42 motivo_merma.gestionar
-- (Registro de Operación), 43 operacion.retiro_merma (Retiro de merma),
-- 44-48 proceso.merma/cambio/consumo/promocion/descuento (Procesos),
-- 49-50 inventario_pt.ver/ajustar (Inventario de PT), 51 inventario_pt_recargas.ver
-- (Inventario de PT con Recargas), 52 informacion_produccion.ver (Información de Producción),
-- 53-54 proceso.kilometraje/mantenimiento (Procesos, vehículos).
select is(
  (select count(*)::int from permiso where deleted_at is null),
  54,
  'el catalogo de permisos tiene 54 claves'
);

select * from finish();
rollback;
