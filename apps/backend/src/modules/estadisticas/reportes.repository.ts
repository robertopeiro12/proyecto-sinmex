import { Inject, Injectable } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import { DB_CONNECTION, type Database } from '../../database/database.tokens';
import { buscarSucursalUsuario } from '../sucursales/buscar-sucursal-usuario';
import {
  TOPE_EXCEL,
  type ConsultaReporte,
  type LineaVenta,
} from './reglas-reportes';

export interface OpcionesReportes {
  vendedores: { id: string; nombre: string }[];
  usuarios: { id: string; nombre: string }[];
  presentaciones: { id: string; volumen: string; producto: string }[];
  productos: { id: string; nombre: string }[];
  causas: { id: string; nombre: string }[];
}

/** Lecturas de los reportes fijos del Módulo de Información. Solo lectura. */
@Injectable()
export class ReportesRepository {
  constructor(@Inject(DB_CONNECTION) private readonly db: Database) {}

  buscarSucursalUsuario(usuarioId: string) {
    return buscarSucursalUsuario(this.db, usuarioId);
  }

  /** código → nombre de todas las sucursales (también las dadas de baja: es historia). */
  async nombresSucursales(): Promise<Record<string, string>> {
    const filas = await this.db
      .selectFrom('sucursal')
      .select(['codigo', 'nombre'])
      .execute();
    return Object.fromEntries(filas.map((f) => [f.codigo, f.nombre]));
  }

  /**
   * Una sola lectura de líneas para las tres de Ventas (así cuadran siempre):
   * líneas vivas con piezas vendidas (`cantidad > 0`; el regalo no es venta) de
   * ventas vivas, una fila por (nota, presentación). La sucursal es la de la venta.
   * Pide a lo más `TOPE_EXCEL + 1` filas.
   */
  async lineasVentas(c: ConsultaReporte): Promise<LineaVenta[]> {
    const cond: RawBuilder<unknown>[] = [
      sql`vn.deleted_at is null`,
      sql`d.deleted_at is null`,
      sql`d.cantidad > 0`,
      sql`vn.fecha between ${c.desde}::date and ${c.hasta}::date`,
    ];
    if (c.sucursalCodigo !== null)
      cond.push(sql`s.codigo = ${c.sucursalCodigo}`);
    if (c.vendedor === 'administracion') cond.push(sql`vn.vendedor_id is null`);
    else if (c.vendedor !== null)
      cond.push(sql`vn.vendedor_id = ${c.vendedor}::uuid`);
    if (c.clienteId !== null)
      cond.push(sql`vn.cliente_id = ${c.clienteId}::uuid`);
    if (c.presentaciones !== null)
      cond.push(sql`d.presentacion_id = any(${c.presentaciones}::uuid[])`);
    if (c.productos !== null)
      cond.push(sql`pr.producto_id = any(${c.productos}::uuid[])`);

    const filas = await sql<{
      fecha: string;
      sucursal: string;
      venta_nota_id: string;
      folio: string;
      cliente: string;
      vendedor: string | null;
      presentacion_id: string;
      producto_id: string;
      producto: string;
      volumen: string;
      piezas: number;
      monto: string;
    }>`
      select to_char(vn.fecha, 'YYYY-MM-DD') as fecha, s.codigo as sucursal,
             vn.id as venta_nota_id, vn.folio, c.nombre as cliente,
             v.nombre as vendedor, d.presentacion_id, pr.producto_id,
             p.nombre as producto, pr.volumen,
             sum(d.cantidad)::int as piezas,
             sum(round(d.cantidad * d.precio * 100))::text as monto
        from venta_nota_detalle d
        join venta_nota vn on vn.id = d.venta_nota_id
        join presentacion pr on pr.id = d.presentacion_id
        join producto p on p.id = pr.producto_id
        join cliente c on c.id = vn.cliente_id
        join sucursal s on s.id = vn.sucursal_id
        left join vendedor v on v.id = vn.vendedor_id
       where ${sql.join(cond, sql` and `)}
       group by vn.fecha, s.codigo, vn.id, vn.folio, c.nombre, v.nombre,
                d.presentacion_id, pr.producto_id, p.nombre, pr.volumen
       order by vn.fecha, vn.folio
       limit ${TOPE_EXCEL + 1}
    `.execute(this.db);

    return filas.rows.map((r) => ({
      fecha: r.fecha,
      sucursalCodigo: r.sucursal,
      ventaNotaId: r.venta_nota_id,
      folio: r.folio,
      cliente: r.cliente,
      vendedor: r.vendedor,
      presentacionId: r.presentacion_id,
      productoId: r.producto_id,
      producto: r.producto,
      volumen: r.volumen,
      piezas: Number(r.piezas),
      montoCentavos: Number(r.monto),
    }));
  }

  /**
   * Listas de los filtros del portal. Vendedores y usuarios de la(s) sucursal(es)
   * del alcance (con los dados de baja: es historia); los usuarios generales
   * (sin sucursal) salen siempre. Catálogos completos, desactivados incluidos.
   */
  async opciones(codigoSucursal: string | null): Promise<OpcionesReportes> {
    const filtroVendedor =
      codigoSucursal === null ? sql`true` : sql`s.codigo = ${codigoSucursal}`;
    const filtroUsuario =
      codigoSucursal === null
        ? sql`true`
        : sql`(u.sucursal_id is null or s.codigo = ${codigoSucursal})`;

    const [vendedores, usuarios, presentaciones, productos, causas] =
      await Promise.all([
        sql<{ id: string; nombre: string }>`
          select v.id, v.nombre from vendedor v
            join sucursal s on s.id = v.sucursal_id
           where ${filtroVendedor} order by v.nombre`.execute(this.db),
        sql<{ id: string; nombre: string }>`
          select u.id, u.nombre from usuario u
            left join sucursal s on s.id = u.sucursal_id
           where ${filtroUsuario} order by u.nombre`.execute(this.db),
        sql<{ id: string; volumen: string; producto: string }>`
          select pr.id, pr.volumen, p.nombre as producto
            from presentacion pr join producto p on p.id = pr.producto_id
           order by p.nombre, pr.volumen`.execute(this.db),
        sql<{ id: string; nombre: string }>`
          select id, nombre from producto order by nombre`.execute(this.db),
        sql<{ id: string; nombre: string }>`
          select id, nombre from motivo_merma order by nombre`.execute(this.db),
      ]);
    return {
      vendedores: vendedores.rows,
      usuarios: usuarios.rows,
      presentaciones: presentaciones.rows,
      productos: productos.rows,
      causas: causas.rows,
    };
  }
}
