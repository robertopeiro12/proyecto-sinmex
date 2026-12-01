import { Inject, Injectable } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import { DB_CONNECTION, type Database } from '../../database/database.tokens';
import { aCentavos } from '../sincronizacion/dinero';
import { buscarSucursalUsuario } from '../sucursales/buscar-sucursal-usuario';
import {
  TOPE_EXCEL,
  type ConsultaReporte,
  type LineaVenta,
  type MovCobranza,
  type SumaVenta,
} from './reglas-reportes';

/** Una nota con saldo al cierre de un día (Cuentas por Cobrar). */
export interface NotaCxcLeida {
  fecha: string;
  sucursalCodigo: string;
  folio: string;
  clienteId: string;
  cliente: string;
  vendedor: string | null;
  plazoDias: number | null;
  saldoCentavos: number;
}

export interface OpcionesReportes {
  vendedores: { id: string; nombre: string }[];
  usuarios: { id: string; nombre: string }[];
  presentaciones: { id: string; volumen: string; producto: string }[];
  productos: { id: string; nombre: string }[];
  causas: { id: string; nombre: string }[];
  vehiculos: { id: string; nombre: string }[];
  /** Nombres escritos a mano en Procesos (Vehículos). */
  nombres: string[];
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
   * Las tres de Ventas leen con las MISMAS condiciones (así cuadran siempre):
   * líneas vivas con piezas vendidas (`cantidad > 0`; el regalo no es venta) de
   * ventas vivas. La sucursal es la de la venta.
   */
  private condicionesVentas(c: ConsultaReporte): RawBuilder<unknown> {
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
    return sql.join(cond, sql` and `);
  }

  /**
   * Ventas en General y por Producto: ya sumado por (día, sucursal,
   * presentación), sin tope de lectura (a lo más días × sucursales ×
   * presentaciones filas). Monto = Σ round(cantidad × precio × 100) por línea,
   * la misma cuenta que `lineasVentas`.
   */
  async sumasVentas(c: ConsultaReporte): Promise<SumaVenta[]> {
    const filas = await sql<{
      fecha: string;
      sucursal: string;
      presentacion_id: string;
      producto_id: string;
      producto: string;
      volumen: string;
      piezas: string;
      monto: string;
    }>`
      select to_char(vn.fecha, 'YYYY-MM-DD') as fecha, s.codigo as sucursal,
             d.presentacion_id, pr.producto_id, p.nombre as producto, pr.volumen,
             sum(d.cantidad)::text as piezas,
             sum(round(d.cantidad * d.precio * 100))::text as monto
        from venta_nota_detalle d
        join venta_nota vn on vn.id = d.venta_nota_id
        join presentacion pr on pr.id = d.presentacion_id
        join producto p on p.id = pr.producto_id
        join sucursal s on s.id = vn.sucursal_id
       where ${this.condicionesVentas(c)}
       group by vn.fecha, s.codigo, d.presentacion_id, pr.producto_id,
                p.nombre, pr.volumen
       order by vn.fecha, s.codigo
    `.execute(this.db);
    return filas.rows.map((r) => ({
      fecha: r.fecha,
      sucursalCodigo: r.sucursal,
      presentacionId: r.presentacion_id,
      productoId: r.producto_id,
      producto: r.producto,
      volumen: r.volumen,
      piezas: Number(r.piezas),
      montoCentavos: Number(r.monto),
    }));
  }

  /**
   * Ventas por Cliente: una fila por (nota, presentación). Pide a lo más
   * `TOPE_EXCEL + 1` filas: si llegan más de `TOPE_EXCEL`, el servicio no
   * agrupa (la última nota podría venir cortada) y responde con el tope.
   */
  async lineasVentas(c: ConsultaReporte): Promise<LineaVenta[]> {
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
       where ${this.condicionesVentas(c)}
       group by vn.fecha, s.codigo, vn.id, vn.folio, c.nombre, v.nombre,
                d.presentacion_id, pr.producto_id, p.nombre, pr.volumen
       order by vn.fecha, vn.folio, d.presentacion_id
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
   * La misma cobranza que lee Tesorería (`CobranzaTesoreriaRepository`), con los
   * mismos criterios, pero por rango y con quién cobró: abonos vivos
   * `venta_contado` de ventas vivas (sucursal de la venta; con vendedor si la
   * venta lo tiene) y `cobro` vivo de origen `cobro` (sucursal del cliente; con
   * vendedor si el cobro lo tiene). Nunca saldo a favor.
   */
  async movimientosCobranza(
    desde: string,
    hasta: string,
    codigoSucursal: string | null,
  ): Promise<MovCobranza[]> {
    const r = await sql<{
      fecha: string;
      tipo: 'contado' | 'credito';
      con_vendedor: boolean;
      metodo: string;
      monto: string;
    }>`
      select fecha, tipo, con_vendedor, metodo, sum(monto)::text as monto
      from (
        select to_char(c.fecha_pago, 'YYYY-MM-DD') as fecha, 'credito' as tipo,
               c.vendedor_id is not null as con_vendedor,
               -- El tio (Preguntas Reportes, 3 = C): el vendedor no cobra transferencia
               -- ni cheque; lo que llega de la app (sin usuario que capturo) es Efectivo.
               case when c.capturo_usuario_id is null then 'efectivo' else c.metodo_pago end as metodo,
               c.monto
          from cobro c
          join cliente cl on cl.id = c.cliente_id
          join sucursal s on s.id = cl.sucursal_id
         where c.deleted_at is null
           and c.origen = 'cobro'
           and c.metodo_pago in ('efectivo', 'transferencia', 'cheque')
           and c.fecha_pago between ${desde}::date and ${hasta}::date
           and (${codigoSucursal}::text is null or s.codigo = ${codigoSucursal}::text)
        union all
        select to_char(a.fecha_pago, 'YYYY-MM-DD'), 'contado',
               vn.vendedor_id is not null,
               case when vn.origen = 'portal' then a.metodo_pago else 'efectivo' end,
               a.monto
          from cobranza_abono a
          join venta_nota vn on vn.id = a.venta_nota_id
          join sucursal s on s.id = vn.sucursal_id
         where a.deleted_at is null
           and vn.deleted_at is null
           and a.origen = 'venta_contado'
           and a.metodo_pago in ('efectivo', 'transferencia', 'cheque')
           and a.fecha_pago between ${desde}::date and ${hasta}::date
           and (${codigoSucursal}::text is null or s.codigo = ${codigoSucursal}::text)
      ) t
      group by fecha, tipo, con_vendedor, metodo
    `.execute(this.db);
    return r.rows.map((f) => ({
      fecha: f.fecha,
      tipo: f.tipo,
      conVendedor: f.con_vendedor,
      metodo: f.metodo as MovCobranza['metodo'],
      montoCentavos: aCentavos(f.monto),
    }));
  }

  /**
   * Notas con saldo al cierre de `corte`, en UNA consulta: ventas vivas que no
   * son cuenta perdida, con `fecha <= corte`, saldo = total − abonos vivos (de
   * toda fuente) con `fecha_pago <= corte`, solo saldo > 0. La sucursal es la
   * del CLIENTE y el plazo el actual del cliente.
   */
  async notasConSaldoAl(
    corte: string,
    codigoSucursal: string | null,
    clienteId: string | null = null,
  ): Promise<NotaCxcLeida[]> {
    const r = await sql<{
      fecha: string;
      sucursal: string;
      folio: string;
      cliente_id: string;
      cliente: string;
      vendedor: string | null;
      plazo: number | null;
      saldo: string;
    }>`
      select to_char(vn.fecha, 'YYYY-MM-DD') as fecha, s.codigo as sucursal,
             vn.folio, c.id as cliente_id, c.nombre as cliente,
             v.nombre as vendedor, c.plazo_credito_dias as plazo,
             (vn.monto_total - coalesce(a.abonado, 0))::text as saldo
        from venta_nota vn
        join cliente c on c.id = vn.cliente_id
        join sucursal s on s.id = c.sucursal_id
        left join vendedor v on v.id = vn.vendedor_id
        left join lateral (
          select sum(ca.monto) as abonado
            from cobranza_abono ca
           where ca.venta_nota_id = vn.id
             and ca.deleted_at is null
             and ca.fecha_pago <= ${corte}::date
        ) a on true
       where vn.deleted_at is null
         and vn.status <> 'cuenta_perdida'
         and vn.fecha <= ${corte}::date
         and vn.monto_total - coalesce(a.abonado, 0) > 0
         and (${codigoSucursal}::text is null or s.codigo = ${codigoSucursal}::text)
         and (${clienteId}::uuid is null or vn.cliente_id = ${clienteId}::uuid)
       order by vn.fecha, s.codigo, v.nombre nulls last, c.nombre, vn.folio
    `.execute(this.db);
    return r.rows.map((f) => ({
      fecha: f.fecha,
      sucursalCodigo: f.sucursal,
      folio: f.folio,
      clienteId: f.cliente_id,
      cliente: f.cliente,
      vendedor: f.vendedor,
      plazoDias: f.plazo === null ? null : Number(f.plazo),
      saldoCentavos: aCentavos(f.saldo),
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

    const [
      vendedores,
      usuarios,
      presentaciones,
      productos,
      causas,
      vehiculos,
      nombres,
    ] = await Promise.all([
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
      // Desactivados y dados de baja también: tienen historia. El nombre es
      // único por sucursal: con Todas lleva el código.
      sql<{ id: string; nombre: string }>`
          select vh.id,
                 vh.nombre
                 || ${codigoSucursal === null ? sql`' · ' || s.codigo` : sql`''`}
                 || case when vh.activo and vh.deleted_at is null then '' else ' (desactivado)' end
                 as nombre
            from vehiculo vh
            join sucursal s on s.id = vh.sucursal_id
           where ${filtroVendedor} order by vh.nombre`.execute(this.db),
      // Escritos a mano en Procesos; "ana" y "Ana" son uno.
      sql<{ nombre: string }>`
          select max(t.nombre) as nombre
            from (select nombre, sucursal_id from kilometraje_oficina
                   where deleted_at is null and nombre is not null
                  union all
                  select nombre, sucursal_id from mantenimiento_vehiculo
                   where deleted_at is null and nombre is not null) t
            join sucursal s on s.id = t.sucursal_id
           where ${filtroVendedor}
           group by lower(t.nombre) order by lower(t.nombre)`.execute(this.db),
    ]);
    return {
      vendedores: vendedores.rows,
      usuarios: usuarios.rows,
      presentaciones: presentaciones.rows,
      productos: productos.rows,
      causas: causas.rows,
      vehiculos: vehiculos.rows,
      nombres: nombres.rows.map((f) => f.nombre),
    };
  }
}
