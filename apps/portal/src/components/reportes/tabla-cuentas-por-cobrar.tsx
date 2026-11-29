import { CajaTabla, FilaTotal, Tabla, Td, TdMonto, Th } from "@/components/ui/tabla";
import { fechaCorta, type CuentasPorCobrar, type ResumenCxc } from "@/lib/reportes-informacion";
import { TdPct } from "./celdas";

function Montos({ r }: { r: ResumenCxc }) {
  return (
    <>
      <TdMonto centavos={r.totalCentavos} />
      <TdMonto centavos={r.sinVencerCentavos} />
      <TdPct parte={r.sinVencerCentavos} total={r.totalCentavos} />
      <TdMonto centavos={r.vencidoCentavos} />
      <TdPct parte={r.vencidoCentavos} total={r.totalCentavos} />
    </>
  );
}

/**
 * Cuentas por Cobrar (reporte 5): lo pendiente al cierre de una fecha, sin vencer y vencido. Con
 * una sucursal, un renglón; con Todas, uno por sucursal (las que tienen saldo) y el Total. También
 * es el resumen de arriba del Detallado.
 */
export function TablaCuentasPorCobrar({ datos, todas }: { datos: CuentasPorCobrar; todas: boolean }) {
  return (
    <CajaTabla>
      <Tabla aria-label="Cuentas por Cobrar" className="table-fixed min-w-[44rem]">
        <colgroup>
          <col className="w-24" />
          {todas && <col />}
          <col className="w-36" />
          <col className="w-36" />
          <col className="w-28" />
          <col className="w-36" />
          <col className="w-28" />
        </colgroup>
        <thead>
          <tr>
            <Th>Al día</Th>
            {todas && <Th>Sucursal</Th>}
            <Th alinear="derecha">CxC Total</Th>
            <Th alinear="derecha">Sin Vencer</Th>
            <Th alinear="derecha">% Sin Vencer</Th>
            <Th alinear="derecha">Vencido</Th>
            <Th alinear="derecha">% Vencido</Th>
          </tr>
        </thead>
        <tbody>
          {todas ? (
            datos.filas.map((f) => (
              <tr key={f.sucursal}>
                <Td>{fechaCorta(datos.fecha)}</Td>
                <Td>{f.sucursal}</Td>
                <Montos r={f} />
              </tr>
            ))
          ) : (
            <tr>
              <Td>{fechaCorta(datos.fecha)}</Td>
              <Montos r={datos.total} />
            </tr>
          )}
        </tbody>
        {todas && (
          <tfoot>
            <FilaTotal>
              <Td>Total</Td>
              <Td />
              <Montos r={datos.total} />
            </FilaTotal>
          </tfoot>
        )}
      </Tabla>
    </CajaTabla>
  );
}
