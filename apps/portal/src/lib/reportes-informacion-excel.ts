import type { Celda, ColumnaExcel, DefinicionExcel, FilaExcel } from "./excel/definicion";
import {
  filtrosActivos,
  nombreConBaja,
  porcentaje,
  REPORTES,
  type ClaveReporte,
  type Cobranza,
  type CuentasPerdidas,
  type CuentasPorCobrar,
  type CuentasPorCobrarDetallado,
  type FiltrosReporte,
  type Kilometraje,
  type RenglonCliente,
  type RenglonConsumoDetallado,
  type RenglonConsumoResumido,
  type RenglonKmDetallado,
  type RenglonKmResumido,
  type RenglonMantenimiento,
  type RenglonMerma,
  type RenglonProduccionCompras,
  type RenglonProspecto,
  type RenglonPromocion,
  type RenglonRetiro,
  type ReporteLista,
  type ReporteProducto,
  type VentasCliente,
  type VentasGeneral,
  type VentasProducto,
} from "./reportes-informacion";

/**
 * Excel de los reportes fijos (spec G4): plano, un renglón por registro, columna Sucursal siempre,
 * Total al final cuando el reporte lo tiene. `nombres` traduce códigos de sucursal (`TJ`) y ids de
 * vendedor/usuario/cliente a texto para los renglones y la cabecera; lo que no encuentra sale tal cual.
 */

const f = (encabezado: string): ColumnaExcel => ({ encabezado, tipo: "fecha" });
const t = (encabezado: string, ancho?: number): ColumnaExcel => ({ encabezado, tipo: "texto", ancho });
const n = (encabezado: string): ColumnaExcel => ({ encabezado, tipo: "numero" });
/** Km, con miles y un decimal. */
const nk = (encabezado: string): ColumnaExcel => ({ encabezado, tipo: "numero", formato: "#,##0.0" });
const p = (encabezado: string): ColumnaExcel => ({ encabezado, tipo: "pesos" });
const pct = (encabezado: string): ColumnaExcel => ({ encabezado, tipo: "numero", formato: '0"%"' });

const pesos = (centavos: number): number => centavos / 100;
const total = (celdas: Celda[]): FilaExcel => ({ celdas, tipo: "total" });
/** Renglón Total: "Total" en la primera columna, huecos hasta `desde` y luego los valores. */
function filaTotal(columnas: number, desde: number, valores: Celda[]): FilaExcel {
  const celdas: Celda[] = Array.from({ length: columnas }, () => null);
  celdas[0] = "Total";
  valores.forEach((v, i) => (celdas[desde + i] = v));
  return total(celdas);
}

function rangoTexto(r: ClaveReporte, fi: FiltrosReporte): [string, string] {
  return REPORTES.find((x) => x.clave === r)?.filtros.includes("corte")
    ? ["Al cierre de", fi.corte]
    : ["Rango", `${fi.desde} a ${fi.hasta}`];
}

function filtrosDe(r: ClaveReporte, fi: FiltrosReporte, nombres: Record<string, string>): DefinicionExcel["filtros"] {
  const tiene = (x: string) => (filtrosActivos(r, fi.vista) as string[]).includes(x);
  const salida: DefinicionExcel["filtros"] = [rangoTexto(r, fi)];
  salida.push([
    "Sucursal",
    !fi.sucursal || fi.sucursal === "todas" ? "Todas" : (nombres[fi.sucursal] ?? fi.sucursal),
  ]);
  const quien = (id: string) => nombres[id] ?? id;
  if (tiene("vendedor") && fi.vendedor)
    salida.push(["Vendedor", fi.vendedor === "administracion" ? "Administración" : quien(fi.vendedor)]);
  if (tiene("persona") && fi.persona) salida.push(["Usuario", quien(fi.persona.slice(2))]);
  if (tiene("vehiculo") && fi.vehiculo) salida.push(["Vehículo", quien(fi.vehiculo)]);
  if (tiene("quien") && fi.quien) salida.push(["Usuario", quien(fi.quien.slice(2))]);
  if (tiene("cliente") && fi.clienteId) salida.push(["Cliente", quien(fi.clienteId)]);
  const lista = (clave: "presentaciones" | "productos" | "causas", etiqueta: string) => {
    const v = fi[clave];
    if (tiene(clave) && v)
      // Un tamaño son varias presentaciones con el mismo nombre ("500 ml"): sale una vez.
      salida.push([etiqueta, [...new Set(v.map(quien))].join(", ")]);
  };
  lista("presentaciones", "Presentaciones");
  lista("productos", "Productos");
  lista("causas", "Causas");
  if (tiene("recibida") && fi.recibida) salida.push(["Merma", "Solo recibida"]);
  if (tiene("tipoCliente") && fi.tipoCliente)
    salida.push(["Tipo", fi.tipoCliente === "cliente" ? "Clientes" : "Prospectos"]);
  if (tiene("vencidas") && fi.vencidas) salida.push(["Solo vencidas", "Sí"]);
  if (tiene("vista")) salida.push(["Vista", fi.vista === "detallado" ? "Detallado" : "Resumido"]);
  return salida;
}

export function definicionExcel(
  r: ClaveReporte,
  datos: unknown,
  fi: FiltrosReporte,
  nombres: Record<string, string>,
): DefinicionExcel {
  const etiqueta = REPORTES.find((x) => x.clave === r)?.etiqueta ?? r;
  // Sin código (Todas, o la sucursal la decide el servidor): "Todas".
  const suc = (codigo: string | null) =>
    !codigo || codigo.toLowerCase() === "todas" ? "Todas" : (nombres[codigo] ?? codigo);
  const cuerpo = armar(r, datos, fi, suc);
  const cierre = REPORTES.find((x) => x.clave === r)?.filtros.includes("corte");
  return {
    titulo: etiqueta,
    filtros: filtrosDe(r, fi, nombres),
    columnas: cuerpo.columnas,
    filas: cuerpo.filas,
    nombreArchivo: cierre ? `${etiqueta} al ${fi.corte}` : `${etiqueta} ${fi.desde} a ${fi.hasta}`,
  };
}

function armar(
  r: ClaveReporte,
  datos: unknown,
  fi: FiltrosReporte,
  suc: (codigo: string | null) => string,
): { columnas: ColumnaExcel[]; filas: FilaExcel[] } {
  switch (r) {
    case "ventas-general": {
      const d = datos as VentasGeneral;
      const columnas = [f("Fecha"), t("Sucursal"), t("Presentación"), n("Piezas Vendidas"), p("Monto de la Venta")];
      // El bloque TODAS es la suma de los demás: en la base de datos sobra.
      const filas: FilaExcel[] = d.bloques
        .filter((b) => b.sucursal !== "TODAS")
        .flatMap((b) => b.renglones.map((x) => ({ celdas: [x.fecha, b.sucursal, x.volumen, x.piezas, pesos(x.montoCentavos)] })));
      const piezas = filas.reduce((s, x) => s + (x.celdas[3] as number), 0);
      const monto = filas.reduce((s, x) => s + (x.celdas[4] as number), 0);
      return { columnas, filas: [...filas, filaTotal(5, 3, [piezas, Math.round(monto * 100) / 100])] };
    }
    case "ventas-producto": {
      const d = datos as VentasProducto;
      const columnas = [f("Fecha"), t("Sucursal"), t("Presentación"), t("Producto"), n("Piezas"), p("Monto")];
      const filas = d.dias.map((x) => ({
        celdas: [x.fecha, suc(x.sucursalCodigo ?? fi.sucursal), x.volumen, x.producto, x.piezas, pesos(x.montoCentavos)] as Celda[],
      }));
      return { columnas, filas: [...filas, filaTotal(6, 4, [d.total.piezas, pesos(d.total.montoCentavos)])] };
    }
    case "ventas-cliente": {
      const d = datos as VentasCliente;
      const columnas = [f("Fecha"), t("Sucursal"), t("Vendedor"), t("Cliente"), t("Folio de Venta"), ...d.tamanos.map(n), p("Monto de la Venta")];
      const filas = d.notas.map((x) => ({
        celdas: [x.fecha, suc(x.sucursalCodigo), x.vendedor, x.cliente, x.folio, ...d.tamanos.map((z) => x.piezasPorTamano[z] ?? 0), pesos(x.montoCentavos)] as Celda[],
      }));
      return {
        columnas,
        filas: [...filas, filaTotal(columnas.length, 5, [...d.tamanos.map((z) => d.total.piezasPorTamano[z] ?? 0), pesos(d.total.montoCentavos)])],
      };
    }
    case "cobranza": {
      const d = datos as Cobranza;
      const columnas = [
        f("Fecha"), t("Sucursal"), p("Cobranza Total"), p("Contado"), pct("% Contado"), p("Crédito"), pct("% Crédito"),
        p("Vendedores"), pct("% Vendedores"), p("Admón."), pct("% Admon"), p("Efectivo"), pct("% Efectivo"),
        p("Transferencia"), pct("% Transf"),
      ];
      const valores = (x: Omit<(typeof d.dias)[number], "fecha">): Celda[] => {
        const par = (c: number): Celda[] => [pesos(c), porcentaje(c, x.totalCentavos)];
        return [pesos(x.totalCentavos), ...par(x.contadoCentavos), ...par(x.creditoCentavos), ...par(x.vendedoresCentavos), ...par(x.administracionCentavos), ...par(x.efectivoCentavos), ...par(x.transferenciaCentavos)];
      };
      const filas = d.dias.map((x) => ({ celdas: [x.fecha, d.sucursal, ...valores(x)] as Celda[] }));
      const fin = filaTotal(15, 2, valores(d.total));
      fin.celdas[1] = d.sucursal;
      return { columnas, filas: [...filas, fin] };
    }
    case "cuentas-por-cobrar": {
      const d = datos as CuentasPorCobrar;
      const columnas = [f("Al día"), t("Sucursal"), p("CxC Total"), p("Sin Vencer"), pct("% Sin Vencer"), p("Vencido"), pct("% Vencido")];
      const fila = (x: (typeof d.filas)[number]): Celda[] => [
        pesos(x.totalCentavos), pesos(x.sinVencerCentavos), porcentaje(x.sinVencerCentavos, x.totalCentavos),
        pesos(x.vencidoCentavos), porcentaje(x.vencidoCentavos, x.totalCentavos),
      ];
      const filas = d.filas.map((x) => ({ celdas: [d.fecha, x.sucursal, ...fila(x)] as Celda[] }));
      return { columnas, filas: [...filas, filaTotal(7, 2, fila(d.total))] };
    }
    case "cuentas-por-cobrar-detallado": {
      const d = datos as CuentasPorCobrarDetallado;
      const columnas = [f("Fecha Venta"), t("Sucursal"), t("Folio"), t("Cliente"), t("Vendedor"), n("Días de Crédito"), p("Saldo x Cobrar"), n("Días Vencidos")];
      const filas = d.notas.map((x) => ({
        celdas: [x.fecha, suc(x.sucursalCodigo), x.folio, x.cliente, x.vendedor, x.diasCredito, pesos(x.saldoCentavos), x.diasVencidos] as Celda[],
      }));
      return { columnas, filas: [...filas, filaTotal(8, 6, [pesos(d.totalSaldoCentavos)])] };
    }
    case "cuentas-perdidas": {
      const d = datos as CuentasPerdidas;
      const columnas = [f("Fecha"), t("Sucursal"), t("Folio"), t("Cliente"), t("Vendedor"), p("Monto de la nota"), p("Monto perdido")];
      const filas = d.renglones.map((x) => ({
        celdas: [x.fecha, suc(x.sucursalCodigo), x.folio, x.cliente, x.vendedor, pesos(x.montoCentavos), pesos(x.perdidoCentavos)] as Celda[],
      }));
      const fin = filaTotal(7, 5, [pesos(d.total.montoCentavos), pesos(d.total.perdidoCentavos)]);
      fin.celdas[2] = d.total.notas === 1 ? "1 nota" : `${d.total.notas} notas`;
      return { columnas, filas: [...filas, fin] };
    }
    case "merma": {
      const d = datos as ReporteProducto<RenglonMerma>;
      const columnas = [f("Fecha Registro"), t("Sucursal"), t("Cliente"), t("Usuario"), t("Merma Recibida", 40), t("Producto Bueno Cambiado", 40), n("Cantidad"), t("Causa")];
      const filas = d.renglones.map((x) => ({
        celdas: [x.fecha, suc(x.sucursalCodigo), x.cliente, x.usuario, x.recibida, x.cambiada, x.cantidad, x.causa] as Celda[],
      }));
      return { columnas, filas: [...filas, filaTotal(8, 6, [d.total])] };
    }
    case "retiro-merma": {
      const d = datos as ReporteProducto<RenglonRetiro>;
      const columnas = [f("Fecha Registro"), t("Sucursal"), t("Usuario"), t("Producto Retirado"), n("Cantidad")];
      const filas = d.renglones.map((x) => ({ celdas: [x.fecha, suc(x.sucursalCodigo), x.usuario, x.producto, x.cantidad] as Celda[] }));
      return { columnas, filas: [...filas, filaTotal(5, 4, [d.total])] };
    }
    case "promociones": {
      const d = datos as ReporteProducto<RenglonPromocion>;
      const columnas = [f("Fecha Registro"), t("Sucursal"), t("Usuario"), t("Cliente/Prospecto"), t("Producto"), t("Presentación"), n("Cantidad")];
      const filas = d.renglones.map((x) => ({
        celdas: [x.fecha, suc(x.sucursalCodigo), x.usuario, x.cliente, x.producto, x.presentacion, x.cantidad] as Celda[],
      }));
      return { columnas, filas: [...filas, filaTotal(7, 6, [d.total])] };
    }
    case "consumo": {
      if (fi.vista === "detallado") {
        const d = datos as ReporteProducto<RenglonConsumoDetallado>;
        const columnas = [f("Fecha Registro"), t("Sucursal"), t("Usuario"), t("Producto"), t("Presentación"), n("Cantidad")];
        const filas = d.renglones.map((x) => ({
          celdas: [x.fecha, suc(x.sucursalCodigo), x.usuario, x.producto, x.presentacion, x.cantidad] as Celda[],
        }));
        return { columnas, filas: [...filas, filaTotal(6, 5, [d.total])] };
      }
      const d = datos as ReporteProducto<RenglonConsumoResumido>;
      const columnas = [f("Fecha Registro"), t("Sucursal"), t("Presentación"), n("Cantidad")];
      const filas = d.renglones.map((x) => ({ celdas: [x.fecha, suc(x.sucursalCodigo), x.volumen, x.cantidad] as Celda[] }));
      return { columnas, filas: [...filas, filaTotal(4, 3, [d.total])] };
    }
    case "produccion-compras": {
      const d = datos as ReporteProducto<RenglonProduccionCompras>;
      const columnas = [f("Fecha Registro"), t("Sucursal"), t("Usuario"), t("Producto"), t("Presentación"), n("Cantidad")];
      const filas = d.renglones.map((x) => ({
        celdas: [x.fecha, suc(x.sucursalCodigo), x.usuario, x.producto, x.presentacion, x.cantidad] as Celda[],
      }));
      return { columnas, filas: [...filas, filaTotal(6, 5, [d.total])] };
    }
    case "prospectos": {
      const d = datos as ReporteLista<RenglonProspecto>;
      const columnas = [f("Fecha Registro"), t("Sucursal"), t("Usuario"), t("Nombre del Prospecto"), t("Nombre del Encargado"), t("Teléfono"), t("Comentario General", 40)];
      const filas = d.renglones.map((x) => ({
        celdas: [x.fecha, suc(x.sucursalCodigo), x.usuario, nombreConBaja(x.nombre, x.dadoDeBaja), x.encargado, x.telefono, x.comentario] as Celda[],
      }));
      return { columnas, filas };
    }
    case "clientes": {
      const d = datos as ReporteLista<RenglonCliente>;
      const columnas = [
        f("Fecha Registro"), t("Sucursal"), t("Usuario"), t("Cliente"), t("Nombre del Encargado"), t("Teléfono"),
        t("¿Factura?"), n("Días de Crédito"), t("Domicilio o ubicación", 40), t("Comentario General", 40),
      ];
      const filas = d.renglones.map((x) => ({
        celdas: [x.fecha, suc(x.sucursalCodigo), x.usuario, nombreConBaja(x.cliente, x.dadoDeBaja), x.encargado, x.telefono, x.factura ? "Sí" : "No", x.diasCredito, x.domicilio ?? x.mapa, x.comentario] as Celda[],
      }));
      return { columnas, filas };
    }
    case "kilometraje": {
      const km = (decimas: number) => decimas / 10;
      if (fi.vista === "detallado") {
        const d = datos as Kilometraje<RenglonKmDetallado>;
        const columnas = [f("Fecha Registro"), t("Sucursal"), t("Usuario"), t("Vehículo", 28), nk("Km Inicial"), nk("Kilometraje Final"), nk("Kilómetros recorridos")];
        const filas = d.renglones.map((x) => ({
          celdas: [x.fecha, suc(x.sucursalCodigo), x.usuario, x.vehiculo, km(x.kmInicialDecimas), km(x.kmFinalDecimas), km(x.recorridosDecimas)] as Celda[],
        }));
        return { columnas, filas };
      }
      const d = datos as Kilometraje<RenglonKmResumido>;
      const columnas = [
        f("Fecha Inicial"), f("Fecha Final"), t("Sucursal"), t("Vehículo", 28), nk("Km Inicial"), nk("Km Final"),
        n("Días Transcurridos"), nk("Kilómetros recorridos"), n("Km Prom Diario"),
      ];
      const filas = d.renglones.map((x) => ({
        celdas: [d.desde, d.hasta, suc(x.sucursalCodigo), x.vehiculo, km(x.kmInicialDecimas), km(x.kmFinalDecimas), d.dias, km(x.recorridosDecimas), x.promedioDiario] as Celda[],
      }));
      return { columnas, filas };
    }
    case "mantenimiento-vehiculos": {
      const d = datos as ReporteLista<RenglonMantenimiento>;
      const columnas = [f("Fecha Registro"), t("Sucursal"), t("Usuario"), t("Vehículo", 28), t("Comentario General", 50)];
      const filas = d.renglones.map((x) => ({
        celdas: [x.fecha, suc(x.sucursalCodigo), x.usuario, x.vehiculo, x.comentario] as Celda[],
      }));
      return { columnas, filas };
    }
  }
}
