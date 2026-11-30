export type NavItem = {
  label: string;
  href: string;
  /** La pantalla todavía es un "Próximamente" (`Placeholder`): el menú la marca "Pronto". */
  pronto?: true;
  /**
   * Fuera del menú, pero la pantalla y su código se quedan (se entra por la dirección).
   * Tesorería y Flujo de Efectivo, por ADR-0015 del vault: el cliente no los quiere por ahora.
   */
  oculto?: true;
};
export type NavSection = { label: string; items: NavItem[] };

// Orden del menú del sistema viejo del cliente (Roberto, 2026-11-09): primero, en su orden, lo
// que ya existe allá (Operación, Catálogos, Producción, Información) y después lo nuevo, en cada
// sección y entre secciones (Finanzas no existe en el viejo). Una pantalla nueva se agrega aquí;
// mientras su page.tsx sea un Placeholder lleva `pronto: true` (nav-config.test.ts lo exige).
export const navSections: NavSection[] = [
  {
    label: "Operación",
    items: [
      // Como el viejo: Dashboard · Reporte de Ventas · Peticiones · Procesos · Notificaciones ·
      // Ruta Diaria · Rutas Semanales.
      { label: "Dashboard", href: "/operacion" },
      { label: "Flujo diario", href: "/operacion/reporte-de-ventas" },
      { label: "Peticiones", href: "/operacion/peticiones" },
      { label: "Procesos", href: "/operacion/procesos" },
      { label: "Notificaciones", href: "/operacion/notificaciones", pronto: true },
      { label: "Ruta Diaria", href: "/operacion/ruta-diaria" },
      { label: "Ruta Semanal", href: "/operacion/ruta-semanal" },
      // Fuera del menú: son dos reportes de Información → Reportes (la página se queda).
      { label: "Cuentas por Cobrar", href: "/operacion/cuentas-por-cobrar", oculto: true },
    ],
  },
  {
    label: "Catálogo",
    items: [
      // Como el viejo: Clientes · Vendedores · Vehículos.
      { label: "Clientes/Prospectos", href: "/catalogo/clientes" },
      { label: "Vendedores", href: "/catalogo/vendedores" },
      { label: "Vehículos", href: "/catalogo/vehiculos" },
      { label: "Sucursales", href: "/catalogo/sucursales" },
      { label: "Motivos de visita", href: "/catalogo/motivos-de-visita" },
      { label: "Motivos de merma", href: "/catalogo/motivos-de-merma" },
      { label: "Campos de egreso", href: "/catalogo/campos-de-egreso" },
      { label: "Productos", href: "/catalogo/productos" },
      { label: "Listas de Precios", href: "/catalogo/precios" },
      { label: "Promociones", href: "/catalogo/promociones" },
      { label: "Usuarios", href: "/catalogo/usuarios" },
      { label: "Perfiles y Permisos", href: "/catalogo/perfiles-y-permisos" },
    ],
  },
  {
    label: "Producción",
    items: [
      // Corte · Registro de Operación (Recargas es una de sus pestañas). (Retorno es parte del Corte; Producción del
      // día es la pestaña Entradas del Registro: sus direcciones viejas redirigen.)
      { label: "Corte", href: "/produccion/corte" },
      { label: "Inventario por vendedor", href: "/produccion/inventario-vendedor" },
      { label: "Registro de Operación", href: "/produccion/registro-operacion" },
      { label: "Inventario de PT con Recargas", href: "/produccion/inventario-pt-recargas" },
      { label: "Inventario de PT con Ventas", href: "/produccion/inventario-pt-ventas" },
      { label: "Información de Producción", href: "/produccion/informacion-produccion" },
    ],
  },
  {
    label: "Información",
    items: [
      // Como el viejo: (SIG, eliminado) · Reportes · Análisis Cliente.
      { label: "Reportes", href: "/informacion/reportes" },
      { label: "Análisis Cliente", href: "/informacion/analisis-cliente", pronto: true },
    ],
  },
  {
    // No existe en el viejo.
    label: "Finanzas",
    items: [
      { label: "Tesorería", href: "/finanzas/tesoreria", oculto: true },
      // Oculta 2026-11-29 (Roberto): el tío verá los gastos en el futuro módulo de administración; los de
      // la ruta siguen en Dashboard y Flujo diario. Es pantalla de Mario: se le avisó en el PR.
      { label: "Gastos", href: "/finanzas/gastos", oculto: true },
      { label: "Flujo de Efectivo", href: "/finanzas/flujo-efectivo", oculto: true },
    ],
  },
];

export interface ItemActual {
  seccion: string;
  item: NavItem;
}

/**
 * La opción del menú de esta dirección: la de `href` más largo que la contenga por
 * segmentos completos. `/informacion/reportes/kilometraje` es "Reportes";
 * `/operacion/ventas` no es "Dashboard" (`/operacion`).
 */
export function buscarItemActual(pathname: string): ItemActual | null {
  let mejor: ItemActual | null = null;
  for (const seccion of navSections) {
    for (const item of seccion.items) {
      const coincide = pathname === item.href || pathname.startsWith(`${item.href}/`);
      if (coincide && (mejor === null || item.href.length > mejor.item.href.length)) {
        mejor = { seccion: seccion.label, item };
      }
    }
  }
  return mejor;
}

/** "Ventas | JAWA Tijuana"; con todas las sucursales, "Ventas | JAWA" (spec §3.2). */
export function tituloDePestana(pathname: string, sucursal: string | null): string {
  const marca = sucursal ? `JAWA ${sucursal}` : "JAWA";
  const actual = buscarItemActual(pathname);
  return actual ? `${actual.item.label} | ${marca}` : marca;
}
