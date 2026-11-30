import { apiFetch, apiFetchSinCuerpo } from "./api";

// Copia de los tipos de apps/backend/src/modules/rutas/procesos-vehiculos.service.ts,
// reglas-procesos-vehiculos.ts y dto/proceso-vehiculo.dto.ts (el portal no puede importar del
// backend). Un cambio de forma en un lado exige el equivalente en el otro, en el mismo commit.
// Operación → Procesos → Kilometraje y Mantenimiento de Vehículos (pieza 2, PR B).

export type TipoVehiculo = "kilometraje" | "mantenimiento";

export const MAX_NOMBRE_QUIEN = 80;
export const MAX_COMENTARIO_MANTENIMIENTO = 300;

export interface TipoVehiculoInfo {
  tipo: TipoVehiculo;
  /** Texto de la pestaña. */
  etiqueta: string;
  /** Título de la lista: "Kilometrajes de hoy". */
  plural: string;
  singular: string;
  guardar: string;
  permiso: string;
}

export const TIPOS_VEHICULO: TipoVehiculoInfo[] = [
  { tipo: "kilometraje", etiqueta: "Kilometraje", plural: "Kilometrajes", singular: "kilometraje", guardar: "Guardar kilometraje", permiso: "proceso.kilometraje" },
  {
    tipo: "mantenimiento",
    etiqueta: "Mantenimiento de Vehículos",
    plural: "Mantenimientos",
    singular: "mantenimiento",
    guardar: "Guardar mantenimiento",
    permiso: "proceso.mantenimiento",
  },
];

interface RegistroVehiculo {
  id: string;
  /** AAAA-MM-DD */
  fecha: string;
  /** HH:MM de Tijuana de la captura. */
  hora: string;
  vehiculo: { id: string; nombre: string };
  /** Uno de los dos: vendedor o nombre escrito a mano. */
  vendedor: { id: string; nombre: string } | null;
  nombre: string | null;
  capturo: string;
}

export interface RegistroKilometraje extends RegistroVehiculo {
  kmInicial: number;
  kmFinal: number;
}

export interface RegistroMantenimiento extends RegistroVehiculo {
  comentario: string;
}

export interface RegistrosDelDia<T> {
  fecha: string;
  hoy: string;
  registros: T[];
  /** Nombres ya escritos a mano en la sucursal. */
  nombres: string[];
}

export interface UltimoKm {
  km: number;
  fecha: string;
  quien: string;
}

export interface RespuestaUltimoKm {
  ultimo: UltimoKm | null;
  /** Km del alta del vehículo: referencia cuando no hay registros. */
  kmAlta: number | null;
}

interface DatosVehiculo {
  fecha: string;
  vehiculoId: string;
  /** Vendedor o nombre, uno y solo uno. */
  vendedorId: string | null;
  nombre: string | null;
}

export interface DatosKilometraje extends DatosVehiculo {
  kmInicial: number;
  kmFinal: number;
}

export interface DatosMantenimiento extends DatosVehiculo {
  comentario: string;
}

const consulta = (fecha: string, sucursal: string) => new URLSearchParams({ fecha, sucursal }).toString();
const cuerpo = (method: "POST" | "PATCH", datos: object) => ({ method, body: JSON.stringify(datos) });

export function listarKilometrajes(fecha: string, sucursal: string): Promise<RegistrosDelDia<RegistroKilometraje>> {
  return apiFetch(`/procesos/kilometraje?${consulta(fecha, sucursal)}`);
}

export function listarMantenimientos(fecha: string, sucursal: string): Promise<RegistrosDelDia<RegistroMantenimiento>> {
  return apiFetch(`/procesos/mantenimiento?${consulta(fecha, sucursal)}`);
}

export function ultimoKm(vehiculo: string, fecha: string, excluir: string | null): Promise<RespuestaUltimoKm> {
  const q = new URLSearchParams({ vehiculo, fecha });
  if (excluir) q.set("excluir", excluir);
  return apiFetch(`/procesos/kilometraje/ultimo?${q.toString()}`);
}

/** Con `id` corrige; sin él, crea en la sucursal. */
export function guardarKilometraje(id: string | null, sucursal: string, datos: DatosKilometraje): Promise<RegistroKilometraje> {
  return id
    ? apiFetch(`/procesos/kilometraje/${encodeURIComponent(id)}`, cuerpo("PATCH", datos))
    : apiFetch("/procesos/kilometraje", cuerpo("POST", { sucursal, ...datos }));
}

export function guardarMantenimiento(id: string | null, sucursal: string, datos: DatosMantenimiento): Promise<RegistroMantenimiento> {
  return id
    ? apiFetch(`/procesos/mantenimiento/${encodeURIComponent(id)}`, cuerpo("PATCH", datos))
    : apiFetch("/procesos/mantenimiento", cuerpo("POST", { sucursal, ...datos }));
}

/** El servidor contesta 204. */
export function eliminarRegistroVehiculo(tipo: TipoVehiculo, id: string): Promise<void> {
  return apiFetchSinCuerpo(`/procesos/${tipo}/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** "101,648" o "101648.5" → número; lo que no sea un km (0 a 9,999,999.9, un decimal) → null. */
export function leerKm(texto: string): number | null {
  const limpio = texto.trim().replace(/,/g, "");
  return /^\d{1,7}(\.\d)?$/.test(limpio) ? Number(limpio) : null;
}

/** 101648.5 → "101,648.5". */
export function kmTexto(km: number): string {
  return km.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

/** Km recorridos sin el residuo de los decimales (0.1 + 0.2). */
export function recorridos(inicial: number, final: number): number {
  return Math.round((final - inicial) * 10) / 10;
}

const clave = (nombre: string) => nombre.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Lo escrito en "Otro nombre…": si ya es un vendedor o un nombre conocido (sin importar mayúsculas
 * ni espacios de más), es ese; si no, el nombre tal como se escribió.
 */
export function quienEscrito(
  escrito: string,
  vendedores: readonly { id: string; nombre: string }[],
  nombres: readonly string[],
): { vendedorId: string | null; nombre: string | null } {
  const v = vendedores.find((x) => clave(x.nombre) === clave(escrito));
  if (v) return { vendedorId: v.id, nombre: null };
  return { vendedorId: null, nombre: nombres.find((n) => clave(n) === clave(escrito)) ?? escrito.replace(/\s+/g, " ").trim() };
}
