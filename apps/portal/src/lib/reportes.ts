// Viven en lib/formato.ts y lib/fechas.ts (UI Etapa 1); se re-exportan para no romper importaciones.
export { formatearFecha } from "./formato";
export { primerDiaDelMes } from "./fechas";

/** Lo que dice el Excel en "Sucursal": la del usuario si esta atado a una; si no, la pedida o "Todas". */
export function etiquetaSucursal(codigoDelUsuario: string | null, pedida: string | null): string {
  if (codigoDelUsuario) return codigoDelUsuario;
  if (!pedida || pedida.toLowerCase() === "todas") return "Todas";
  return pedida.toUpperCase();
}
