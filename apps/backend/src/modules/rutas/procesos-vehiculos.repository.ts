import { Inject, Injectable } from '@nestjs/common';
import { sql, type Kysely, type Transaction } from 'kysely';
import { DB_CONNECTION, type Database } from '../../database/database.tokens';
import type { DB } from '../../database/schema';
import { buscarSucursalUsuario } from '../sucursales/buscar-sucursal-usuario';
import type {
  KilometrajeLimpio,
  MantenimientoLimpio,
  UltimoKm,
} from './reglas-procesos-vehiculos';

/** Las dos tablas de captura; comparten encabezado (quien, vehiculo, dia). */
export type TablaVehiculo = 'kilometraje_oficina' | 'mantenimiento_vehiculo';

interface FilaComun {
  id: string;
  sucursalId: string;
  sucursalCodigo: string;
  /** `AAAA-MM-DD`. */
  fecha: string;
  /** `HH24:MI` de Tijuana de la captura. */
  hora: string;
  vehiculoId: string;
  vehiculoNombre: string;
  vendedorId: string | null;
  vendedorNombre: string | null;
  nombre: string | null;
  capturo: string;
}

export interface FilaKilometraje extends FilaComun {
  kmInicial: number;
  kmFinal: number;
}

export interface FilaMantenimiento extends FilaComun {
  comentario: string;
}

/**
 * SQL de Procesos -> Kilometraje y Mantenimiento de Vehiculos. Solo lo capturado
 * en el portal se lista y se corrige (`capturo_usuario_id` no nulo: el join con
 * `usuario` deja fuera lo de la app). Los metodos que escriben reciben la `trx`.
 */
@Injectable()
export class ProcesosVehiculosRepository {
  constructor(@Inject(DB_CONNECTION) private readonly db: Database) {}

  enTransaccion<T>(tarea: (trx: Transaction<DB>) => Promise<T>): Promise<T> {
    return this.db.transaction().execute(tarea);
  }

  buscarSucursalUsuario(
    usuarioId: string,
  ): Promise<{ id: string | null; codigo: string | null } | undefined> {
    return buscarSucursalUsuario(this.db, usuarioId);
  }

  /** Hoy en Tijuana, del reloj de Postgres (nunca UTC). */
  async hoyEnTijuana(): Promise<string> {
    const r = await sql<{ hoy: string }>`
      select to_char((now() at time zone 'America/Tijuana')::date, 'YYYY-MM-DD') as hoy
    `.execute(this.db);
    return r.rows[0].hoy;
  }

  async sucursalPorCodigo(
    codigo: string,
  ): Promise<{ id: string; codigo: string } | undefined> {
    return this.db
      .selectFrom('sucursal')
      .select(['id', 'codigo'])
      .where('codigo', '=', codigo)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
  }

  private consultaKm(db: Kysely<DB>) {
    return db
      .selectFrom('kilometraje_oficina as r')
      .innerJoin('sucursal as s', 's.id', 'r.sucursal_id')
      .innerJoin('usuario as u', 'u.id', 'r.capturo_usuario_id')
      .innerJoin('vehiculo as vh', 'vh.id', 'r.vehiculo_id')
      .leftJoin('vendedor as v', 'v.id', 'r.vendedor_id')
      .select([
        'r.id as id',
        'r.sucursal_id as sucursalId',
        's.codigo as sucursalCodigo',
        sql<string>`to_char(r.fecha, 'YYYY-MM-DD')`.as('fecha'),
        sql<string>`to_char(r.created_at at time zone 'America/Tijuana', 'HH24:MI')`.as(
          'hora',
        ),
        'r.vehiculo_id as vehiculoId',
        'vh.nombre as vehiculoNombre',
        'r.vendedor_id as vendedorId',
        'v.nombre as vendedorNombre',
        'r.nombre as nombre',
        'u.nombre as capturo',
        sql<number>`r.km_inicial::float8`.as('kmInicial'),
        sql<number>`r.km_final::float8`.as('kmFinal'),
      ])
      .where('r.deleted_at', 'is', null);
  }

  private consultaMantenimiento(db: Kysely<DB>) {
    return db
      .selectFrom('mantenimiento_vehiculo as r')
      .innerJoin('sucursal as s', 's.id', 'r.sucursal_id')
      .innerJoin('usuario as u', 'u.id', 'r.capturo_usuario_id')
      .innerJoin('vehiculo as vh', 'vh.id', 'r.vehiculo_id')
      .leftJoin('vendedor as v', 'v.id', 'r.vendedor_id')
      .select([
        'r.id as id',
        'r.sucursal_id as sucursalId',
        's.codigo as sucursalCodigo',
        sql<string>`to_char(r.fecha, 'YYYY-MM-DD')`.as('fecha'),
        sql<string>`to_char(r.created_at at time zone 'America/Tijuana', 'HH24:MI')`.as(
          'hora',
        ),
        'r.vehiculo_id as vehiculoId',
        'vh.nombre as vehiculoNombre',
        'r.vendedor_id as vendedorId',
        'v.nombre as vendedorNombre',
        'r.nombre as nombre',
        'u.nombre as capturo',
        'r.comentario as comentario',
      ])
      .where('r.deleted_at', 'is', null);
  }

  async listarKm(
    sucursalId: string,
    fecha: string,
  ): Promise<FilaKilometraje[]> {
    return this.consultaKm(this.db)
      .where('r.sucursal_id', '=', sucursalId)
      .where(sql<boolean>`r.fecha = ${fecha}::date`)
      .orderBy('r.created_at')
      .orderBy('r.id')
      .execute();
  }

  async listarMantenimientos(
    sucursalId: string,
    fecha: string,
  ): Promise<FilaMantenimiento[]> {
    return this.consultaMantenimiento(this.db)
      .where('r.sucursal_id', '=', sucursalId)
      .where(sql<boolean>`r.fecha = ${fecha}::date`)
      .orderBy('r.created_at')
      .orderBy('r.id')
      .execute();
  }

  async kmPorId(
    id: string,
    db: Kysely<DB> = this.db,
  ): Promise<FilaKilometraje | undefined> {
    return this.consultaKm(db).where('r.id', '=', id).executeTakeFirst();
  }

  async mantenimientoPorId(
    id: string,
    db: Kysely<DB> = this.db,
  ): Promise<FilaMantenimiento | undefined> {
    return this.consultaMantenimiento(db)
      .where('r.id', '=', id)
      .executeTakeFirst();
  }

  /** Bloquea la fila viva (`for update`); `false` si ya esta dada de baja. */
  async bloquear(
    tabla: TablaVehiculo,
    id: string,
    trx: Transaction<DB>,
  ): Promise<boolean> {
    const viva = await trx
      .selectFrom(tabla)
      .select('id')
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();
    return viva !== undefined;
  }

  /** Nombres escritos a mano en esa sucursal, uno por nombre sin mayusculas. */
  async nombres(sucursalId: string): Promise<string[]> {
    const r = await sql<{ nombre: string }>`
      select max(t.nombre) as nombre
        from (select nombre from kilometraje_oficina
               where deleted_at is null and nombre is not null and sucursal_id = ${sucursalId}
              union all
              select nombre from mantenimiento_vehiculo
               where deleted_at is null and nombre is not null and sucursal_id = ${sucursalId}) t
       group by lower(t.nombre)
       order by lower(t.nombre)
    `.execute(this.db);
    return r.rows.map((f) => f.nombre);
  }

  /** Un vehiculo, vivo o no, con su sucursal. */
  async vehiculo(id: string): Promise<
    | {
        id: string;
        nombre: string;
        sucursalCodigo: string;
        kmAlta: number | null;
      }
    | undefined
  > {
    return this.db
      .selectFrom('vehiculo as vh')
      .innerJoin('sucursal as s', 's.id', 'vh.sucursal_id')
      .select([
        'vh.id as id',
        'vh.nombre as nombre',
        's.codigo as sucursalCodigo',
        sql<number | null>`vh.km_inicial::float8`.as('kmAlta'),
      ])
      .where('vh.id', '=', id)
      .executeTakeFirst();
  }

  /**
   * Bloquea el vehiculo (serializa las capturas de su kilometraje) y lo devuelve
   * si es de esa sucursal; `elegible` = vivo y activo.
   */
  async bloquearVehiculo(
    id: string,
    sucursalId: string,
    trx: Transaction<DB>,
  ): Promise<{ nombre: string; elegible: boolean } | undefined> {
    const r = await sql<{ nombre: string; elegible: boolean }>`
      select nombre, (activo and deleted_at is null) as elegible
        from vehiculo
       where id = ${id} and sucursal_id = ${sucursalId}
         for no key update
    `.execute(trx);
    return r.rows[0];
  }

  /** Un vendedor vivo de esa sucursal (activo o no: la operacion ya paso). */
  async vendedorDeSucursal(
    vendedorId: string,
    sucursalId: string,
    trx: Transaction<DB>,
  ): Promise<boolean> {
    const v = await trx
      .selectFrom('vendedor')
      .select('id')
      .where('id', '=', vendedorId)
      .where('sucursal_id', '=', sucursalId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    return v !== undefined;
  }

  /**
   * El ultimo km final del vehiculo hasta ese dia, de la app (`jornada`) y del
   * portal. Del mismo dia gana el km mas alto; si se corrige un registro
   * (`excluir`) sin moverlo de vehiculo ni de dia, del mismo dia solo cuenta lo
   * capturado antes que el.
   */
  async ultimoKm(
    vehiculoId: string,
    fecha: string,
    excluir: string | null,
    db: Kysely<DB> = this.db,
  ): Promise<UltimoKm | null> {
    const r = await sql<UltimoKm>`
      select t.km::float8 as km, to_char(t.fecha, 'YYYY-MM-DD') as fecha, t.quien
        from (select j.km_final as km, j.fecha, v.nombre as quien, j.created_at
                from jornada j join vendedor v on v.id = j.vendedor_id
               where j.vehiculo_id = ${vehiculoId} and j.deleted_at is null
              union all
              select k.km_final, k.fecha, coalesce(v.nombre, k.nombre), k.created_at
                from kilometraje_oficina k left join vendedor v on v.id = k.vendedor_id
               where k.vehiculo_id = ${vehiculoId} and k.deleted_at is null
                 and (${excluir}::uuid is null or k.id <> ${excluir}::uuid)) t
       where t.fecha < ${fecha}::date
          or (t.fecha = ${fecha}::date
              and t.created_at < coalesce(
                    (select created_at from kilometraje_oficina
                      where id = ${excluir}::uuid and vehiculo_id = ${vehiculoId}
                        and fecha = ${fecha}::date),
                    'infinity'))
       order by t.fecha desc, t.km desc
       limit 1
    `.execute(db);
    return r.rows[0] ?? null;
  }

  async insertarKm(
    sucursalId: string,
    d: KilometrajeLimpio,
    usuarioId: string,
    trx: Transaction<DB>,
  ): Promise<string> {
    const { id } = await trx
      .insertInto('kilometraje_oficina')
      .values({
        sucursal_id: sucursalId,
        fecha: sql<Date>`${d.fecha}::date`,
        vehiculo_id: d.vehiculoId,
        vendedor_id: d.vendedorId,
        nombre: d.nombre,
        km_inicial: d.kmInicial,
        km_final: d.kmFinal,
        capturo_usuario_id: usuarioId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return id;
  }

  async actualizarKm(
    id: string,
    d: KilometrajeLimpio,
    usuarioId: string,
    trx: Transaction<DB>,
  ): Promise<void> {
    await trx
      .updateTable('kilometraje_oficina')
      .set({
        fecha: sql<Date>`${d.fecha}::date`,
        vehiculo_id: d.vehiculoId,
        vendedor_id: d.vendedorId,
        nombre: d.nombre,
        km_inicial: d.kmInicial,
        km_final: d.kmFinal,
        actualizado_por_usuario_id: usuarioId,
      })
      .where('id', '=', id)
      .execute();
  }

  async insertarMantenimiento(
    sucursalId: string,
    d: MantenimientoLimpio,
    usuarioId: string,
    trx: Transaction<DB>,
  ): Promise<string> {
    const { id } = await trx
      .insertInto('mantenimiento_vehiculo')
      .values({
        sucursal_id: sucursalId,
        fecha: sql<Date>`${d.fecha}::date`,
        vehiculo_id: d.vehiculoId,
        vendedor_id: d.vendedorId,
        nombre: d.nombre,
        comentario: d.comentario,
        origen: 'portal',
        capturo_usuario_id: usuarioId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return id;
  }

  async actualizarMantenimiento(
    id: string,
    d: MantenimientoLimpio,
    usuarioId: string,
    trx: Transaction<DB>,
  ): Promise<void> {
    await trx
      .updateTable('mantenimiento_vehiculo')
      .set({
        fecha: sql<Date>`${d.fecha}::date`,
        vehiculo_id: d.vehiculoId,
        vendedor_id: d.vendedorId,
        nombre: d.nombre,
        comentario: d.comentario,
        actualizado_por_usuario_id: usuarioId,
      })
      .where('id', '=', id)
      .execute();
  }

  async darDeBaja(
    tabla: TablaVehiculo,
    id: string,
    usuarioId: string,
    trx: Transaction<DB>,
  ): Promise<void> {
    await trx
      .updateTable(tabla)
      .set({ deleted_at: sql`now()`, actualizado_por_usuario_id: usuarioId })
      .where('id', '=', id)
      .execute();
  }
}
