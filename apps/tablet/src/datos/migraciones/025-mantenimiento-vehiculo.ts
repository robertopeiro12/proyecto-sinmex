import type { Migracion } from './motor';

/**
 * Mantenimiento Vehiculos (2026-11-30): comentario general sobre la unidad.
 *
 * - `mantenimiento_vehiculo`: lo capturado en ESTA tablet, con su cola de
 *   subida (`sync_estado`, como el gasto de la 015). El id es la clave de la
 *   operacion. Sin llaves foraneas: el vehiculo puede darse de baja en el
 *   catalogo y el comentario ya grabado tiene que seguir subiendo.
 * - `mantenimiento_vehiculo_bajado`: la copia de la coleccion
 *   `mantenimientos_vehiculo` del pull (los 10 mas recientes por vehiculo).
 *   Llega completa y se reemplaza entera; no hace falta tocar el cursor.
 */
export const mantenimientoVehiculo: Migracion = {
  version: 25,
  nombre: 'mantenimiento-vehiculo',
  sql: `
    create table mantenimiento_vehiculo (
      id               text primary key,           -- = clave de idempotencia
      vendedor_id      text not null,
      vehiculo_id      text not null,
      fecha            text not null,              -- dia de trabajo (fecha_operacion)
      comentario       text not null,
      registrado_en    text not null,              -- ISO; viaja como ocurrido_en
      sync_estado      text not null default 'pendiente'
                         check (sync_estado in ('pendiente','enviando','sincronizado','error')),
      sync_error       text,
      sincronizado_en  text
    );
    create index idx_mantenimiento_vehiculo_sync on mantenimiento_vehiculo (sync_estado)
      where sync_estado <> 'sincronizado';
    create index idx_mantenimiento_vehiculo_vehiculo on mantenimiento_vehiculo (vehiculo_id, fecha);

    create table mantenimiento_vehiculo_bajado (
      id             text primary key,
      vehiculo_id    text not null,
      fecha          text not null,
      comentario     text not null,
      autor          text not null,
      registrado_en  text not null
    );
    create index idx_mantenimiento_vehiculo_bajado_vehiculo
      on mantenimiento_vehiculo_bajado (vehiculo_id, fecha);
  `,
};
