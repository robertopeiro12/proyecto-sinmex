import { describe, expect, it } from "vitest";
import type { OpcionesReporte } from "@/lib/reportes-informacion";
import { aFiltros, opcionesTamano, type SeleccionReporte } from "./barra-filtros-reporte";

const OPCIONES: OpcionesReporte = {
  vendedores: [],
  usuarios: [],
  presentaciones: [
    { id: "a", volumen: "1 L", producto: "Horchata" },
    { id: "b", volumen: "1 Lt", producto: "Jamaica" },
    { id: "c", volumen: "500 ml", producto: "Horchata" },
    { id: "d", volumen: "Galón", producto: "Horchata" },
  ],
  productos: [],
  causas: [],
};

const SELECCION: SeleccionReporte = {
  desde: "2026-11-01",
  hasta: "2026-11-29",
  corte: "2026-11-29",
  vendedor: null,
  persona: null,
  cliente: null,
  tamanos: null,
  productos: null,
  causas: null,
  recibida: false,
  tipoCliente: null,
  vencidas: false,
  vista: "resumido",
};

describe("tamaños de la barra de filtros", () => {
  it("'1 L' y '1 Lt' son una sola casilla (por mililitros, como el backend); lo ilegible va por texto", () => {
    expect(opcionesTamano(OPCIONES).map((o) => o.texto)).toEqual(["500 ml", "1 L", "Galón"]);
  });

  it("la casilla de 1 litro manda las presentaciones de '1 L' y de '1 Lt'", () => {
    const litro = opcionesTamano(OPCIONES).find((o) => o.texto === "1 L")!;
    const galon = opcionesTamano(OPCIONES).find((o) => o.texto === "Galón")!;
    const f = aFiltros({ ...SELECCION, tamanos: [litro.valor, galon.valor] }, "TJ", OPCIONES);
    expect(f.presentaciones).toEqual(["a", "b", "d"]);
  });
});
