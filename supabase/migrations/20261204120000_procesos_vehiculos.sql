-- Operacion -> Procesos (pieza 2, PR B): kilometraje de las unidades sin app y
-- mantenimiento de vehiculos.
-- Spec: docs/superpowers/specs/2026-11-30-procesos-vehiculos-design.md (D1)
--
-- * "Quien" es un vendedor O un nombre escrito a mano (uno y solo uno).
-- * Tablas aparte de `jornada`: lo capturado aqui no entra al corte, al Dashboard
--   ni al Flujo diario. Los reportes unen las dos fuentes.
-- * `mantenimiento_vehiculo` es para los dos lados: la app (Mario) escribe con
--   `origen = 'app'`, vendedor y su hora en `registrado_en`; el portal, con quien capturo.
-- * Que el km inicial no sea menor que el ultimo km final lo exige el servicio.
--
-- Pre-flight contra la nube: nada que contar (tablas nuevas y permisos nuevos).

create table kilometraje_oficina (
  id                         uuid primary key default gen_random_uuid(),
  sucursal_id                uuid not null references sucursal(id),
  fecha                      date not null,
  vehiculo_id                uuid not null references vehiculo(id),
  vendedor_id                uuid references vendedor(id),
  nombre                     text,
  km_inicial                 numeric(10,1) not null,
  km_final                   numeric(10,1) not null,
  capturo_usuario_id         uuid not null references usuario(id),
  actualizado_por_usuario_id uuid references usuario(id),
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),
  deleted_at                 timestamptz,
  constraint ck_kilometraje_oficina_quien check (num_nonnulls(vendedor_id, nombre) = 1),
  constraint ck_kilometraje_oficina_nombre check (
    nombre is null or (nombre = btrim(nombre) and char_length(nombre) between 1 and 80)),
  constraint ck_kilometraje_oficina_km check (km_inicial >= 0 and km_final >= km_inicial)
);

create index idx_kilometraje_oficina_sucursal_fecha on kilometraje_oficina (sucursal_id, fecha)
  where deleted_at is null;
create index idx_kilometraje_oficina_vehiculo_fecha on kilometraje_oficina (vehiculo_id, fecha)
  where deleted_at is null;

create trigger trg_kilometraje_oficina_updated before update on kilometraje_oficina
  for each row execute function set_updated_at();

create table mantenimiento_vehiculo (
  id                         uuid primary key default gen_random_uuid(),
  sucursal_id                uuid not null references sucursal(id),
  fecha                      date not null,
  vehiculo_id                uuid not null references vehiculo(id),
  vendedor_id                uuid references vendedor(id),
  nombre                     text,
  comentario                 text not null,
  origen                     text not null,
  -- Portal: quien lo capturo. null en lo de la app.
  capturo_usuario_id         uuid references usuario(id),
  -- Hora del registro: en la app, la de la tablet.
  registrado_en              timestamptz not null default now(),
  actualizado_por_usuario_id uuid references usuario(id),
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),
  deleted_at                 timestamptz,
  -- Check total: un origen desconocido no pasa.
  constraint ck_mantenimiento_vehiculo_origen check (
    case origen
      when 'app' then vendedor_id is not null and nombre is null and capturo_usuario_id is null
      when 'portal' then capturo_usuario_id is not null and num_nonnulls(vendedor_id, nombre) = 1
      else false
    end),
  constraint ck_mantenimiento_vehiculo_nombre check (
    nombre is null or (nombre = btrim(nombre) and char_length(nombre) between 1 and 80)),
  constraint ck_mantenimiento_vehiculo_comentario check (
    comentario = btrim(comentario) and char_length(comentario) between 1 and 500)
);

create index idx_mantenimiento_vehiculo_sucursal_fecha on mantenimiento_vehiculo (sucursal_id, fecha)
  where deleted_at is null;
create index idx_mantenimiento_vehiculo_vehiculo_fecha on mantenimiento_vehiculo (vehiculo_id, fecha desc)
  where deleted_at is null;

create trigger trg_mantenimiento_vehiculo_updated before update on mantenimiento_vehiculo
  for each row execute function set_updated_at();

insert into permiso (clave, grupo, descripcion) values
  ('proceso.kilometraje',   'Operacion Comercial', 'Procesos: kilometraje de los vehículos sin app'),
  ('proceso.mantenimiento', 'Operacion Comercial', 'Procesos: mantenimiento de vehículos')
on conflict (clave) do nothing;
