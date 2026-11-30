import type { RepositorioCobranzas } from '@/datos/repositorios/cobranzas';
import type { RepositorioCortes } from '@/datos/repositorios/cortes';
import type { RepositorioJornadas } from '@/datos/repositorios/jornadas';
import type { RepositorioNotasAsignadas } from '@/datos/repositorios/notas-asignadas';
import type { RepositorioMovimientos } from '@/datos/repositorios/movimientos';
import type { RepositorioProspectos } from '@/datos/repositorios/prospectos';
import type { RepositorioRutas } from '@/datos/repositorios/rutas';
import type { RepositorioVentas } from '@/datos/repositorios/ventas';
import type { RepositorioGastos } from '@/datos/repositorios/gastos';
import type { RepositorioMantenimientos } from '@/datos/repositorios/mantenimientos';
import type { RepositorioVisitas } from '@/datos/repositorios/visitas';

/**
 * Las fuentes del push cuyos pendientes cuentan como "registros por subir".
 *
 * Un subconjunto de `CapaDatos` (`@/datos/inicializar`) en vez del objeto
 * completo: asi la prueba en Node arma solo estos repositorios, sin pasar por
 * `inicializarCapaDatos()` (que abre SQLite con el driver de Expo). El tipo no
 * obliga a nadie a nada — cuando el siguiente ticket agregue otra fuente al
 * push, la disciplina de sumarla **aqui**, en el unico lugar que cuenta, sigue
 * siendo manual.
 */
export interface FuentesConPendientes {
  jornadas: RepositorioJornadas;
  ventas: RepositorioVentas;
  prospectos: RepositorioProspectos;
  cobranzas: RepositorioCobranzas;
  /** Los comentarios de "Continuar sin cobrar". */
  notasAsignadas: RepositorioNotasAsignadas;
  /** T-39: las visitas sin venta. */
  visitas: RepositorioVisitas;
  /** T-30/T-31: los gastos de la ruta. */
  gastos: RepositorioGastos;
  /** Mantenimiento Vehiculos: los comentarios sobre la unidad. */
  mantenimientos: RepositorioMantenimientos;
  /** T-27 pieza 2: merma del cliente, merma del trayecto y consumo propio. */
  movimientos: RepositorioMovimientos;
  /** Rediseño pieza 6: el corte enviado al cerrar el dia. */
  cortes: RepositorioCortes;
  /** T-37: las altas de ruta del vendedor. */
  rutas: RepositorioRutas;
}

/**
 * Cuenta lo que falta por subir, sumando las 10 fuentes del push de hoy (T-07,
 * T-16, T-40, T-20, notas asignadas, T-39, T-30/T-31, T-37, T-27 pieza 2,
 * rediseño pieza 6): jornada, venta, prospecto, cobranza, comentario de nota no
 * cobrada, visita, gasto, movimiento, corte y alta de ruta.
 *
 * Si una fuente se queda fuera de esta suma, el menu de la jornada y "cerrar
 * el dia" pueden decir "listo" con datos todavia sin subir (I-1, PR #90) — por
 * eso vive en una sola funcion que usan las dos pantallas, en vez de que cada
 * una repita (y arriesgue olvidar) la lista de fuentes.
 */
export function contarPendientesDeSubir(datos: FuentesConPendientes): number {
  return (
    datos.jornadas.pendientesDeSincronizar().length +
    datos.ventas.pendientesDeSincronizar().length +
    datos.prospectos.pendientesDeSincronizar().length +
    datos.cobranzas.pendientesDeSincronizar().length +
    datos.notasAsignadas.pendientesDeSincronizar().length +
    datos.visitas.pendientesDeSincronizar().length +
    datos.gastos.pendientesDeSincronizar().length +
    datos.mantenimientos.pendientesDeSincronizar().length +
    datos.movimientos.pendientesDeSincronizar().length +
    datos.cortes.pendientesDeSincronizar().length +
    datos.rutas.pendientesDeSincronizar().length
  );
}
