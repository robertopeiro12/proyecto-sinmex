import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { DB_CONNECTION, type Database } from '../../database/database.tokens';
import type { LineaAnalisis } from './reglas-analisis-cliente';

interface Rango {
  clienteId: string;
  desde: string;
  hasta: string;
}

/** Lecturas de Análisis de Cliente: todo vivo y de un solo cliente. */
@Injectable()
export class AnalisisClienteRepository {
  constructor(@Inject(DB_CONNECTION) private readonly db: Database) {}

  /** Un cliente vivo (no prospecto), con su sucursal. */
  async cliente(id: string): Promise<
    | {
        id: string;
        nombre: string;
        diasCredito: number | null;
        sucursalCodigo: string;
      }
    | undefined
  > {
    return this.db
      .selectFrom('cliente as c')
      .innerJoin('sucursal as s', 's.id', 'c.sucursal_id')
      .select([
        'c.id as id',
        'c.nombre as nombre',
        'c.plazo_credito_dias as diasCredito',
        's.codigo as sucursalCodigo',
      ])
      .where('c.id', '=', id)
      .where('c.tipo', '=', 'cliente')
      .where('c.deleted_at', 'is', null)
      .executeTakeFirst();
  }

  /**
   * Ventas, merma recibida y promoción por presentación. Las regaladas valen el
   * precio del cliente en la fecha del regalo: el de la propia línea de la nota
   * si también se vendió; si no (solo regalo, Procesos), el propio o el de su lista, la misma regla de
   * `PreciosRepository.presentacionesConPrecio` (sin precio de lista no hay
   * precio), pero también para presentaciones ya dadas de baja: es historia.
   */
  async lineas(r: Rango): Promise<LineaAnalisis[]> {
    const filas = await sql<{
      producto_id: string;
      producto: string;
      volumen: string;
      piezas: string;
      importe: string;
      merma: string;
      promocion: string;
      importe_promocion: string;
      sin_precio: string;
    }>`
      with mov as (
        select d.presentacion_id, vn.fecha, d.cantidad as piezas,
               round(d.cantidad * d.precio * 100) as importe,
               0 as merma, d.cantidad_promocion as promocion,
               -- El precio congelado de la nota; una linea solo regalada no lo tiene.
               case when d.cantidad > 0 then d.precio end as precio_nota
          from venta_nota_detalle d
          join venta_nota vn on vn.id = d.venta_nota_id
         where vn.cliente_id = ${r.clienteId}
           and vn.deleted_at is null and d.deleted_at is null
           and vn.fecha between ${r.desde}::date and ${r.hasta}::date
        union all
        select l.presentacion_id, mi.fecha, 0, 0, l.piezas, 0, null
          from movimiento_inventario mi
          join movimiento_inventario_linea l on l.movimiento_id = mi.id
         where mi.cliente_id = ${r.clienteId}
           and mi.tipo = 'merma_cliente' and l.sentido = 'recibido'
           and mi.deleted_at is null
           and mi.fecha between ${r.desde}::date and ${r.hasta}::date
        union all
        select l.presentacion_id, po.fecha, 0, 0,
               case when po.tipo = 'merma' then l.piezas else 0 end,
               case when po.tipo = 'promocion' then l.piezas else 0 end, null
          from proceso_oficina po
          join proceso_oficina_linea l on l.proceso_id = po.id
         where po.cliente_id = ${r.clienteId}
           and ((po.tipo = 'merma' and po.merma_de = 'cliente' and l.sentido = 'recibido')
                or po.tipo = 'promocion')
           and po.deleted_at is null
           and po.fecha between ${r.desde}::date and ${r.hasta}::date
      ),
      conprecio as (
        select m.*,
               coalesce(m.precio_nota,
                        case when lista.precio is not null
                             then coalesce(propio.precio, lista.precio) end) as precio
          from mov m
          join cliente c on c.id = ${r.clienteId}
          left join lateral (
            select p.precio from precio p
             where p.presentacion_id = m.presentacion_id
               and p.lista_precio_id = c.lista_precio_id
               and p.sucursal_id = c.sucursal_id
               and p.deleted_at is null and p.vigente_desde <= m.fecha
             order by p.vigente_desde desc limit 1
          ) lista on m.promocion > 0 and m.precio_nota is null
          left join lateral (
            select cp.precio from cliente_precio cp
             where cp.presentacion_id = m.presentacion_id
               and cp.cliente_id = c.id
               and cp.deleted_at is null and cp.vigente_desde <= m.fecha
             order by cp.vigente_desde desc limit 1
          ) propio on m.promocion > 0 and m.precio_nota is null
      )
      select pr.producto_id, p.nombre as producto, pr.volumen,
             sum(m.piezas)::text as piezas, sum(m.importe)::text as importe,
             sum(m.merma)::text as merma, sum(m.promocion)::text as promocion,
             coalesce(sum(round(m.promocion * m.precio * 100)), 0)::text as importe_promocion,
             sum(case when m.precio is null then m.promocion else 0 end)::text as sin_precio
        from conprecio m
        join presentacion pr on pr.id = m.presentacion_id
        join producto p on p.id = pr.producto_id
       group by pr.id, pr.producto_id, p.nombre, pr.volumen
       order by p.nombre, pr.volumen, pr.id
    `.execute(this.db);
    return filas.rows.map((f) => ({
      productoId: f.producto_id,
      producto: f.producto,
      volumen: f.volumen,
      piezas: Number(f.piezas),
      importeCentavos: Number(f.importe),
      merma: Number(f.merma),
      promocion: Number(f.promocion),
      importePromocionCentavos: Number(f.importe_promocion),
      promocionSinPrecio: Number(f.sin_precio),
    }));
  }

  /** Días en que estuvo en la ruta diaria (viva) de algún vendedor. */
  async diasEnRuta(r: Rango): Promise<string[]> {
    const filas = await sql<{ dia: string }>`
      select distinct to_char(fecha, 'YYYY-MM-DD') as dia
        from ruta
       where cliente_id = ${r.clienteId} and tipo = 'diaria' and deleted_at is null
         and fecha between ${r.desde}::date and ${r.hasta}::date
    `.execute(this.db);
    return filas.rows.map((f) => f.dia);
  }

  /** Días en que compró: una nota viva con piezas vendidas (solo regaladas no cuenta). */
  async diasDeCompra(r: Rango): Promise<string[]> {
    const filas = await sql<{ dia: string }>`
      select distinct to_char(vn.fecha, 'YYYY-MM-DD') as dia
        from venta_nota vn
        join venta_nota_detalle d on d.venta_nota_id = vn.id
       where vn.cliente_id = ${r.clienteId}
         and vn.deleted_at is null and d.deleted_at is null and d.cantidad > 0
         and vn.fecha between ${r.desde}::date and ${r.hasta}::date
    `.execute(this.db);
    return filas.rows.map((f) => f.dia);
  }
}
