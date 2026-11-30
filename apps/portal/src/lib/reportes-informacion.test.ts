import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "./api";
import {
  consultaDe,
  fechaCorta,
  GRUPOS,
  leerOpciones,
  leerReporte,
  porcentaje,
  REPORTES,
  type FiltrosReporte,
} from "./reportes-informacion";

vi.mock("./api", async (importOriginal) => {
  const real = await importOriginal<typeof import("./api")>();
  return { ...real, apiFetch: vi.fn() };
});
const apiFetch = vi.mocked(api.apiFetch);

const BASE: FiltrosReporte = {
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
const q = (r: Parameters<typeof consultaDe>[0], f: Partial<FiltrosReporte> = {}, excel = false) =>
  new URLSearchParams(consultaDe(r, { ...BASE, ...f }, excel));

beforeEach(() => apiFetch.mockReset());

describe("catálogo", () => {
  it("tiene los 16 reportes y los 5 grupos", () => {
    expect(REPORTES).toHaveLength(16);
    expect(GRUPOS.map((g) => g.etiqueta)).toEqual(["Ventas", "Cobranza", "Producto", "Clientes", "Vehículos"]);
    const cobranza = REPORTES.filter((r) => r.grupo === "cobranza").map((r) => r.clave);
    expect(cobranza).toEqual(["cobranza", "cuentas-por-cobrar", "cuentas-por-cobrar-detallado", "cuentas-perdidas"]);
    expect(REPORTES.find((r) => r.clave === "cuentas-perdidas")?.etiqueta).toBe("Cuentas Perdidas");
    expect(REPORTES.find((r) => r.clave === "consumo")?.etiqueta).toBe("Consumo Propio");
    expect(REPORTES.find((r) => r.clave === "produccion-compras")?.etiqueta).toBe("Producción/Compras");
  });
});

describe("consultaDe", () => {
  it("Kilometraje: vehículo siempre; usuario solo en el Detallado; la persona de otros reportes no viaja", () => {
    const f = { vehiculo: "veh", quien: "n:Brayan", persona: "u:1" };
    const resumido = q("kilometraje", f);
    expect(resumido.get("vehiculo")).toBe("veh");
    expect(resumido.get("vista")).toBe("resumido");
    expect(resumido.has("persona")).toBe(false);
    expect(q("kilometraje", { ...f, vista: "detallado" }).get("persona")).toBe("n:Brayan");
    expect(q("mantenimiento-vehiculos", f).get("persona")).toBe("n:Brayan");
    const merma = q("merma", f);
    expect(merma.get("persona")).toBe("u:1");
    expect(merma.has("vehiculo")).toBe(false);
  });

  it("Cuentas Perdidas manda rango, vendedor y cliente", () => {
    const p = q("cuentas-perdidas", { sucursal: "TJ", vendedor: "administracion", clienteId: "c1", vencidas: true });
    expect(p.get("desde")).toBe("2026-11-01");
    expect(p.get("hasta")).toBe("2026-11-29");
    expect(p.get("sucursal")).toBe("TJ");
    expect(p.get("vendedor")).toBe("administracion");
    expect(p.get("cliente")).toBe("c1");
    expect(p.has("fecha")).toBe(false);
    expect(p.has("vencidas")).toBe(false);
  });

  it("Cuentas por Cobrar manda fecha y no desde/hasta", () => {
    const p = q("cuentas-por-cobrar", { sucursal: "TJ", vencidas: true, clienteId: "c1" });
    expect(p.get("fecha")).toBe("2026-11-29");
    expect(p.has("desde")).toBe(false);
    expect(p.has("hasta")).toBe(false);
    expect(p.get("sucursal")).toBe("TJ");
    expect(p.has("vencidas")).toBe(false);
    expect(p.has("cliente")).toBe(false);
  });

  it("el detallado sí manda cliente y vencidas", () => {
    const p = q("cuentas-por-cobrar-detallado", { vencidas: true, clienteId: "c1" });
    expect(p.get("vencidas")).toBe("1");
    expect(p.get("cliente")).toBe("c1");
  });

  it("las listas con todas las casillas (null) no viajan; las elegidas van con comas", () => {
    expect(q("ventas-producto").has("presentaciones")).toBe(false);
    expect(q("ventas-producto").has("productos")).toBe(false);
    const p = q("ventas-producto", { presentaciones: ["a", "b"], productos: ["c"] });
    expect(p.get("presentaciones")).toBe("a,b");
    expect(p.get("productos")).toBe("c");
  });

  it("solo manda los filtros del reporte", () => {
    const p = q("ventas-general", { vendedor: "x", clienteId: "c", productos: ["p"], presentaciones: ["a"] });
    expect(p.get("presentaciones")).toBe("a");
    expect(p.has("vendedor")).toBe(false);
    expect(p.has("cliente")).toBe(false);
    expect(p.has("productos")).toBe(false);
  });

  it("vendedor administracion viaja tal cual", () => {
    expect(q("ventas-cliente", { vendedor: "administracion" }).get("vendedor")).toBe("administracion");
  });

  it("merma: persona, recibida y causas; excel", () => {
    const p = q("merma", { persona: "v:1", recibida: true, causas: ["k"], clienteId: "c" }, true);
    expect(p.get("persona")).toBe("v:1");
    expect(p.get("recibida")).toBe("1");
    expect(p.get("causas")).toBe("k");
    expect(p.get("cliente")).toBe("c");
    expect(p.get("excel")).toBe("1");
    expect(q("merma").has("recibida")).toBe(false);
    expect(q("merma").has("excel")).toBe(false);
  });

  it("promociones manda tipoCliente solo si se eligió", () => {
    expect(q("promociones").has("tipoCliente")).toBe(false);
    expect(q("promociones", { tipoCliente: "prospecto" }).get("tipoCliente")).toBe("prospecto");
  });

  it("consumo: vista siempre; productos y persona solo en detallado", () => {
    const r = q("consumo", { productos: ["p"], persona: "u:1" });
    expect(r.get("vista")).toBe("resumido");
    expect(r.has("productos")).toBe(false);
    expect(r.has("persona")).toBe(false);
    const d = q("consumo", { vista: "detallado", productos: ["p"], persona: "u:1" });
    expect(d.get("productos")).toBe("p");
    expect(d.get("persona")).toBe("u:1");
  });
});

describe("leerReporte / leerOpciones", () => {
  it("llama al endpoint del reporte", async () => {
    apiFetch.mockResolvedValue({ ok: 1 });
    await leerReporte("cobranza", BASE);
    expect(apiFetch).toHaveBeenCalledWith(
      "/reportes/informacion/cobranza?desde=2026-11-01&hasta=2026-11-29",
    );
  });
  it("opciones con y sin sucursal", async () => {
    apiFetch.mockResolvedValue({});
    await leerOpciones("TJ");
    expect(apiFetch).toHaveBeenLastCalledWith("/reportes/informacion/opciones?sucursal=TJ");
    await leerOpciones(null);
    expect(apiFetch).toHaveBeenLastCalledWith("/reportes/informacion/opciones");
  });
});

describe("fechaCorta / porcentaje", () => {
  it("09-nov", () => expect(fechaCorta("2026-11-09")).toBe("09-nov"));
  it("porcentaje entero y null sin total", () => {
    expect(porcentaje(1, 3)).toBe(33);
    expect(porcentaje(0, 0)).toBeNull();
  });
});
