import { CajaTabla, FilaGrupo, FilaTotal, FilaVacia, Tabla, Td, TdMonto, Th } from "@/components/ui/tabla";
import { fechaCorta, type VentasGeneral } from "@/lib/reportes-informacion";

/**
 * Ventas en General (reporte 1): un renglón por (día, tamaño) y su Total, como las demás tablas. Con
 * Todas, el bloque TODAS y uno por sucursal (el tío los pidió), cada uno con su franja y su Total. `codigos` da el código de una sucursal por su nombre, para
 * pintar el bloque en su color.
 */
export function TablaVentasGeneral({ datos, codigos }: { datos: VentasGeneral; codigos: Record<string, string> }) {
  return (
    <CajaTabla>
      <Tabla aria-label="Ventas en General" className="table-fixed min-w-[36rem]">
        <colgroup>
          <col className="w-28" />
          <col />
          <col className="w-40" />
          <col className="w-44" />
        </colgroup>
        <thead>
          <tr>
            <Th>Fecha</Th>
            <Th>Presentación</Th>
            <Th alinear="derecha">Piezas Vendidas</Th>
            <Th alinear="derecha">Monto de la Venta</Th>
          </tr>
        </thead>
        {datos.bloques.every((b) => b.renglones.length === 0) ? (
          <tbody>
            <FilaVacia columnas={4}>No hubo ventas en esas fechas.</FilaVacia>
          </tbody>
        ) : (
          datos.bloques.map((b) => (
            <tbody key={b.sucursal}>
              {/* Con una sola sucursal sobra: ya la dice el menú. */}
              {datos.bloques.length > 1 && (
                <FilaGrupo columnas={4} sucursal={b.sucursal === "TODAS" ? "todas" : (codigos[b.sucursal] ?? "todas")}>
                  {b.sucursal}
                </FilaGrupo>
              )}
              {b.renglones.map((r, i) => (
                <tr key={`${r.fecha}-${r.volumen}`}>
                  <Td>{i === 0 || b.renglones[i - 1].fecha !== r.fecha ? fechaCorta(r.fecha) : ""}</Td>
                  <Td>{r.volumen}</Td>
                  <Td alinear="derecha">{r.piezas.toLocaleString("es-MX")}</Td>
                  <TdMonto centavos={r.montoCentavos} />
                </tr>
              ))}
              <FilaTotal>
                <Td colSpan={2}>Total</Td>
                <Td alinear="derecha">{b.total.piezas.toLocaleString("es-MX")}</Td>
                <TdMonto centavos={b.total.montoCentavos} />
              </FilaTotal>
            </tbody>
          ))
        )}
      </Tabla>
    </CajaTabla>
  );
}
