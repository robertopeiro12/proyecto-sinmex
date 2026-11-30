import { Inject, Injectable } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import { DB_CONNECTION, type Database } from '../../database/database.tokens';
import { TOPE_EXCEL, type ConsultaReporte } from './reglas-reportes';
import type { FilaKm, RenglonMantenimiento } from './reglas-reportes-vehiculos';

/** Kilometraje de la app (`jornada`) y del portal (`kilometraje_oficina`), vivo. */
const KILOMETRAJE = sql`
  select j.fecha, j.sucursal_id, j.vehiculo_id, j.vendedor_id, null::text as nombre,
         j.km_inicial, j.km_final, j.id
    from jornada j where j.deleted_at is null
  union all
  select k.fecha, k.sucursal_id, k.vehiculo_id, k.vendedor_id, k.nombre,
         k.km_inicial, k.km_final, k.id
    from kilometraje_oficina k where k.deleted_at is null
`;

/** Lecturas de los reportes de Vehículos. */
@Injectable()
export class ReportesVehiculosRepository {
  constructor(@Inject(DB_CONNECTION) private readonly db: Database) {}

  private filtros(
    c: ConsultaReporte,
    conPersona: boolean,
  ): RawBuilder<unknown> {
    const cond: RawBuilder<unknown>[] = [
      sql`t.fecha between ${c.desde}::date and ${c.hasta}::date`,
    ];
    if (c.sucursalCodigo !== null)
      cond.push(sql`s.codigo = ${c.sucursalCodigo}`);
    if (c.vehiculoId !== null)
      cond.push(sql`t.vehiculo_id = ${c.vehiculoId}::uuid`);
    if (conPersona && c.persona !== null) {
      if (c.persona.tipo === 'vendedor')
        cond.push(sql`t.vendedor_id = ${c.persona.id}::uuid`);
      else if (c.persona.tipo === 'nombre')
        cond.push(sql`lower(t.nombre) = lower(${c.persona.nombre})`);
      // Aquí el usuario es quien manejó o reportó, nunca quien capturó.
      else cond.push(sql`false`);
    }
    return sql.join(cond, sql` and `);
  }

  /** Del más nuevo al más viejo. El resumen no filtra por usuario (cliente). */
  async kilometraje(
    c: ConsultaReporte,
    conPersona: boolean,
  ): Promise<FilaKm[]> {
    const r = await sql<FilaKm>`
      select t.vehiculo_id as "vehiculoId", vh.nombre as vehiculo, s.codigo as "sucursalCodigo",
             to_char(t.fecha, 'YYYY-MM-DD') as fecha,
             coalesce(v.nombre, t.nombre) as usuario,
             round(t.km_inicial * 10)::int as "kmInicialDecimas",
             round(t.km_final * 10)::int as "kmFinalDecimas"
        from (${KILOMETRAJE}) t
        join sucursal s on s.id = t.sucursal_id
        join vehiculo vh on vh.id = t.vehiculo_id
        left join vendedor v on v.id = t.vendedor_id
       where ${this.filtros(c, conPersona)}
       order by t.fecha desc, s.codigo, vh.nombre, t.km_inicial desc, t.id
       limit ${TOPE_EXCEL + 1}
    `.execute(this.db);
    return r.rows;
  }

  /** El último km final de cada vehículo antes de `desde`, en décimas. */
  async anteriores(c: ConsultaReporte): Promise<Map<string, number>> {
    const r = await sql<{ id: string; km: number }>`
      select distinct on (t.vehiculo_id) t.vehiculo_id as id, round(t.km_final * 10)::int as km
        from (${KILOMETRAJE}) t
       where t.fecha < ${c.desde}::date
         ${c.vehiculoId !== null ? sql`and t.vehiculo_id = ${c.vehiculoId}::uuid` : sql``}
       order by t.vehiculo_id, t.fecha desc, t.km_final desc
    `.execute(this.db);
    return new Map(r.rows.map((f) => [f.id, f.km]));
  }

  async mantenimientos(c: ConsultaReporte): Promise<RenglonMantenimiento[]> {
    const r = await sql<RenglonMantenimiento>`
      select to_char(t.fecha, 'YYYY-MM-DD') as fecha, s.codigo as "sucursalCodigo",
             coalesce(v.nombre, t.nombre) as usuario, vh.nombre as vehiculo, t.comentario
        from mantenimiento_vehiculo t
        join sucursal s on s.id = t.sucursal_id
        join vehiculo vh on vh.id = t.vehiculo_id
        left join vendedor v on v.id = t.vendedor_id
       where t.deleted_at is null and ${this.filtros(c, true)}
       order by t.fecha desc, t.registrado_en desc, t.id
       limit ${TOPE_EXCEL + 1}
    `.execute(this.db);
    return r.rows;
  }
}
