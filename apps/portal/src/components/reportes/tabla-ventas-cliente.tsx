import { CajaTabla, FilaTotal, FilaVacia, Tabla, Td, TdMonto, Th } from "@/components/ui/tabla";
import { fechaCorta, type VentasCliente } from "@/lib/reportes-informacion";

const piezas = (n: number | undefined) => (n ? n.toLocaleString("es-MX") : "");

/**
 * Ventas por Cliente (reporte 3, imagen 2 del tío): un renglón por nota, con una columna de piezas
 * por cada tamaño vendido en el rango, agrupadas bajo "VENTAS". Una celda sin piezas va vacía.
 * Con muchos tamaños la tabla se recorre de lado dentro de su caja.
 */
export function TablaVentasCliente({ datos, todas }: { datos: VentasCliente; todas: boolean }) {
  const fijas = todas ? 5 : 4;
  const columnas = fijas + datos.tamanos.length + 1;
  return (
    <CajaTabla>
      <Tabla aria-label="Ventas por Cliente" className="table-fixed" style={{ minWidth: `${(todas ? 45 : 40) + datos.tamanos.length * 5}rem` }}>
        <colgroup>
          <col className="w-24" />
          {todas && <col className="w-20" />}
          <col className="w-28" />
          <col />
          <col className="w-36" />
          {datos.tamanos.map((t) => (
            <col key={t} className="w-20" />
          ))}
          <col className="w-36" />
        </colgroup>
        <thead>
          <tr>
            <Th rowSpan={2}>Fecha</Th>
            {todas && <Th rowSpan={2}>Sucursal</Th>}
            <Th rowSpan={2}>Vendedor</Th>
            <Th rowSpan={2}>Cliente</Th>
            <Th rowSpan={2}>Folio de Venta</Th>
            {datos.tamanos.length > 0 && (
              <Th colSpan={datos.tamanos.length} alinear="centro" className="shadow-none">
                VENTAS
              </Th>
            )}
            <Th rowSpan={2} alinear="derecha">
              Monto de la Venta
            </Th>
          </tr>
          <tr>
            {datos.tamanos.map((t) => (
              <Th key={t} alinear="derecha" className="top-[32.5px]">
                {t}
              </Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {datos.notas.length === 0 ? (
            <FilaVacia columnas={columnas}>No hubo ventas en esas fechas.</FilaVacia>
          ) : (
            datos.notas.map((n) => (
              <tr key={n.folio}>
                <Td>{fechaCorta(n.fecha)}</Td>
                {todas && <Td>{n.sucursalCodigo}</Td>}
                <Td className="truncate" title={n.vendedor}>
                  {n.vendedor}
                </Td>
                <Td className="truncate" title={n.cliente}>
                  {n.cliente}
                </Td>
                <Td className="whitespace-nowrap">{n.folio}</Td>
                {datos.tamanos.map((t) => (
                  <Td key={t} alinear="derecha">
                    {piezas(n.piezasPorTamano[t])}
                  </Td>
                ))}
                <TdMonto centavos={n.montoCentavos} />
              </tr>
            ))
          )}
        </tbody>
        {datos.notas.length > 0 && (
          <tfoot>
            <FilaTotal>
              <Td colSpan={fijas}>Total</Td>
              {datos.tamanos.map((t) => (
                <Td key={t} alinear="derecha">
                  {piezas(datos.total.piezasPorTamano[t])}
                </Td>
              ))}
              <TdMonto centavos={datos.total.montoCentavos} />
            </FilaTotal>
          </tfoot>
        )}
      </Tabla>
    </CajaTabla>
  );
}
