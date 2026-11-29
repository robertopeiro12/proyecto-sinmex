import { Inject, Injectable } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import { DB_CONNECTION, type Database } from '../../database/database.tokens';
import {
  ADMINISTRACION,
  TOPE_EXCEL,
  type ConsultaReporte,
} from './reglas-reportes';
import type {
  LineaMerma,
  RenglonConsumoDetallado,
  RenglonProduccionCompras,
  RenglonPromocion,
  RenglonRetiro,
} from './reglas-reportes-operacion';

/** Una línea de consumo; el resumen las suma por tamaño. */
export interface LineaConsumo extends RenglonConsumoDetallado {
  volumen: string;
}

/**
 * Lecturas de los reportes de producto (Merma, Retiro, Promociones, Consumo,
 * Producción/Compras). Una consulta `union all` por reporte; todo vivo. El
 * "usuario" (G5): app = vendedor; portal = vendedor del proceso si lo hay, si
 * no quien capturó. Un filtro de persona `v:` mira al vendedor; `u:`, a quien
 * capturó cuando no hay vendedor.
 */
@Injectable()
export class ReportesOperacionRepository {
  constructor(@Inject(DB_CONNECTION) private readonly db: Database) {}

  /** Filtros comunes sobre las columnas estándar de cada unión. */
  private filtros(
    c: ConsultaReporte,
    opc: { persona?: boolean; productos?: boolean; presentaciones?: boolean },
  ): RawBuilder<unknown> {
    const cond: RawBuilder<unknown>[] = [sql`true`];
    if (c.sucursalCodigo !== null)
      cond.push(sql`t.sucursal = ${c.sucursalCodigo}`);
    if (opc.persona !== false && c.persona !== null) {
      if (c.persona.tipo === 'vendedor')
        cond.push(sql`t.vendedor_id = ${c.persona.id}::uuid`);
      else
        cond.push(
          sql`t.vendedor_id is null and t.capturo_id = ${c.persona.id}::uuid`,
        );
    }
    if (opc.productos !== false && c.productos !== null)
      cond.push(sql`t.producto_id = any(${c.productos}::uuid[])`);
    if (opc.presentaciones !== false && c.presentaciones !== null)
      cond.push(sql`t.presentacion_id = any(${c.presentaciones}::uuid[])`);
    return sql.join(cond, sql` and `);
  }

  async merma(
    c: ConsultaReporte,
    soloRecibida: boolean,
  ): Promise<LineaMerma[]> {
    const cond: RawBuilder<unknown>[] = [sql`true`];
    if (c.clienteId !== null)
      cond.push(sql`t.cliente_id = ${c.clienteId}::uuid`);
    if (soloRecibida) cond.push(sql`t.cliente_id is not null`);
    if (c.causas !== null)
      cond.push(sql`t.motivo_id = any(${c.causas}::uuid[])`);
    const r = await sql<{
      id: string;
      origen: 'app' | 'procesos' | 'registro';
      fecha: string;
      sucursal: string;
      cliente: string;
      usuario: string;
      causa: string;
      lado: 'recibida' | 'cambiada';
      producto: string;
      volumen: string;
      piezas: number;
    }>`
      select t.id, t.origen, t.fecha, t.sucursal, t.cliente, t.usuario,
             coalesce(mm.nombre, 'Sin causa') as causa, t.lado,
             p.nombre as producto, pr.volumen, t.piezas
        from (
          select mi.id::text as id, 'app' as origen,
                 to_char(mi.fecha, 'YYYY-MM-DD') as fecha, s.codigo as sucursal,
                 mi.cliente_id, coalesce(c.nombre, 'Vehículo') as cliente,
                 v.nombre as usuario, mi.vendedor_id, null::uuid as capturo_id,
                 mi.motivo_merma_id as motivo_id,
                 case when mi.tipo = 'merma_cliente' and l.sentido = 'entregado'
                      then 'cambiada' else 'recibida' end as lado,
                 l.presentacion_id, l.piezas
            from movimiento_inventario mi
            join movimiento_inventario_linea l on l.movimiento_id = mi.id
            join sucursal s on s.id = mi.sucursal_id
            join vendedor v on v.id = mi.vendedor_id
            left join cliente c on c.id = mi.cliente_id
           where mi.tipo in ('merma_cliente', 'merma_trayecto')
             and mi.deleted_at is null
             and mi.fecha between ${c.desde}::date and ${c.hasta}::date
          union all
          select po.id::text, 'procesos', to_char(po.fecha, 'YYYY-MM-DD'),
                 s.codigo,
                 case when po.merma_de = 'cliente' then po.cliente_id end,
                 case when po.merma_de = 'cliente' then c.nombre else 'Almacén' end,
                 coalesce(v.nombre, u.nombre), po.vendedor_id, po.capturo_usuario_id,
                 null::uuid,
                 case when po.merma_de = 'cliente' and l.sentido = 'entregado'
                      then 'cambiada' else 'recibida' end,
                 l.presentacion_id, l.piezas
            from proceso_oficina po
            join proceso_oficina_linea l on l.proceso_id = po.id
            join sucursal s on s.id = po.sucursal_id
            join usuario u on u.id = po.capturo_usuario_id
            left join vendedor v on v.id = po.vendedor_id
            left join cliente c on c.id = po.cliente_id
           where po.tipo = 'merma' and po.deleted_at is null
             and po.fecha between ${c.desde}::date and ${c.hasta}::date
          union all
          select oa.id::text, 'registro', to_char(oa.fecha, 'YYYY-MM-DD'),
                 s.codigo, null::uuid, 'Almacén', u.nombre, null::uuid,
                 oa.capturo_usuario_id, oa.motivo_merma_id, 'recibida',
                 l.presentacion_id, l.piezas
            from operacion_almacen oa
            join operacion_almacen_linea l on l.operacion_id = oa.id
            join sucursal s on s.id = oa.sucursal_id
            join usuario u on u.id = oa.capturo_usuario_id
           where oa.tipo = 'merma' and oa.deleted_at is null
             and oa.fecha between ${c.desde}::date and ${c.hasta}::date
        ) t
        join presentacion pr on pr.id = t.presentacion_id
        join producto p on p.id = pr.producto_id
        left join motivo_merma mm on mm.id = t.motivo_id
       where ${this.filtros(c, { productos: false, presentaciones: false })}
         and ${sql.join(cond, sql` and `)}
       limit ${TOPE_EXCEL * 4 + 1}
    `.execute(this.db);
    return r.rows.map((x) => ({
      id: x.id,
      origen: x.origen,
      fecha: x.fecha,
      sucursalCodigo: x.sucursal,
      cliente: x.cliente,
      usuario: x.usuario,
      causa: x.causa,
      lado: x.lado,
      producto: x.producto,
      volumen: x.volumen,
      piezas: Number(x.piezas),
    }));
  }

  async retiros(c: ConsultaReporte): Promise<RenglonRetiro[]> {
    const r = await sql<{
      fecha: string;
      sucursal: string;
      usuario: string;
      producto: string;
      volumen: string;
      piezas: number;
    }>`
      select t.fecha, t.sucursal, t.usuario, p.nombre as producto,
             pr.volumen, t.piezas
        from (
          select to_char(oa.fecha, 'YYYY-MM-DD') as fecha, s.codigo as sucursal,
                 u.nombre as usuario, null::uuid as vendedor_id,
                 oa.capturo_usuario_id as capturo_id, l.presentacion_id, l.piezas
            from operacion_almacen oa
            join operacion_almacen_linea l on l.operacion_id = oa.id
            join sucursal s on s.id = oa.sucursal_id
            join usuario u on u.id = oa.capturo_usuario_id
           where oa.tipo = 'retiro_merma' and oa.estado = 'autorizado'
             and oa.deleted_at is null
             and oa.fecha between ${c.desde}::date and ${c.hasta}::date
        ) t
        join presentacion pr on pr.id = t.presentacion_id
        join producto p on p.id = pr.producto_id
       where ${this.filtros(c, { presentaciones: false, productos: false })}
         ${c.productos !== null ? sql`and pr.producto_id = any(${c.productos}::uuid[])` : sql``}
       order by t.fecha, t.sucursal, t.usuario, p.nombre, pr.volumen
       limit ${TOPE_EXCEL + 1}
    `.execute(this.db);
    return r.rows.map((x) => ({
      fecha: x.fecha,
      sucursalCodigo: x.sucursal,
      usuario: x.usuario,
      producto: `${x.producto} ${x.volumen}`,
      cantidad: Number(x.piezas),
    }));
  }

  async promociones(
    c: ConsultaReporte,
    tipoCliente: 'cliente' | 'prospecto' | null,
  ): Promise<RenglonPromocion[]> {
    const r = await sql<{
      fecha: string;
      sucursal: string;
      usuario: string;
      cliente: string;
      es_prospecto: boolean;
      producto: string;
      volumen: string;
      piezas: number;
    }>`
      select t.fecha, t.sucursal, t.usuario, c.nombre as cliente,
             (c.tipo = 'prospecto') as es_prospecto, p.nombre as producto,
             pr.volumen, t.piezas
        from (
          select to_char(vn.fecha, 'YYYY-MM-DD') as fecha, s.codigo as sucursal,
                 coalesce(v.nombre, ${ADMINISTRACION}) as usuario,
                 vn.vendedor_id, null::uuid as capturo_id, vn.cliente_id,
                 d.presentacion_id, sum(d.cantidad_promocion)::int as piezas
            from venta_nota_detalle d
            join venta_nota vn on vn.id = d.venta_nota_id
            join sucursal s on s.id = vn.sucursal_id
            left join vendedor v on v.id = vn.vendedor_id
           where vn.deleted_at is null and d.deleted_at is null
             and d.cantidad_promocion > 0
             and vn.fecha between ${c.desde}::date and ${c.hasta}::date
           group by vn.id, vn.fecha, s.codigo, v.nombre, vn.vendedor_id,
                    vn.cliente_id, d.presentacion_id
          union all
          select to_char(po.fecha, 'YYYY-MM-DD'), s.codigo,
                 coalesce(v.nombre, u.nombre), po.vendedor_id,
                 po.capturo_usuario_id, po.cliente_id, l.presentacion_id,
                 l.piezas
            from proceso_oficina po
            join proceso_oficina_linea l on l.proceso_id = po.id
            join sucursal s on s.id = po.sucursal_id
            join usuario u on u.id = po.capturo_usuario_id
            left join vendedor v on v.id = po.vendedor_id
           where po.tipo = 'promocion' and po.deleted_at is null
             and po.fecha between ${c.desde}::date and ${c.hasta}::date
        ) t
        join cliente c on c.id = t.cliente_id
        join presentacion pr on pr.id = t.presentacion_id
        join producto p on p.id = pr.producto_id
       where ${this.filtros(c, { productos: false, presentaciones: false })}
         ${c.productos !== null ? sql`and pr.producto_id = any(${c.productos}::uuid[])` : sql``}
         ${c.presentaciones !== null ? sql`and t.presentacion_id = any(${c.presentaciones}::uuid[])` : sql``}
         ${tipoCliente !== null ? sql`and c.tipo = ${tipoCliente}` : sql``}
       order by t.fecha, t.sucursal, t.usuario, c.nombre, p.nombre, pr.volumen
       limit ${TOPE_EXCEL + 1}
    `.execute(this.db);
    return r.rows.map((x) => ({
      fecha: x.fecha,
      sucursalCodigo: x.sucursal,
      usuario: x.usuario,
      cliente: x.cliente,
      esProspecto: x.es_prospecto,
      producto: x.producto,
      presentacion: x.volumen,
      cantidad: Number(x.piezas),
    }));
  }

  /** Líneas de consumo; el filtro de persona y producto solo va en el detallado. */
  async consumo(
    c: ConsultaReporte,
    detallado: boolean,
  ): Promise<LineaConsumo[]> {
    const r = await sql<{
      fecha: string;
      sucursal: string;
      usuario: string;
      producto: string;
      volumen: string;
      piezas: number;
    }>`
      select t.fecha, t.sucursal, t.usuario, p.nombre as producto,
             pr.volumen, t.piezas
        from (
          select to_char(mi.fecha, 'YYYY-MM-DD') as fecha, s.codigo as sucursal,
                 v.nombre as usuario, mi.vendedor_id, null::uuid as capturo_id,
                 l.presentacion_id, l.piezas
            from movimiento_inventario mi
            join movimiento_inventario_linea l on l.movimiento_id = mi.id
            join sucursal s on s.id = mi.sucursal_id
            join vendedor v on v.id = mi.vendedor_id
           where mi.tipo = 'consumo' and mi.deleted_at is null
             and mi.fecha between ${c.desde}::date and ${c.hasta}::date
          union all
          select to_char(oa.fecha, 'YYYY-MM-DD'), s.codigo, u.nombre,
                 null::uuid, oa.capturo_usuario_id, l.presentacion_id, l.piezas
            from operacion_almacen oa
            join operacion_almacen_linea l on l.operacion_id = oa.id
            join sucursal s on s.id = oa.sucursal_id
            join usuario u on u.id = oa.capturo_usuario_id
           where oa.tipo = 'consumo' and oa.deleted_at is null
             and oa.fecha between ${c.desde}::date and ${c.hasta}::date
          union all
          select to_char(po.fecha, 'YYYY-MM-DD'), s.codigo,
                 coalesce(v.nombre, u.nombre), po.vendedor_id,
                 po.capturo_usuario_id, l.presentacion_id, l.piezas
            from proceso_oficina po
            join proceso_oficina_linea l on l.proceso_id = po.id
            join sucursal s on s.id = po.sucursal_id
            join usuario u on u.id = po.capturo_usuario_id
            left join vendedor v on v.id = po.vendedor_id
           where po.tipo = 'consumo' and po.deleted_at is null
             and po.fecha between ${c.desde}::date and ${c.hasta}::date
        ) t
        join presentacion pr on pr.id = t.presentacion_id
        join producto p on p.id = pr.producto_id
       where ${this.filtros(c, { persona: detallado, productos: false, presentaciones: false })}
         ${detallado && c.productos !== null ? sql`and pr.producto_id = any(${c.productos}::uuid[])` : sql``}
         ${c.presentaciones !== null ? sql`and t.presentacion_id = any(${c.presentaciones}::uuid[])` : sql``}
       order by t.fecha, t.sucursal, t.usuario, p.nombre, pr.volumen
       limit ${TOPE_EXCEL * 4 + 1}
    `.execute(this.db);
    return r.rows.map((x) => ({
      fecha: x.fecha,
      sucursalCodigo: x.sucursal,
      usuario: x.usuario,
      producto: x.producto,
      presentacion: x.volumen,
      volumen: x.volumen,
      cantidad: Number(x.piezas),
    }));
  }

  async produccionCompras(
    c: ConsultaReporte,
  ): Promise<RenglonProduccionCompras[]> {
    const r = await sql<{
      fecha: string;
      sucursal: string;
      usuario: string;
      producto: string;
      volumen: string;
      piezas: number;
    }>`
      select to_char(oa.fecha, 'YYYY-MM-DD') as fecha, s.codigo as sucursal,
             u.nombre as usuario, p.nombre as producto, pr.volumen, l.piezas
        from operacion_almacen oa
        join operacion_almacen_linea l on l.operacion_id = oa.id
        join sucursal s on s.id = oa.sucursal_id
        join usuario u on u.id = oa.capturo_usuario_id
        join presentacion pr on pr.id = l.presentacion_id
        join producto p on p.id = pr.producto_id
       where oa.tipo = 'entrada' and oa.deleted_at is null
         and oa.fecha between ${c.desde}::date and ${c.hasta}::date
         ${c.sucursalCodigo !== null ? sql`and s.codigo = ${c.sucursalCodigo}` : sql``}
         ${c.productos !== null ? sql`and pr.producto_id = any(${c.productos}::uuid[])` : sql``}
         ${c.presentaciones !== null ? sql`and l.presentacion_id = any(${c.presentaciones}::uuid[])` : sql``}
       order by oa.fecha, s.codigo, u.nombre, p.nombre, pr.volumen
       limit ${TOPE_EXCEL + 1}
    `.execute(this.db);
    return r.rows.map((x) => ({
      fecha: x.fecha,
      sucursalCodigo: x.sucursal,
      usuario: x.usuario,
      producto: x.producto,
      presentacion: x.volumen,
      cantidad: Number(x.piezas),
    }));
  }
}
