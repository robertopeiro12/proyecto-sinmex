import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CLAVES_ESCONDIDAS, estadoDe, SECCIONES_PERMISOS, seccionesDe } from "./permisos-agrupados";

const AGRUPADAS = SECCIONES_PERMISOS.flatMap((s) => s.permisos.flatMap((p) => p.claves));

/** Las claves que siembran las migraciones (`insert into permiso (clave, …) values ('x.y', …)`). */
function clavesDeMigraciones(): Set<string> {
  const carpeta = join(__dirname, "../../../../supabase/migrations");
  const claves = new Set<string>();
  for (const archivo of readdirSync(carpeta).filter((a) => a.endsWith(".sql"))) {
    const sql = readFileSync(join(carpeta, archivo), "utf8");
    for (const bloque of sql.match(/insert into permiso\s*\([\s\S]*?;/gi) ?? [])
      for (const m of bloque.matchAll(/'([a-z_]+\.[a-z_]+)'/g)) claves.add(m[1]);
  }
  return claves;
}

describe("permisos agrupados", () => {
  it("18 permisos en 5 secciones, sin claves repetidas ni escondidas a la vez", () => {
    expect(SECCIONES_PERMISOS.map((s) => [s.titulo, s.permisos.length])).toEqual([
      ["Operación", 6],
      ["Producción", 4],
      ["Catálogo", 4],
      ["Información", 2],
      ["Administración", 2],
    ]);
    const todas = [...AGRUPADAS, ...CLAVES_ESCONDIDAS];
    expect(new Set(todas).size).toBe(todas.length);
  });

  it("toda clave de las migraciones está agrupada o escondida, y no sobra ninguna", () => {
    const sembradas = clavesDeMigraciones();
    expect(sembradas.size).toBeGreaterThan(50);
    expect([...sembradas].sort()).toEqual([...AGRUPADAS, ...CLAVES_ESCONDIDAS].sort());
  });

  it("estadoDe", () => {
    const p = { id: "x", nombre: "X", explicacion: "", claves: ["a", "b"] };
    expect([new Set<string>(), new Set(["a"]), new Set(["a", "b", "c"])].map((t) => estadoDe(p, t))).toEqual(["no", "parcial", "si"]);
  });

  it("seccionesDe: solo lo que la base tiene; una clave sin agrupar sale en Otros; las escondidas no", () => {
    const s = seccionesDe([
      { clave: "venta.registrar", descripcion: "x" },
      { clave: "tesoreria.ver", descripcion: "x" },
      { clave: "nuevo.permiso", descripcion: "Algo nuevo" },
    ]);
    expect(s.map((x) => [x.titulo, x.permisos.map((p) => [p.nombre, p.claves])])).toEqual([
      ["Operación", [["Registrar ventas y cobros", ["venta.registrar"]]]],
      ["Otros", [["Algo nuevo", ["nuevo.permiso"]]]],
    ]);
  });
});
