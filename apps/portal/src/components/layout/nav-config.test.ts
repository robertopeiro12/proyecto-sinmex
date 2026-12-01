import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buscarItemActual, navSections, tituloDePestana } from "./nav-config";

// Sin `new URL(relativa, import.meta.url)`: en el entorno jsdom, `URL` es la de jsdom y
// resuelve contra http://localhost.
const PAGINAS = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "app", "(portal)");

describe("navSections", () => {
  it("en el orden del sistema viejo, y lo nuevo después", () => {
    expect(navSections.map((s) => s.label)).toEqual(["Operación", "Catálogo", "Producción", "Información", "Finanzas"]);
    const operacion = navSections[0].items.map((i) => i.label);
    expect(operacion.slice(0, 7)).toEqual([
      "Dashboard",
      "Flujo diario",
      "Peticiones",
      "Procesos",
      "Notificaciones",
      "Ruta Diaria",
      "Ruta Semanal",
    ]);
    expect(navSections[1].items.slice(0, 3).map((i) => i.label)).toEqual(["Clientes/Prospectos", "Vendedores", "Vehículos"]);
    expect(navSections[2].items.slice(0, 3).map((i) => i.label)).toEqual(["Corte", "Inventario por vendedor", "Registro de Operación"]);
  });

  it("Corte ya es pantalla y Retorno salió del menú (es parte del Corte)", () => {
    const produccion = navSections[2].items;
    expect(produccion.find((i) => i.label === "Corte")).toEqual({ label: "Corte", href: "/produccion/corte" });
    expect(produccion.some((i) => i.href === "/produccion/retorno")).toBe(false);
  });

  it("Producción: Corte · Inventario por vendedor · Registro de Operación · Inventario de PT con Recargas · Inventario de PT con Ventas · Información de Producción, sin Peticiones, Producción del día ni Almacenes", () => {
    expect(navSections[2].items.map((i) => i.label)).toEqual([
      "Corte",
      "Inventario por vendedor",
      "Registro de Operación",
      "Inventario de PT con Recargas",
      "Inventario de PT con Ventas",
      "Información de Producción",
    ]);
    expect(navSections[2].items).toContainEqual({ label: "Inventario de PT con Recargas", href: "/produccion/inventario-pt-recargas" });
  });

  it("Registrar venta, Ventas, Facturas y Cobranza ya no están en el menú (viven en Procesos)", () => {
    const hrefs = navSections.flatMap((s) => s.items.map((i) => i.href));
    for (const h of ["/operacion/registrar-venta", "/operacion/ventas", "/operacion/facturas", "/operacion/cobranza"])
      expect(hrefs).not.toContain(h);
  });

  it("Cuentas por Cobrar salió del menú (son dos reportes de Información) y su página sigue existiendo", () => {
    const cuentas = navSections[0].items.find((i) => i.href === "/operacion/cuentas-por-cobrar");
    expect(cuentas).toEqual({ label: "Cuentas por Cobrar", href: "/operacion/cuentas-por-cobrar", oculto: true });
    expect(readFileSync(join(PAGINAS, "operacion", "cuentas-por-cobrar", "page.tsx"), "utf8")).not.toContain("Placeholder");
    expect(tituloDePestana("/operacion/cuentas-por-cobrar", "Tijuana")).toBe("Cuentas por Cobrar | JAWA Tijuana");
  });

  it("Información: Reportes · Análisis de Cliente, sin Nómina (el tío no la pide en su Módulo de Información)", () => {
    expect(navSections[3].items.map((i) => i.label)).toEqual(["Reportes", "Análisis de Cliente"]);
  });

  it("Catálogo trae Motivos de merma", () => {
    expect(navSections[1].items).toContainEqual({ label: "Motivos de merma", href: "/catalogo/motivos-de-merma" });
  });

  it("toda pantalla que todavía es Placeholder lleva pronto, y ninguna otra", () => {
    for (const seccion of navSections) {
      for (const item of seccion.items) {
        const pagina = readFileSync(join(PAGINAS, ...item.href.split("/").filter(Boolean), "page.tsx"), "utf8");
        expect({ href: item.href, pronto: item.pronto === true }).toEqual({
          href: item.href,
          pronto: pagina.includes("Placeholder"),
        });
      }
    }
  });
});

describe("buscarItemActual", () => {
  it("la opción exacta", () => {
    expect(buscarItemActual("/operacion/procesos")).toEqual({
      seccion: "Operación",
      item: { label: "Procesos", href: "/operacion/procesos" },
    });
  });

  it("una pantalla dentro de otra es la de href más largo, por segmentos completos", () => {
    expect(buscarItemActual("/informacion/reportes/kilometraje")?.item.label).toBe("Reportes");
    expect(buscarItemActual("/operacion")?.item.label).toBe("Dashboard");
    expect(buscarItemActual("/operacion/procesos/algo")?.item.label).toBe("Procesos");
    expect(buscarItemActual("/operacionx")).toBeNull();
    expect(buscarItemActual("/operacion/reporte-de-ventas")?.item.label).toBe("Flujo diario");
    expect(buscarItemActual("/login")).toBeNull();
  });
});

describe("tituloDePestana", () => {
  it("una pantalla oculta del menú conserva su título", () => {
    expect(tituloDePestana("/finanzas/tesoreria", "Tijuana")).toBe("Tesorería | JAWA Tijuana");
    expect(tituloDePestana("/finanzas/flujo-efectivo", null)).toBe("Flujo de Efectivo | JAWA");
  });

  it("pantalla | JAWA y la sucursal; con todas, sin sucursal", () => {
    expect(tituloDePestana("/operacion/procesos", "Tijuana")).toBe("Procesos | JAWA Tijuana");
    expect(tituloDePestana("/operacion/procesos", null)).toBe("Procesos | JAWA");
    expect(tituloDePestana("/informacion/reportes/kilometraje", "Mexicali")).toBe("Reportes | JAWA Mexicali");
  });

  it("una dirección fuera del menú dice solo JAWA", () => {
    expect(tituloDePestana("/desconocida", "Tijuana")).toBe("JAWA Tijuana");
    expect(tituloDePestana("/desconocida", null)).toBe("JAWA");
  });
});
