import type { FuenteOperaciones } from './motor';
import { fuenteCobranzas } from './fuente-cobranzas';
import { fuenteCortes } from './fuente-cortes';
import { fuenteGastos } from './fuente-gastos';
import { fuenteJornadas } from './fuente-jornadas';
import { fuenteMantenimientos } from './fuente-mantenimientos';
import { fuenteNotasNoCobradas } from './fuente-notas-no-cobradas';
import { fuenteMovimientos } from './fuente-movimientos';
import { fuenteProspectos } from './fuente-prospectos';
import { fuenteRutas } from './fuente-rutas';
import { fuenteVentas } from './fuente-ventas';
import { fuenteVisitas } from './fuente-visitas';
import type { FuentesConPendientes } from './pendientes';

/**
 * Las fuentes del push, **en el orden en que suben**. Cada fuente manda sus
 * lotes en requests separados, asi que el orden de esta lista es el orden en
 * que el servidor ve las cosas.
 *
 * - Jornadas primero (T-16): las ventas del dia suben despues de la jornada.
 * - **Prospectos antes que ventas (T-75, D3)**: el servidor comprueba el
 *   alcance de los clientes UNA vez por lote, antes de aplicar nada. La venta
 *   de bienvenida a un prospecto capturado sin red apunta a un cliente que
 *   solo existe cuando su alta ya entro; si fuera en el mismo lote o antes,
 *   caeria `cliente-fuera-de-alcance` y entraria hasta la siguiente
 *   sincronizacion.
 * - Cobranzas despues de ventas (T-20): nunca antes que una venta del dia.
 * - Comentarios de nota no cobrada despues de cobranzas: la nota ya existe en el servidor
 *   (la venta de origen sube antes) y el cobro del dia ya entro.
 * - Visitas despues de notas no cobradas (T-39): la visita a un prospecto capturado sin red necesita
 *   su alta ya aplicada (el alcance se comprueba una vez por lote, como la venta de bienvenida de T-75).
 * - Gastos despues de visitas (T-30/T-31, D5): no dependen de ningun cliente;
 *   van antes de las altas de ruta para que el orden del spec quede fijo.
 * - Movimientos despues de gastos (T-27 pieza 2): no dependen de nada que suba
 *   despues; la merma a un prospecto capturado sin red necesita su alta ya
 *   aplicada (van despues de prospectos, como la visita). Antes de las altas de
 *   ruta para que el orden del spec quede fijo.
 * - El corte despues de movimientos (rediseño pieza 6): sube al cerrar el dia,
 *   cuando todo lo del dia ya esta arriba; no depende de nada que suba despues.
 * - Altas de ruta (T-37) no dependen de nadie: al final.
 *
 * Vive aqui y no en `proveedor-sesion.tsx` para que el orden tenga prueba.
 */
export function fuentesDelPush(datos: FuentesConPendientes): FuenteOperaciones[] {
  return [
    fuenteJornadas(datos.jornadas),
    fuenteProspectos(datos.prospectos),
    fuenteVentas(datos.ventas),
    fuenteCobranzas(datos.cobranzas),
    fuenteNotasNoCobradas(datos.notasAsignadas),
    fuenteVisitas(datos.visitas),
    fuenteGastos(datos.gastos),
    // Mantenimiento Vehiculos: sin cliente ni inventario; junto al gasto.
    fuenteMantenimientos(datos.mantenimientos),
    fuenteMovimientos(datos.movimientos),
    fuenteCortes(datos.cortes),
    fuenteRutas(datos.rutas),
  ];
}
