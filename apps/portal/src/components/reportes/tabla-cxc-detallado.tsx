import { CajaTabla, FilaTotal, FilaVacia, Tabla, Td, TdMonto, Th } from "@/components/ui/tabla";
import { fechaCorta, type CuentasPorCobrarDetallado } from "@/lib/reportes-informacion";
import { cn } from "@/lib/utils";
import { TdTexto } from "./celdas";
import { TablaCuentasPorCobrar } from "./tabla-cuentas-por-cobrar";

/**
 * Cuentas por Cobrar Detallado (reporte 6): arriba el mismo resumen del 5 y abajo nota por nota.
 * Días vencidos = fecha elegida − fecha de venta − días de crédito; positivo (ya venció) en rojo.
 * Sin días de crédito, "—".
 */
export function TablaCxcDetallado({ datos, todas }: { datos: CuentasPorCobrarDetallado; todas: boolean }) {
  const columnas = todas ? 8 : 7;
  return (
    <div className="flex flex-col gap-4">
      <TablaCuentasPorCobrar datos={{ fecha: datos.fecha, ...datos.resumen }} todas={todas} />
      <CajaTabla>
        <Tabla aria-label="Cuentas por Cobrar Detallado" className="table-fixed min-w-[52rem]">
          <colgroup>
            <col className="w-24" />
            {todas && <col className="w-20" />}
            <col className="w-36" />
            <col />
            <col className="w-40" />
            <col className="w-32" />
            <col className="w-36" />
            <col className="w-32" />
          </colgroup>
          <thead>
            <tr>
              <Th>Fecha Venta</Th>
              {todas && <Th>Sucursal</Th>}
              <Th>Folio</Th>
              <Th>Cliente</Th>
              <Th>Vendedor</Th>
              <Th alinear="derecha">Días de Crédito</Th>
              <Th alinear="derecha">Saldo x Cobrar</Th>
              <Th alinear="derecha">Días Vencidos</Th>
            </tr>
          </thead>
          <tbody>
            {datos.notas.length === 0 ? (
              <FilaVacia columnas={columnas}>No hay notas por cobrar a esa fecha.</FilaVacia>
            ) : (
              datos.notas.map((n) => (
                <tr key={n.folio}>
                  <Td>{fechaCorta(n.fecha)}</Td>
                  {todas && <Td>{n.sucursalCodigo}</Td>}
                  <Td className="whitespace-nowrap">{n.folio}</Td>
                  <TdTexto texto={n.cliente} />
                  <TdTexto texto={n.vendedor} />
                  <Td alinear="derecha">{n.diasCredito ?? "—"}</Td>
                  <TdMonto centavos={n.saldoCentavos} />
                  <Td alinear="derecha">
                    {n.diasVencidos === null ? (
                      "—"
                    ) : (
                      <span className={cn(n.diasVencidos > 0 && "font-semibold text-destructive")}>{n.diasVencidos}</span>
                    )}
                  </Td>
                </tr>
              ))
            )}
          </tbody>
          {datos.notas.length > 0 && (
            <tfoot>
              <FilaTotal>
                <Td colSpan={columnas - 2}>Total</Td>
                <TdMonto centavos={datos.totalSaldoCentavos} />
                <Td />
              </FilaTotal>
            </tfoot>
          )}
        </Tabla>
      </CajaTabla>
    </div>
  );
}
