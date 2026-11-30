"use client";

import { AreaTexto, Campo, Lista } from "@/components/ui/campo";
import type {
  CondicionesVenta,
  ContadoCredito,
  FacturaVenta,
  MetodoPagoContado,
} from "@/lib/ventas";

/**
 * Contado/crédito, método de pago, factura y comentarios: iguales al registrar y al editar. El # de
 * nota ya no se captura (el tío, 2026-11-30); al editar, el que ya traía la venta se reenvía.
 */
export function CamposCondicionesVenta({
  valores,
  onCambio,
  disabled,
}: {
  valores: CondicionesVenta;
  onCambio: (cambio: Partial<CondicionesVenta>) => void;
  disabled: boolean;
}) {
  return (
    <>
      <div className="flex flex-wrap gap-4">
        <Campo id="contado-credito" etiqueta="Contado o crédito">
          <Lista
            disabled={disabled}
            value={valores.contadoCredito}
            onChange={(e) => onCambio({ contadoCredito: e.target.value as ContadoCredito })}
          >
            <option value="contado">Contado</option>
            <option value="credito">Crédito</option>
          </Lista>
        </Campo>

        {valores.contadoCredito === "contado" && (
          <Campo id="metodo-pago" etiqueta="Método de pago">
            <Lista
              disabled={disabled}
              value={valores.metodoPago}
              onChange={(e) => onCambio({ metodoPago: e.target.value as MetodoPagoContado })}
            >
              <option value="transferencia">Transferencia</option>
              <option value="efectivo">Efectivo</option>
            </Lista>
          </Campo>
        )}

        <Campo id="factura" etiqueta="Factura">
          <Lista
            disabled={disabled}
            value={valores.factura}
            onChange={(e) => onCambio({ factura: e.target.value as FacturaVenta })}
          >
            <option value="N/A">N/A</option>
            <option value="pendiente">Pendiente</option>
          </Lista>
        </Campo>
      </div>

      <Campo id="comentarios" etiqueta="Comentarios">
        <AreaTexto
          maxLength={500}
          disabled={disabled}
          value={valores.comentarios}
          onChange={(e) => onCambio({ comentarios: e.target.value })}
        />
      </Campo>
    </>
  );
}
