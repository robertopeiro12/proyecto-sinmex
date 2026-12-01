-- Indices que pidio la medicion con 2 anos de operacion (190 mil notas): sin ellos,
-- buscar por fecha o por cliente recorria la tabla completa. Solo indices: no cambian
-- datos. Pre-flight: nada que contar.

-- Corte, Inventario de PT, reportes y Flujo diario: ventas de un rango de fechas.
create index if not exists idx_venta_nota_fecha on venta_nota (fecha) where deleted_at is null;
-- Procesos, Notas, Cuentas por Cobrar, Analisis de Cliente: las notas de un cliente.
create index if not exists idx_venta_nota_cliente_fecha on venta_nota (cliente_id, fecha) where deleted_at is null;
-- El pull incremental de la app (tambien baja las borradas: sin filtro).
create index if not exists idx_venta_nota_updated on venta_nota (updated_at);
-- Cobranza por dia de pago.
create index if not exists idx_cobranza_abono_fecha_pago on cobranza_abono (fecha_pago) where deleted_at is null;
create index if not exists idx_cobro_fecha_pago on cobro (fecha_pago) where deleted_at is null;
-- La operacion de la app que creo una nota (hora de la venta), una por nota.
create index if not exists idx_sync_operacion_entidad on sync_operacion (entidad_id) where entidad_id is not null;
-- Movimientos del dia de todos los vendedores.
create index if not exists idx_movimiento_fecha on movimiento_inventario (fecha) where deleted_at is null;
create index if not exists idx_movimiento_cliente_fecha on movimiento_inventario (cliente_id, fecha) where deleted_at is null and cliente_id is not null;
create index if not exists idx_carga_fecha on carga (fecha) where deleted_at is null;
create index if not exists idx_ruta_fecha on ruta (fecha) where deleted_at is null;
