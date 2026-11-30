import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type {
  Cobranza,
  CuentasPorCobrar,
  CuentasPorCobrarDetallado,
  RenglonCliente,
  RenglonCuentaPerdida,
  CuentasPerdidas,
  RenglonConsumoDetallado,
  RenglonConsumoResumido,
  RenglonMerma,
  RenglonProduccionCompras,
  RenglonPromocion,
  RenglonProspecto,
  RenglonRetiro,
  ReporteLista,
  ReporteProducto,
  VentasCliente,
} from "@/lib/reportes-informacion";
import { TablaClientes } from "./tabla-clientes";
import { TablaCobranza } from "./tabla-cobranza";
import { TablaConsumo } from "./tabla-consumo";
import { TablaCuentasPorCobrar } from "./tabla-cuentas-por-cobrar";
import { TablaCuentasPerdidas } from "./tabla-cuentas-perdidas";
import { TablaCxcDetallado } from "./tabla-cxc-detallado";
import { TablaKilometraje } from "./tabla-kilometraje";
import { TablaMantenimiento } from "./tabla-mantenimiento";
import { TablaMerma } from "./tabla-merma";
import { TablaProduccionCompras } from "./tabla-produccion-compras";
import { TablaPromociones } from "./tabla-promociones";
import { TablaProspectos } from "./tabla-prospectos";
import { TablaRetiroMerma } from "./tabla-retiro-merma";
import { TablaVentasGeneral } from "./tabla-ventas-general";
import { TablaVentasCliente } from "./tabla-ventas-cliente";

const encabezados = (tabla: HTMLElement) => within(tabla).getAllByRole("columnheader").map((th) => th.textContent);
const filaDe = (texto: string) => screen.getByText(texto).closest("tr") as HTMLElement;
const celdas = (fila: HTMLElement) => within(fila).getAllByRole("cell").map((c) => c.textContent);

function producto<T>(renglones: T[], total: number): ReporteProducto<T> {
  return { desde: "2026-11-01", hasta: "2026-11-29", renglones, total, tope: null };
}
function lista<T>(renglones: T[]): ReporteLista<T> {
  return { desde: "2026-11-01", hasta: "2026-11-29", renglones, tope: null };
}

describe("TablaCobranza", () => {
  const dia = {
    totalCentavos: 1200000,
    contadoCentavos: 500000,
    creditoCentavos: 700000,
    vendedoresCentavos: 400000,
    administracionCentavos: 800000,
    efectivoCentavos: 400000,
    transferenciaCentavos: 800000,
  };
  const datos: Cobranza = {
    desde: "2026-11-17",
    hasta: "2026-11-18",
    sucursal: "Tijuana",
    dias: [
      { fecha: "2026-11-17", ...dia },
      {
        fecha: "2026-11-18",
        totalCentavos: 0,
        contadoCentavos: 0,
        creditoCentavos: 0,
        vendedoresCentavos: 0,
        administracionCentavos: 0,
        efectivoCentavos: 0,
        transferenciaCentavos: 0,
      },
    ],
    total: dia,
  };

  it("encabezado de dos niveles: las 6 parejas Monto · %", () => {
    render(<TablaCobranza datos={datos} />);
    const tabla = screen.getByRole("table", { name: "Cobranza" });
    const h = encabezados(tabla);
    expect(h.slice(0, 8)).toEqual([
      "Fecha",
      "Cobranza Total",
      "Contado",
      "Crédito",
      "Vendedores",
      "Administración",
      "Efectivo",
      "Transferencia",
    ]);
    expect(h.slice(8)).toEqual(["Monto", "%", "Monto", "%", "Monto", "%", "Monto", "%", "Monto", "%", "Monto", "%"]);
  });

  it("cada pareja con su % entero; un día en cero deja el % vacío; Total con sus %", () => {
    render(<TablaCobranza datos={datos} />);
    expect(celdas(filaDe("17-nov"))).toEqual([
      "17-nov",
      "$12,000.00",
      "$5,000.00",
      "42%",
      "$7,000.00",
      "58%",
      "$4,000.00",
      "33%",
      "$8,000.00",
      "67%",
      "$4,000.00",
      "33%",
      "$8,000.00",
      "67%",
    ]);
    expect(celdas(filaDe("18-nov"))[3]).toBe("");
    expect(celdas(filaDe("Total"))[3]).toBe("42%");
  });

  it("sin días: mensaje", () => {
    render(<TablaCobranza datos={{ ...datos, dias: [] }} />);
    expect(screen.getByText("No hubo cobranza en esas fechas.")).toBeInTheDocument();
  });
});

describe("TablaCuentasPorCobrar", () => {
  const tj = { sucursal: "Tijuana", totalCentavos: 10000, sinVencerCentavos: 6000, vencidoCentavos: 4000 };
  const mx = { sucursal: "Mexicali", totalCentavos: 5000, sinVencerCentavos: 5000, vencidoCentavos: 0 };

  it("una sucursal: un renglón con Al día, sin columna Sucursal ni Total", () => {
    const datos: CuentasPorCobrar = { fecha: "2026-11-17", filas: [tj], total: { ...tj, sucursal: "Total" } };
    render(<TablaCuentasPorCobrar datos={datos} todas={false} />);
    const tabla = screen.getByRole("table", { name: "Cuentas por Cobrar" });
    expect(encabezados(tabla)).toEqual(["Al día", "CxC Total", "Sin Vencer", "% Sin Vencer", "Vencido", "% Vencido"]);
    expect(celdas(filaDe("17-nov"))).toEqual(["17-nov", "$100.00", "$60.00", "60%", "$40.00", "40%"]);
    expect(within(tabla).queryByText("Total")).toBeNull();
  });

  it("con Todas: un renglón por sucursal y el Total", () => {
    const datos: CuentasPorCobrar = {
      fecha: "2026-11-17",
      filas: [tj, mx],
      total: { sucursal: "Total", totalCentavos: 15000, sinVencerCentavos: 11000, vencidoCentavos: 4000 },
    };
    render(<TablaCuentasPorCobrar datos={datos} todas />);
    const tabla = screen.getByRole("table", { name: "Cuentas por Cobrar" });
    expect(encabezados(tabla)[1]).toBe("Sucursal");
    expect(celdas(filaDe("Tijuana"))).toEqual(["17-nov", "Tijuana", "$100.00", "$60.00", "60%", "$40.00", "40%"]);
    expect(celdas(filaDe("Mexicali"))[2]).toBe("$50.00");
    expect(celdas(filaDe("Total"))).toEqual(["Total", "", "$150.00", "$110.00", "73%", "$40.00", "27%"]);
  });

  it("sin saldo: el renglón en ceros", () => {
    const cero = { sucursal: "Total", totalCentavos: 0, sinVencerCentavos: 0, vencidoCentavos: 0 };
    render(<TablaCuentasPorCobrar datos={{ fecha: "2026-11-17", filas: [], total: cero }} todas={false} />);
    expect(celdas(filaDe("17-nov"))).toEqual(["17-nov", "$0.00", "$0.00", "", "$0.00", ""]);
  });
});

describe("TablaCxcDetallado", () => {
  const resumen = {
    filas: [{ sucursal: "Tijuana", totalCentavos: 85000, sinVencerCentavos: 15000, vencidoCentavos: 70000 }],
    total: { sucursal: "Total", totalCentavos: 85000, sinVencerCentavos: 15000, vencidoCentavos: 70000 },
  };
  const datos: CuentasPorCobrarDetallado = {
    fecha: "2026-11-05",
    resumen,
    notas: [
      {
        fecha: "2026-10-01",
        sucursalCodigo: "TJ",
        folio: "TJ261001DR00",
        cliente: "Tacos Aaron",
        vendedor: "Daniel Rivas",
        diasCredito: 14,
        saldoCentavos: 50000,
        diasVencidos: 21,
      },
      {
        fecha: "2026-11-01",
        sucursalCodigo: "TJ",
        folio: "TJ261101EM04",
        cliente: "Carl Zeiss",
        vendedor: "Administración",
        diasCredito: 7,
        saldoCentavos: 15000,
        diasVencidos: -3,
      },
      {
        fecha: "2026-11-02",
        sucursalCodigo: "TJ",
        folio: "TJ261102EM05",
        cliente: "Skyworks",
        vendedor: "Ernesto",
        diasCredito: null,
        saldoCentavos: 20000,
        diasVencidos: null,
      },
    ],
    totalSaldoCentavos: 85000,
    tope: null,
  };

  it("arriba el resumen y abajo nota por nota con su Total", () => {
    render(<TablaCxcDetallado datos={datos} todas={false} />);
    const tablas = screen.getAllByRole("table");
    expect(tablas[0]).toHaveAccessibleName("Cuentas por Cobrar");
    expect(tablas[1]).toHaveAccessibleName("Cuentas por Cobrar Detallado");
    expect(encabezados(tablas[1])).toEqual([
      "Fecha Venta",
      "Folio",
      "Cliente",
      "Vendedor",
      "Días de Crédito",
      "Saldo x Cobrar",
      "Días Vencidos",
    ]);
    const total = within(tablas[1]).getByText("Total").closest("tr") as HTMLElement;
    expect(within(total).getByText("$850.00")).toBeInTheDocument();
  });

  it("días vencidos positivos en rojo; negativos y sin plazo no", () => {
    render(<TablaCxcDetallado datos={datos} todas={false} />);
    expect(screen.getByText("21")).toHaveClass("text-destructive");
    expect(screen.getByText("-3")).not.toHaveClass("text-destructive");
    expect(celdas(filaDe("TJ261102EM05"))).toEqual(["02-nov", "TJ261102EM05", "Skyworks", "Ernesto", "—", "$200.00", "—"]);
  });

  it("con Todas: columna Sucursal en el detalle", () => {
    render(<TablaCxcDetallado datos={datos} todas />);
    const detalle = screen.getByRole("table", { name: "Cuentas por Cobrar Detallado" });
    expect(encabezados(detalle)[1]).toBe("Sucursal");
    expect(celdas(filaDe("TJ261001DR00"))[1]).toBe("TJ");
  });

  it("sin notas: mensaje", () => {
    render(<TablaCxcDetallado datos={{ ...datos, notas: [], totalSaldoCentavos: 0 }} todas={false} />);
    expect(screen.getByText("No hay notas por cobrar a esa fecha.")).toBeInTheDocument();
  });
});

describe("TablaCuentasPerdidas", () => {
  const r = (x: Partial<RenglonCuentaPerdida>): RenglonCuentaPerdida => ({
    fecha: "2026-03-05",
    sucursalCodigo: "TJ",
    folio: "TJ260305DR01",
    cliente: "Tacos Aaron",
    vendedor: "Daniel Rivas",
    montoCentavos: 30000,
    perdidoCentavos: 25000,
    ...x,
  });
  const datos = (renglones: RenglonCuentaPerdida[]): CuentasPerdidas => ({
    desde: "2026-01-01",
    hasta: "2026-11-29",
    renglones,
    total: {
      notas: renglones.length,
      montoCentavos: renglones.reduce((s, x) => s + x.montoCentavos, 0),
      perdidoCentavos: renglones.reduce((s, x) => s + x.perdidoCentavos, 0),
    },
    tope: null,
  });

  it("columnas, renglón y Total con el conteo de notas en Folio", () => {
    render(<TablaCuentasPerdidas datos={datos([r({}), r({ folio: "TJ260401OF01", vendedor: "Administración", montoCentavos: 10000, perdidoCentavos: 10000 })])} todas={false} />);
    const tabla = screen.getByRole("table", { name: "Cuentas Perdidas" });
    expect(encabezados(tabla)).toEqual(["Fecha", "Folio", "Cliente", "Vendedor", "Monto de la nota", "Monto perdido"]);
    expect(celdas(filaDe("TJ260305DR01"))).toEqual(["05-mar", "TJ260305DR01", "Tacos Aaron", "Daniel Rivas", "$300.00", "$250.00"]);
    const total = within(tabla).getByText("2 notas").closest("tr") as HTMLElement;
    expect(celdas(total)).toEqual(["", "2 notas", "", "", "$400.00", "$350.00"]);
  });

  it("una sola nota dice 1 nota", () => {
    render(<TablaCuentasPerdidas datos={datos([r({})])} todas={false} />);
    expect(screen.getByText("1 nota")).toBeInTheDocument();
  });

  it("con Todas, columna Sucursal; y la nota de la fecha de la venta", () => {
    render(<TablaCuentasPerdidas datos={datos([r({})])} todas />);
    expect(encabezados(screen.getByRole("table", { name: "Cuentas Perdidas" }))[1]).toBe("Sucursal");
    expect(celdas(filaDe("TJ260305DR01"))[1]).toBe("TJ");
    expect(
      screen.getByText("Por fecha de la venta (el sistema no guarda el día en que se marcó como perdida)."),
    ).toBeInTheDocument();
  });

  it("sin notas: mensaje, sin Total", () => {
    render(<TablaCuentasPerdidas datos={datos([])} todas={false} />);
    expect(screen.getByText("No hay cuentas perdidas en esas fechas.")).toBeInTheDocument();
    expect(screen.getByRole("table").querySelector("tfoot")).toBeNull();
  });
});

describe("dado de baja en Prospectos y Clientes", () => {
  it("Prospectos: el nombre lleva la marca solo si se dio de baja", () => {
    const p: RenglonProspecto = { fecha: "2026-11-05", sucursalCodigo: "TJ", usuario: "—", nombre: "Skyworks", dadoDeBaja: true, encargado: null, telefono: "1", comentario: null };
    render(<TablaProspectos datos={lista([p, { ...p, nombre: "Vivo", dadoDeBaja: false }])} todas={false} />);
    expect(screen.getByText("Skyworks (dado de baja)")).toBeInTheDocument();
    expect(screen.getByText("Vivo")).toBeInTheDocument();
  });
  it("Clientes: igual", () => {
    const c: RenglonCliente = { fecha: "2026-11-05", sucursalCodigo: "TJ", usuario: "Ana", cliente: "Tacos", dadoDeBaja: true, encargado: null, telefono: "1", factura: false, diasCredito: null, domicilio: "x", mapa: null, comentario: null };
    render(<TablaClientes datos={lista([c])} todas={false} />);
    expect(screen.getByText("Tacos (dado de baja)")).toBeInTheDocument();
  });
});

describe("TablaMerma", () => {
  const renglon = (x: Partial<RenglonMerma>): RenglonMerma => ({
    id: "m1",
    origen: "app",
    fecha: "2026-11-01",
    sucursalCodigo: "TJ",
    cliente: "Tacos Aaron",
    usuario: "Ricardo",
    recibida: "Horchata 500 ml × 5",
    cambiada: "Horchata 500 ml × 5",
    cantidad: 5,
    causa: "Lote en mal estado",
    ...x,
  });
  const datos = producto(
    [
      renglon({}),
      renglon({ id: "m2", origen: "registro", cliente: "Almacén", usuario: "Angel", cambiada: "N/A", cantidad: 10, causa: "Producto dañado" }),
      renglon({ id: "m3", cliente: "Vehículo", cambiada: "N/A", cantidad: 2, causa: "Sin causa" }),
    ],
    17,
  );

  it("columnas del tío; Almacén y Vehículo como cliente; causa; Total", () => {
    render(<TablaMerma datos={datos} todas={false} />);
    const tabla = screen.getByRole("table", { name: "Merma" });
    expect(encabezados(tabla)).toEqual([
      "Fecha Registro",
      "Cliente",
      "Usuario",
      "Merma Recibida",
      "Producto Bueno Cambiado",
      "Cantidad",
      "Causa",
    ]);
    expect(celdas(filaDe("Almacén"))).toEqual(["01-nov", "Almacén", "Angel", "Horchata 500 ml × 5", "N/A", "10", "Producto dañado"]);
    expect(filaDe("Vehículo")).toBeInTheDocument();
    expect(within(filaDe("Total")).getByText("17")).toBeInTheDocument();
  });

  it("con Todas: columna Sucursal", () => {
    render(<TablaMerma datos={datos} todas />);
    expect(encabezados(screen.getByRole("table", { name: "Merma" }))[1]).toBe("Sucursal");
  });

  it("sin renglones: mensaje", () => {
    render(<TablaMerma datos={producto([], 0)} todas={false} />);
    expect(screen.getByText("No hubo merma en esas fechas.")).toBeInTheDocument();
  });
});

describe("TablaRetiroMerma", () => {
  const r: RenglonRetiro = { fecha: "2026-11-01", sucursalCodigo: "TJ", usuario: "Guillermo", producto: "Horchata 500 ml", cantidad: 120 };
  it("columnas, Total y Sucursal con Todas", () => {
    render(<TablaRetiroMerma datos={producto([r], 120)} todas />);
    const tabla = screen.getByRole("table", { name: "Retiro de Merma" });
    expect(encabezados(tabla)).toEqual(["Fecha Registro", "Sucursal", "Usuario", "Producto Retirado", "Cantidad"]);
    expect(celdas(filaDe("Guillermo"))).toEqual(["01-nov", "TJ", "Guillermo", "Horchata 500 ml", "120"]);
    expect(within(filaDe("Total")).getByText("120")).toBeInTheDocument();
  });
});

describe("TablaPromociones", () => {
  const r = (x: Partial<RenglonPromocion>): RenglonPromocion => ({
    fecha: "2026-11-01",
    sucursalCodigo: "TJ",
    usuario: "Guillermo",
    cliente: "Tacos Aaron",
    esProspecto: false,
    producto: "Horchata",
    presentacion: "500 ml",
    cantidad: 12,
    ...x,
  });
  it("columnas; el prospecto se marca", () => {
    render(<TablaPromociones datos={producto([r({}), r({ cliente: "Skyworks", esProspecto: true, cantidad: 3 })], 15)} todas={false} />);
    const tabla = screen.getByRole("table", { name: "Promociones" });
    expect(encabezados(tabla)).toEqual(["Fecha Registro", "Usuario / Vendedor", "Cliente / Prospecto", "Producto", "Presentación", "Cantidad"]);
    expect(within(filaDe("Skyworks")).getByText("Prospecto")).toBeInTheDocument();
    expect(within(filaDe("Tacos Aaron")).queryByText("Prospecto")).toBeNull();
    expect(within(filaDe("Total")).getByText("15")).toBeInTheDocument();
  });
});

describe("TablaConsumo", () => {
  it("Resumido: solo Fecha · Presentación · Cantidad", () => {
    const r: RenglonConsumoResumido = { fecha: "2026-11-01", sucursalCodigo: "TJ", volumen: "500 ml", cantidad: 4 };
    render(<TablaConsumo datos={producto([r], 4)} vista="resumido" todas={false} />);
    expect(encabezados(screen.getByRole("table", { name: "Consumo Propio" }))).toEqual(["Fecha Registro", "Presentación", "Cantidad"]);
    expect(celdas(filaDe("500 ml"))).toEqual(["01-nov", "500 ml", "4"]);
  });

  it("Detallado: con Usuario y Producto", () => {
    const r: RenglonConsumoDetallado = {
      fecha: "2026-11-01",
      sucursalCodigo: "TJ",
      usuario: "Ricardo",
      producto: "Jamaica",
      presentacion: "500 ml",
      cantidad: 1,
    };
    render(<TablaConsumo datos={producto([r], 1)} vista="detallado" todas />);
    expect(encabezados(screen.getByRole("table", { name: "Consumo Propio" }))).toEqual([
      "Fecha Registro",
      "Sucursal",
      "Usuario",
      "Producto",
      "Presentación",
      "Cantidad",
    ]);
    expect(celdas(filaDe("Ricardo"))).toEqual(["01-nov", "TJ", "Ricardo", "Jamaica", "500 ml", "1"]);
  });
});

describe("TablaProduccionCompras", () => {
  it("columnas y Total", () => {
    const r: RenglonProduccionCompras = {
      fecha: "2026-11-01",
      sucursalCodigo: "TJ",
      usuario: "Angel",
      producto: "Horchata",
      presentacion: "1 L",
      cantidad: 300,
    };
    render(<TablaProduccionCompras datos={producto([r], 300)} todas={false} />);
    expect(encabezados(screen.getByRole("table", { name: "Producción/Compras" }))).toEqual([
      "Fecha Registro",
      "Usuario",
      "Producto",
      "Presentación",
      "Cantidad",
    ]);
    expect(within(filaDe("Total")).getByText("300")).toBeInTheDocument();
  });
});

describe("TablaProspectos", () => {
  const r: RenglonProspecto = {
    fecha: "2026-11-05",
    sucursalCodigo: "TJ",
    usuario: "—",
    nombre: "Skyworks",
    dadoDeBaja: false,
    encargado: null,
    telefono: "6641234567",
    comentario: "Quiere probar",
  };
  it("columnas; el conteo abajo", () => {
    render(<TablaProspectos datos={lista([r])} todas={false} />);
    expect(encabezados(screen.getByRole("table", { name: "Prospectos" }))).toEqual([
      "Fecha Registro",
      "Usuario / Vendedor",
      "Nombre del Prospecto",
      "Nombre del Encargado",
      "Teléfono",
      "Comentario General",
    ]);
    expect(celdas(filaDe("Skyworks"))).toEqual(["05-nov", "—", "Skyworks", "", "6641234567", "Quiere probar"]);
    // Sin pie de conteo: el tío no lo pidió.
    expect(screen.getByRole("table").querySelector("tfoot")).toBeNull();
  });
});

describe("TablaClientes", () => {
  const r = (x: Partial<RenglonCliente>): RenglonCliente => ({
    fecha: "2026-11-05",
    sucursalCodigo: "TJ",
    usuario: "Ana",
    cliente: "Tacos el Tío",
    dadoDeBaja: false,
    encargado: "Pepe",
    telefono: "6641234567",
    factura: true,
    diasCredito: 7,
    domicilio: "Av. Revolución 100",
    mapa: null,
    comentario: null,
    ...x,
  });

  it("¿Factura? Sí/No; domicilio o el enlace de Google Maps; Sucursal con Todas", () => {
    const mapa = "https://www.google.com/maps?q=32.5,-117.0";
    render(
      <TablaClientes
        datos={lista([r({}), r({ cliente: "Skyworks", factura: false, diasCredito: null, domicilio: null, mapa, usuario: null })])}
        todas
      />,
    );
    const tabla = screen.getByRole("table", { name: "Clientes" });
    expect(encabezados(tabla)).toEqual([
      "Fecha Registro",
      "Sucursal",
      "Usuario",
      "Cliente",
      "Nombre del Encargado",
      "Teléfono",
      "¿Factura?",
      "Días de Crédito",
      "Domicilio o ubicación",
      "Comentario General",
    ]);
    expect(celdas(filaDe("Tacos el Tío"))).toEqual([
      "05-nov",
      "TJ",
      "Ana",
      "Tacos el Tío",
      "Pepe",
      "6641234567",
      "Sí",
      "7",
      "Av. Revolución 100",
      "",
    ]);
    const sky = filaDe("Skyworks");
    expect(celdas(sky)[6]).toBe("No");
    expect(celdas(sky)[2]).toBe("—");
    const enlace = within(sky).getByRole("link", { name: "Ver en Google Maps" });
    expect(enlace).toHaveAttribute("href", mapa);
    expect(enlace).toHaveAttribute("target", "_blank");
    expect(tabla.querySelector("tfoot")).toBeNull();
    expect(screen.queryByText("2 clientes")).toBeNull();
  });

  it("sin renglones: mensaje", () => {
    render(<TablaClientes datos={lista([])} todas={false} />);
    expect(screen.getByText("No se dieron de alta clientes en esas fechas.")).toBeInTheDocument();
  });
});

describe("TablaVentasCliente (arreglo de la revisión)", () => {
  const datos: VentasCliente = {
    desde: "2026-11-01",
    hasta: "2026-11-29",
    tamanos: ["500 ml", "1 L"],
    notas: [],
    total: { piezasPorTamano: {}, montoCentavos: 0 },
    tope: null,
  };
  it("con Todas, el ancho mínimo suma la columna Sucursal", () => {
    const { unmount } = render(<TablaVentasCliente datos={datos} todas={false} />);
    expect(screen.getByRole("table")).toHaveStyle({ minWidth: "50rem" });
    unmount();
    render(<TablaVentasCliente datos={datos} todas />);
    expect(screen.getByRole("table")).toHaveStyle({ minWidth: "55rem" });
  });
});

describe("Vehículos", () => {
  const rango = { desde: "2026-11-09", hasta: "2026-11-15", tope: null, dias: 6 };
  it("Kilometraje resumido: fechas, días y un renglón por vehículo; con Todas, Sucursal", () => {
    const datos = {
      ...rango,
      renglones: [{ sucursalCodigo: "TJ", vehiculo: "Nissan", kmInicialDecimas: 1015280, kmFinalDecimas: 1016480, recorridosDecimas: 1200, promedioDiario: 20 }],
    };
    const { rerender } = render(<TablaKilometraje datos={datos} vista="resumido" todas={false} />);
    expect(screen.getByText("Fecha inicial: 09-nov · Fecha final: 15-nov · Días transcurridos: 6")).toBeInTheDocument();
    expect(encabezados(screen.getByRole("table"))).toEqual(["Vehículo", "Km Inicial", "Km Final", "Kilómetros recorridos", "Km Prom Diario"]);
    expect(celdas(filaDe("Nissan"))).toEqual(["Nissan", "101,528", "101,648", "120", "20"]);
    rerender(<TablaKilometraje datos={datos} vista="resumido" todas />);
    expect(celdas(filaDe("Nissan"))[0]).toBe("TJ");
  });
  it("Kilometraje detallado", () => {
    render(
      <TablaKilometraje
        datos={{ ...rango, renglones: [{ fecha: "2026-11-09", sucursalCodigo: "TJ", usuario: "Brayan", vehiculo: "Isuzu", kmInicialDecimas: 1000, kmFinalDecimas: 1505, recorridosDecimas: 505 }] }}
        vista="detallado"
        todas={false}
      />,
    );
    expect(encabezados(screen.getByRole("table"))).toEqual(["Fecha Registro", "Usuario", "Vehículo", "Km Inicial", "Kilometraje Final", "Kilómetros recorridos"]);
    expect(celdas(filaDe("Brayan"))).toEqual(["09-nov", "Brayan", "Isuzu", "100", "150.5", "50.5"]);
  });
  it("Mantenimiento", () => {
    render(
      <TablaMantenimiento
        datos={{ ...rango, renglones: [{ fecha: "2026-11-09", sucursalCodigo: "TJ", usuario: "Ana", vehiculo: "Isuzu", comentario: "Balatas" }] }}
        todas={false}
      />,
    );
    expect(encabezados(screen.getByRole("table"))).toEqual(["Fecha Registro", "Usuario", "Vehículo", "Comentario General"]);
    expect(celdas(filaDe("Balatas"))).toEqual(["09-nov", "Ana", "Isuzu", "Balatas"]);
  });
});

describe("Ventas en General", () => {
  const bloque = (sucursal: string) => ({
    sucursal,
    renglones: [{ fecha: "2026-11-09", volumen: "500 ml", piezas: 5, montoCentavos: 5000 }],
    total: { piezas: 5, montoCentavos: 5000 },
  });
  const datos = (...sucursales: string[]) => ({ desde: "2026-11-01", hasta: "2026-11-29", tope: null, bloques: sucursales.map(bloque) });
  it("con una sucursal, sin franja y con el Total como en las demás", () => {
    render(<TablaVentasGeneral datos={datos("Tijuana")} codigos={{ Tijuana: "TJ" }} />);
    expect(screen.queryByText("Tijuana")).not.toBeInTheDocument();
    expect(celdas(filaDe("Total"))).toEqual(["Total", "5", "$50.00"]);
  });
  it("con Todas, una franja por bloque", () => {
    render(<TablaVentasGeneral datos={datos("TODAS", "Mexicali", "Tijuana")} codigos={{}} />);
    expect(screen.getAllByRole("rowheader").map((x) => x.textContent)).toEqual(["TODAS", "Mexicali", "Tijuana"]);
  });
  it("con Todas y sin ventas lo dice", () => {
    render(
      <TablaVentasGeneral
        datos={{ ...datos(), bloques: [{ sucursal: "TODAS", renglones: [], total: { piezas: 0, montoCentavos: 0 } }] }}
        codigos={{}}
      />,
    );
    expect(screen.getByText("No hubo ventas en esas fechas.")).toBeInTheDocument();
  });
});
