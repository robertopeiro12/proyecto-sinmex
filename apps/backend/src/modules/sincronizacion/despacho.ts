import { esViolacionUnicidad } from '../../database/errores-postgres';
import type { MantenimientoNormalizado } from '../rutas/datos-mantenimiento-vehiculo';
import { prepararMantenimientoVehiculo } from './despacho-mantenimiento-vehiculo';
import type { GastoNormalizado } from '../compras-egresos/datos-gasto';
import type { MovimientoNormalizado } from '../inventario/datos-movimiento';
import type { ProspectoNormalizado } from '../cartera-clientes/datos-prospecto';
import {
  normalizarDatosVenta,
  type VentaNormalizada,
} from '../ventas-cobranza/datos-venta';
import type { CorteNormalizado } from '../rutas/datos-corte';
import type { JornadaNormalizada } from '../rutas/datos-jornada';
import type { NotaNoCobradaNormalizada } from '../rutas/datos-nota-no-cobrada';
import type { VisitaNormalizada } from '../rutas/datos-visita';
import type { RutaAltaNormalizada } from '../rutas/datos-ruta-alta';
import type { CobranzaNormalizada } from '../ventas-cobranza/datos-cobranza';
import type { RazonRechazoVenta } from '../ventas-cobranza/venta-rechazada';
import type { CodigoRechazo } from './contrato';
import { prepararCobranza } from './despacho-cobranza';
import { prepararCorte } from './despacho-corte';
import { prepararGasto } from './despacho-gasto';
import { prepararJornada } from './despacho-jornada';
import { prepararMovimiento } from './despacho-movimiento';
import { prepararProspecto } from './despacho-prospecto';
import { prepararRutaAlta } from './despacho-ruta-alta';
import { prepararNotaNoCobrada } from './despacho-nota-no-cobrada';
import { prepararVisita } from './despacho-visita';
import type { OperacionNormalizada, Rechazo } from './operaciones';

/**
 * El despachador de `push` (T-16, ADR-0009 §2.1), en la parte que no toca la
 * base: que hay que proyectar por cada `tipo`, como se traduce un rechazo del
 * dominio y que error es una colision de folio. Puro, para poder probarse sin
 * Postgres.
 */

/**
 * Lo que un modulo de dominio tiene que proyectar para una operacion.
 *
 * Un `tipo` sin modulo (`merma` y `ruta`, reservados) no tiene proyeccion:
 * se guarda en el buzon y queda `aplicada`, como desde T-07.
 * Orden acordado entre tickets: `venta`, `prospecto` (T-40), `cobranza` (T-20),
 * `nota-no-cobrada`, `jornada` (T-38), `ruta-alta` (T-37), `visita` (T-39), `gasto` (T-30/T-31),
 * `movimiento` (T-27 pieza 2), `corte` (rediseño pieza 6).
 */
export type Proyeccion =
  // T-17: el folio viaja con la proyeccion. Aqui ya se comprobo que no es null,
  // y asi `ContextoVenta.folio` puede ser `string`.
  | { tipo: 'venta'; venta: VentaNormalizada; folio: string }
  // T-40. El unico tipo que crea una fila de CATALOGO (`cliente` con
  // `tipo = 'prospecto'`) en vez de una de operacion.
  | { tipo: 'prospecto'; prospecto: ProspectoNormalizado }
  | { tipo: 'cobranza'; cobranza: CobranzaNormalizada }
  // T-38. La fila es de `jornada`; vendedor, sucursal y fecha van en el contexto.
  | { tipo: 'jornada'; jornada: JornadaNormalizada }
  // T-37. La fila es de `ruta`; vendedor, sucursal y fecha van en el contexto.
  | { tipo: 'ruta-alta'; alta: RutaAltaNormalizada }
  // T-39. La fila es de `visita` con id = clave; el cliente es el del sobre.
  | { tipo: 'visita'; visita: VisitaNormalizada; clienteId: string }
  // La fila es de `nota_no_cobrada` con id = clave; el cliente es el del sobre.
  | {
      tipo: 'nota-no-cobrada';
      nota: NotaNoCobradaNormalizada;
      clienteId: string;
    }
  // T-30/T-31. La fila es de `gasto` con id = clave; sin cliente.
  | { tipo: 'gasto'; gasto: GastoNormalizado }
  // T-27 pieza 2. La fila es de `movimiento_inventario` con id = clave; el
  // cliente (solo en la merma del cliente) es el del sobre.
  | {
      tipo: 'movimiento';
      movimiento: MovimientoNormalizado;
      clienteId: string | null;
    }
  // Rediseño pieza 6. La fila es de `corte_vendedor` con id = clave; sin cliente.
  | { tipo: 'corte'; corte: CorteNormalizado }
  // Mantenimiento Vehiculos. La fila es de `mantenimiento_vehiculo` con id = clave.
  | { tipo: 'mantenimiento-vehiculo'; mantenimiento: MantenimientoNormalizado };

export type ResultadoPreparacion =
  { ok: true; proyeccion: Proyeccion | null } | ({ ok: false } & Rechazo);

/**
 * Valida la FORMA de `datos` segun el `tipo`, antes de abrir la transaccion.
 *
 * Un rechazo aqui no toca la base. El `switch` enumera todos los tipos a
 * proposito: cuando el contrato sume uno, TypeScript obliga a decidir aqui si
 * tiene proyeccion.
 */
export function prepararProyeccion(
  op: OperacionNormalizada,
): ResultadoPreparacion {
  switch (op.tipo) {
    case 'venta': {
      // El folio es opcional en el sobre (la jornada no lo lleva), pero una
      // venta sin folio no se puede cotejar contra su nota fisica.
      if (op.folio === null) {
        return {
          ok: false,
          codigo: 'datos-invalidos',
          motivo:
            'folio: una venta necesita el folio que la tablet emitio para su nota fisica.',
        };
      }
      const r = normalizarDatosVenta(op.clienteId, op.datos);
      if (!r.ok) {
        return { ok: false, codigo: 'datos-invalidos', motivo: r.motivo };
      }
      return {
        ok: true,
        proyeccion: { tipo: 'venta', venta: r.venta, folio: op.folio },
      };
    }
    case 'prospecto': {
      // El folio, el `cliente_id` y la forma de `datos` los revisa
      // `despacho-prospecto.ts`, para que este `switch` se quede en un `case`
      // corto por tipo: lo van a tocar T-20, T-31, T-38 y T-39 tambien.
      const r = prepararProspecto(op);
      if (!r.ok) return r;
      return {
        ok: true,
        proyeccion: { tipo: 'prospecto', prospecto: r.prospecto },
      };
    }
    case 'cobranza': {
      const r = prepararCobranza(op);
      if (!r.ok) return r;
      return {
        ok: true,
        proyeccion: { tipo: 'cobranza', cobranza: r.cobranza },
      };
    }
    case 'jornada': {
      // T-38. La forma y el orden de los km los revisa `despacho-jornada.ts`;
      // el vehiculo y el dia repetido, `JornadasService` dentro de la transaccion.
      const r = prepararJornada(op);
      if (!r.ok) return r;
      return {
        ok: true,
        proyeccion: { tipo: 'jornada', jornada: r.jornada },
      };
    }
    case 'gasto': {
      // T-30/T-31. La forma la revisa `despacho-gasto.ts`; el campo y el id
      // ocupado, `GastosService` dentro de la transaccion.
      const r = prepararGasto(op);
      if (!r.ok) return r;
      return { ok: true, proyeccion: { tipo: 'gasto', gasto: r.gasto } };
    }
    case 'mantenimiento-vehiculo': {
      // La forma la revisa `despacho-mantenimiento-vehiculo.ts`; el vehiculo y
      // el id ocupado, `MantenimientosVehiculoService` dentro de la transaccion.
      const r = prepararMantenimientoVehiculo(op);
      if (!r.ok) return r;
      return {
        ok: true,
        proyeccion: {
          tipo: 'mantenimiento-vehiculo',
          mantenimiento: r.mantenimiento,
        },
      };
    }
    case 'movimiento': {
      // T-27 pieza 2. La forma y el cliente segun el tipo los revisa
      // `despacho-movimiento.ts`; la presentacion y el id ocupado,
      // `MovimientosService` dentro de la transaccion.
      const r = prepararMovimiento(op);
      if (!r.ok) return r;
      return {
        ok: true,
        proyeccion: {
          tipo: 'movimiento',
          movimiento: r.movimiento,
          clienteId: r.clienteId,
        },
      };
    }
    case 'corte': {
      // Rediseño pieza 6. La forma la revisa `despacho-corte.ts`; el dia
      // repetido, `CortesVendedorService` dentro de la transaccion.
      const r = prepararCorte(op);
      if (!r.ok) return r;
      return { ok: true, proyeccion: { tipo: 'corte', corte: r.corte } };
    }
    case 'merma':
    case 'ruta':
      return { ok: true, proyeccion: null };
    case 'ruta-alta': {
      // T-37. La forma la revisa `despacho-ruta-alta.ts`; el cliente y el dia
      // repetido, `RutasDiariasService` dentro de la transaccion.
      const r = prepararRutaAlta(op);
      if (!r.ok) return r;
      return { ok: true, proyeccion: { tipo: 'ruta-alta', alta: r.alta } };
    }
    case 'nota-no-cobrada': {
      // La forma la revisa `despacho-nota-no-cobrada.ts`; la nota y el id
      // ocupado, `NotasNoCobradasService` dentro de la transaccion.
      const r = prepararNotaNoCobrada(op);
      if (!r.ok) return r;
      return {
        ok: true,
        proyeccion: {
          tipo: 'nota-no-cobrada',
          nota: r.nota,
          clienteId: r.clienteId,
        },
      };
    }
    case 'visita': {
      // T-39. La forma la revisa `despacho-visita.ts`; el motivo y el id
      // ocupado, `VisitasService` dentro de la transaccion.
      const r = prepararVisita(op);
      if (!r.ok) return r;
      return {
        ok: true,
        proyeccion: {
          tipo: 'visita',
          visita: r.visita,
          clienteId: r.clienteId,
        },
      };
    }
  }
}

/**
 * Razon del dominio a codigo del contrato (D12).
 *
 * Un `Record` y no un `switch`: si ventas-cobranza agrega una razon, esto deja
 * de compilar hasta que alguien le asigne su codigo.
 */
export const CODIGO_POR_RAZON: Record<RazonRechazoVenta, CodigoRechazo> = {
  'cliente-fuera-de-alcance': 'cliente-fuera-de-alcance',
  'presentacion-inactiva': 'presentacion-inactiva',
  'precio-no-asignado': 'precio-no-asignado',
};

/**
 * Los unique cuyo `23505` significa "ese folio ya lo tiene otra operacion": el
 * del buzon (T-14) y el de `venta_nota` (T-05). El del buzon salta primero,
 * porque la fila del buzon se escribe antes que la venta; el de `venta_nota`
 * cubre una venta que no nacio del push (el portal, T-17).
 */
const RESTRICCIONES_DE_FOLIO: readonly string[] = [
  'uq_sync_operacion_folio',
  'venta_nota_folio_key',
];

/**
 * ¿Este error es una colision de folio?
 *
 * Solo esas dos restricciones. Cualquier otro `23505` dentro de la transaccion
 * es un bug (la forma de `datos` ya descarto, por ejemplo, la presentacion
 * repetida) y tiene que salir como 500, no disfrazarse de `folio-duplicado`.
 * El `unique (vendedor_id, clave_idempotencia)` nunca llega aqui: lo absorbe el
 * `on conflict do nothing`.
 */
export function esColisionDeFolio(error: unknown): boolean {
  if (!esViolacionUnicidad(error)) return false;
  const restriccion = (error as { constraint?: unknown }).constraint;
  return (
    typeof restriccion === 'string' &&
    RESTRICCIONES_DE_FOLIO.includes(restriccion)
  );
}
