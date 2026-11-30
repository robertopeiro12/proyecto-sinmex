import { describe, expect, it } from "vitest";
import { definicionExcel } from "./reportes-informacion-excel";
import type { FiltrosReporte } from "./reportes-informacion";

const F: FiltrosReporte = {
  desde: "2026-11-01",
  hasta: "2026-11-29",
  corte: "2026-11-29",
  sucursal: null,
  vendedor: null,
  persona: null,
  quien: null,
  vehiculo: null,
  clienteId: null,
  presentaciones: null,
  productos: null,
  causas: null,
  recibida: false,
  tipoCliente: null,
  vencidas: false,
  vista: "resumido",
};
const NOMBRES = { TJ: "Tijuana", MX: "Mexicali" };
const enc = (d: { columnas: { encabezado: string }[] }) => d.columnas.map((c) => c.encabezado);

describe("Ventas en General", () => {
  const datos = {
    desde: F.desde,
    hasta: F.hasta,
    tope: null,
    bloques: [
      { sucursal: "TODAS", renglones: [{ fecha: "2026-11-02", volumen: "1 L", piezas: 15, montoCentavos: 150000 }], total: { piezas: 15, montoCentavos: 150000 } },
      { sucursal: "Tijuana", renglones: [{ fecha: "2026-11-02", volumen: "1 L", piezas: 10, montoCentavos: 100000 }], total: { piezas: 10, montoCentavos: 100000 } },
      { sucursal: "Mexicali", renglones: [{ fecha: "2026-11-02", volumen: "1 L", piezas: 5, montoCentavos: 50000 }], total: { piezas: 5, montoCentavos: 50000 } },
    ],
  };
  it("con Todas baja solo las sucursales, con columna Sucursal y Total", () => {
    const d = definicionExcel("ventas-general", datos, F, NOMBRES);
    expect(enc(d)).toEqual(["Fecha", "Sucursal", "Presentación", "Piezas Vendidas", "Monto de la Venta"]);
    expect(d.filas.map((x) => x.celdas)).toEqual([
      ["2026-11-02", "Tijuana", "1 L", 10, 1000],
      ["2026-11-02", "Mexicali", "1 L", 5, 500],
      ["Total", null, null, 15, 1500],
    ]);
    expect(d.filas[2].tipo).toBe("total");
    expect(d.titulo).toBe("Ventas en General");
    expect(d.nombreArchivo).toBe("Ventas en General 2026-11-01 a 2026-11-29");
    expect(d.columnas[0].tipo).toBe("fecha");
    expect(d.columnas[4].tipo).toBe("pesos");
    expect(d.filtros[0]).toEqual(["Rango", "2026-11-01 a 2026-11-29"]);
  });
});

describe("Ventas por Cliente", () => {
  it("una columna por tamaño", () => {
    const d = definicionExcel(
      "ventas-cliente",
      {
        desde: F.desde,
        hasta: F.hasta,
        tope: null,
        tamanos: ["500 ml", "1 L"],
        notas: [{ fecha: "2026-11-03", sucursalCodigo: "TJ", vendedor: "Administración", cliente: "Tienda", folio: "TJ261103OF01", piezasPorTamano: { "1 L": 4 }, montoCentavos: 4000 }],
        total: { piezasPorTamano: { "1 L": 4 }, montoCentavos: 4000 },
      },
      F,
      NOMBRES,
    );
    expect(enc(d)).toEqual(["Fecha", "Sucursal", "Vendedor", "Cliente", "Folio de Venta", "500 ml", "1 L", "Monto de la Venta"]);
    expect(d.filas[0].celdas).toEqual(["2026-11-03", "Tijuana", "Administración", "Tienda", "TJ261103OF01", 0, 4, 40]);
    expect(d.filas[1].celdas).toEqual(["Total", null, null, null, null, 0, 4, 40]);
  });
});

describe("Cobranza", () => {
  it("orden de columnas y porcentajes", () => {
    const dia = { fecha: "2026-11-05", totalCentavos: 100000, contadoCentavos: 25000, creditoCentavos: 75000, vendedoresCentavos: 60000, administracionCentavos: 40000, efectivoCentavos: 50000, transferenciaCentavos: 50000 };
    const { fecha: _f, ...total } = dia;
    void _f;
    const d = definicionExcel("cobranza", { desde: F.desde, hasta: F.hasta, sucursal: "Todas", dias: [dia], total }, F, NOMBRES);
    expect(enc(d)).toEqual([
      "Fecha", "Sucursal", "Cobranza Total", "Contado", "% Contado", "Crédito", "% Crédito", "Vendedores",
      "% Vendedores", "Admón.", "% Admon", "Efectivo", "% Efectivo", "Transferencia", "% Transf",
    ]);
    expect(d.filas[0].celdas).toEqual(["2026-11-05", "Todas", 1000, 250, 25, 750, 75, 600, 60, 400, 40, 500, 50, 500, 50]);
    expect(d.filas[1].celdas[0]).toBe("Total");
    expect(d.filas[1].celdas[2]).toBe(1000);
  });
});

describe("CxC Detallado", () => {
  it("solo el detalle, con Sucursal", () => {
    const resumen = { filas: [], total: { sucursal: "Total", totalCentavos: 9, sinVencerCentavos: 9, vencidoCentavos: 0 } };
    const d = definicionExcel(
      "cuentas-por-cobrar-detallado",
      {
        fecha: "2026-11-29",
        resumen,
        notas: [{ fecha: "2026-10-01", sucursalCodigo: "MX", folio: "MX1", cliente: "A", vendedor: "Juan", diasCredito: 15, saldoCentavos: 20000, diasVencidos: 44 }],
        totalSaldoCentavos: 20000,
        tope: null,
      },
      { ...F, vencidas: true },
      NOMBRES,
    );
    expect(enc(d)).toEqual(["Fecha Venta", "Sucursal", "Folio", "Cliente", "Vendedor", "Días de Crédito", "Saldo x Cobrar", "Días Vencidos"]);
    expect(d.filas[0].celdas).toEqual(["2026-10-01", "Mexicali", "MX1", "A", "Juan", 15, 200, 44]);
    expect(d.filas[1].celdas.at(6)).toBe(200);
    expect(d.nombreArchivo).toBe("Cuentas por Cobrar Detallado al 2026-11-29");
    expect(d.filtros).toContainEqual(["Solo vencidas", "Sí"]);
  });
});

describe("Cuentas Perdidas", () => {
  const datos = {
    desde: F.desde,
    hasta: F.hasta,
    tope: null,
    renglones: [
      { fecha: "2026-11-02", sucursalCodigo: "TJ", folio: "TJ1", cliente: "A", vendedor: "Juan", montoCentavos: 30000, perdidoCentavos: 25050 },
      { fecha: "2026-11-05", sucursalCodigo: "MX", folio: "MX1", cliente: "B", vendedor: "Administración", montoCentavos: 10000, perdidoCentavos: 10000 },
    ],
    total: { notas: 2, montoCentavos: 40000, perdidoCentavos: 35050 },
  };
  it("plano con Sucursal y Total (notas en Folio)", () => {
    const d = definicionExcel("cuentas-perdidas", datos, F, NOMBRES);
    expect(enc(d)).toEqual(["Fecha", "Sucursal", "Folio", "Cliente", "Vendedor", "Monto de la nota", "Monto perdido"]);
    expect(d.columnas[5].tipo).toBe("pesos");
    expect(d.filas[0].celdas).toEqual(["2026-11-02", "Tijuana", "TJ1", "A", "Juan", 300, 250.5]);
    expect(d.filas[2].celdas).toEqual(["Total", null, "2 notas", null, null, 400, 350.5]);
    expect(d.filas[2].tipo).toBe("total");
    expect(d.nombreArchivo).toBe("Cuentas Perdidas 2026-11-01 a 2026-11-29");
  });
  it("una sola nota dice 1 nota; los filtros de vendedor y cliente salen", () => {
    const d = definicionExcel(
      "cuentas-perdidas",
      { ...datos, renglones: [datos.renglones[0]], total: { notas: 1, montoCentavos: 30000, perdidoCentavos: 25050 } },
      { ...F, vendedor: "administracion", clienteId: "c1" },
      { ...NOMBRES, c1: "Tacos" },
    );
    expect(d.filas.at(-1)?.celdas[2]).toBe("1 nota");
    expect(d.filtros).toContainEqual(["Vendedor", "Administración"]);
    expect(d.filtros).toContainEqual(["Cliente", "Tacos"]);
  });
});

describe("dado de baja", () => {
  it("Prospectos y Clientes agregan la marca al nombre", () => {
    const p = definicionExcel(
      "prospectos",
      { desde: F.desde, hasta: F.hasta, tope: null, renglones: [
        { fecha: "2026-11-02", sucursalCodigo: "TJ", usuario: "—", nombre: "Skyworks", dadoDeBaja: true, encargado: null, telefono: "1", comentario: null },
        { fecha: "2026-11-02", sucursalCodigo: "TJ", usuario: "—", nombre: "Otro", dadoDeBaja: false, encargado: null, telefono: "1", comentario: null },
      ] },
      F,
      NOMBRES,
    );
    expect(p.filas[0].celdas[3]).toBe("Skyworks (dado de baja)");
    expect(p.filas[1].celdas[3]).toBe("Otro");
    const c = definicionExcel(
      "clientes",
      { desde: F.desde, hasta: F.hasta, tope: null, renglones: [
        { fecha: "2026-11-02", sucursalCodigo: "TJ", usuario: null, cliente: "A", dadoDeBaja: true, encargado: null, telefono: "1", factura: true, diasCredito: null, domicilio: null, mapa: null, comentario: null },
      ] },
      F,
      NOMBRES,
    );
    expect(c.filas[0].celdas[3]).toBe("A (dado de baja)");
  });
});

describe("otros", () => {
  it("Consumo resumido y detallado según la vista", () => {
    const r = { desde: F.desde, hasta: F.hasta, total: 3, tope: null };
    const res = definicionExcel("consumo", { ...r, renglones: [{ fecha: "2026-11-02", sucursalCodigo: "TJ", volumen: "1 L", cantidad: 3 }] }, F, NOMBRES);
    expect(enc(res)).toEqual(["Fecha Registro", "Sucursal", "Presentación", "Cantidad"]);
    const det = definicionExcel("consumo", { ...r, renglones: [{ fecha: "2026-11-02", sucursalCodigo: "TJ", usuario: "Ana", producto: "Jamaica", presentacion: "1 L", cantidad: 3 }] }, { ...F, vista: "detallado" }, NOMBRES);
    expect(enc(det)).toEqual(["Fecha Registro", "Sucursal", "Usuario", "Producto", "Presentación", "Cantidad"]);
    expect(det.filas.at(-1)?.celdas.at(-1)).toBe(3);
  });

  it("Clientes: factura Sí/No y domicilio o mapa; sin Total", () => {
    const d = definicionExcel(
      "clientes",
      { desde: F.desde, hasta: F.hasta, tope: null, renglones: [
        { fecha: "2026-11-02", sucursalCodigo: "TJ", usuario: null, cliente: "A", dadoDeBaja: false, encargado: null, telefono: "1", factura: true, diasCredito: null, domicilio: null, mapa: "https://maps/x", comentario: null },
      ] },
      F,
      NOMBRES,
    );
    expect(d.filas).toHaveLength(1);
    expect(d.filas[0].celdas).toEqual(["2026-11-02", "Tijuana", null, "A", null, "1", "Sí", null, "https://maps/x", null]);
  });

  it("filtro de sucursal elegida y nombre", () => {
    const d = definicionExcel("prospectos", { desde: F.desde, hasta: F.hasta, tope: null, renglones: [] }, { ...F, sucursal: "TJ", persona: "v:abc" }, { ...NOMBRES, abc: "Ana" });
    expect(d.filtros).toContainEqual(["Sucursal", "Tijuana"]);
    expect(d.filtros).toContainEqual(["Usuario", "Ana"]);
  });

  it("Merma, Retiro, Promociones y Producción/Compras dicen Fecha Registro (como el tío)", () => {
    const r = { desde: F.desde, hasta: F.hasta, total: 0, tope: null, renglones: [] };
    for (const clave of ["merma", "retiro-merma", "promociones", "produccion-compras"] as const)
      expect(enc(definicionExcel(clave, r, F, NOMBRES))[0]).toBe("Fecha Registro");
  });

  it("sin código de sucursal en el renglón ni sucursal elegida, la celda dice Todas", () => {
    const d = definicionExcel(
      "ventas-producto",
      {
        desde: F.desde,
        hasta: F.hasta,
        tope: null,
        dias: [{ fecha: "2026-11-02", sucursalCodigo: null, volumen: "1 L", producto: "Agua", piezas: 1, montoCentavos: 100 }],
        totalRango: [],
        total: { piezas: 1, montoCentavos: 100 },
      },
      F,
      NOMBRES,
    );
    expect(d.filas[0].celdas[1]).toBe("Todas");
  });

  it("una lista de presentaciones con nombres repetidos (un tamaño) sale una vez", () => {
    const d = definicionExcel(
      "ventas-general",
      { desde: F.desde, hasta: F.hasta, tope: null, bloques: [] },
      { ...F, presentaciones: ["p1", "p2", "p3"] },
      { ...NOMBRES, p1: "500 ml", p2: "500 ml", p3: "1 L" },
    );
    expect(d.filtros).toContainEqual(["Presentaciones", "500 ml, 1 L"]);
  });
});

describe("Vehículos", () => {
  const rango = { desde: "2026-11-09", hasta: "2026-11-15", tope: null, dias: 6 };
  it("Kilometraje resumido: las columnas del tío con Sucursal", () => {
    const d = definicionExcel(
      "kilometraje",
      { ...rango, renglones: [{ sucursalCodigo: "TJ", vehiculo: "Nissan", kmInicialDecimas: 1015280, kmFinalDecimas: 1016485, recorridosDecimas: 1205, promedioDiario: 20 }] },
      { ...F, vehiculo: "veh-1", quien: "n:Brayan" },
      { ...NOMBRES, "veh-1": "Nissan" },
    );
    expect(enc(d)).toEqual([
      "Fecha Inicial", "Fecha Final", "Sucursal", "Vehículo", "Km Inicial", "Km Final", "Días Transcurridos", "Kilómetros recorridos", "Km Prom Diario",
    ]);
    expect(d.filas).toEqual([{ celdas: ["2026-11-09", "2026-11-15", "Tijuana", "Nissan", 101528, 101648.5, 6, 120.5, 20] }]);
    expect(d.filtros).toContainEqual(["Vehículo", "Nissan"]);
    expect(d.filtros.some(([e]) => e === "Usuario")).toBe(false);
  });
  it("Kilometraje detallado y Mantenimiento", () => {
    const det = definicionExcel(
      "kilometraje",
      { ...rango, renglones: [{ fecha: "2026-11-09", sucursalCodigo: "TJ", usuario: "Brayan", vehiculo: "Nissan", kmInicialDecimas: 10, kmFinalDecimas: 25, recorridosDecimas: 15 }] },
      { ...F, vista: "detallado", quien: "n:Brayan" },
      NOMBRES,
    );
    expect(enc(det)).toEqual(["Fecha Registro", "Sucursal", "Usuario", "Vehículo", "Km Inicial", "Kilometraje Final", "Kilómetros recorridos"]);
    expect(det.filas[0].celdas).toEqual(["2026-11-09", "Tijuana", "Brayan", "Nissan", 1, 2.5, 1.5]);
    expect(det.filtros).toContainEqual(["Usuario", "Brayan"]);
    const man = definicionExcel(
      "mantenimiento-vehiculos",
      { ...rango, renglones: [{ fecha: "2026-11-09", sucursalCodigo: "MX", usuario: "Ana", vehiculo: "Isuzu", comentario: "Balatas" }] },
      F,
      NOMBRES,
    );
    expect(enc(man)).toEqual(["Fecha Registro", "Sucursal", "Usuario", "Vehículo", "Comentario General"]);
    expect(man.filas[0].celdas).toEqual(["2026-11-09", "Mexicali", "Ana", "Isuzu", "Balatas"]);
  });
});
