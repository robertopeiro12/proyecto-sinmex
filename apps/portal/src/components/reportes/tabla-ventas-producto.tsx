import { CajaTabla, FilaTotal, FilaVacia, Tabla, Td, TdMonto, Th } from "@/components/ui/tabla";
import { fechaCorta, type RenglonProducto, type VentasProducto } from "@/lib/reportes-informacion";
import { cn } from "@/lib/utils";

/**
 * Ventas por Producto (reporte 2, imagen 1 del tío): agrupada por día, y al final el bloque Total
 * con la suma del rango por (presentación, producto). Con Todas, columna Sucursal.
 */
export function TablaVentasProducto({ datos, todas }: { datos: VentasProducto; todas: boolean }) {
  const columnas = todas ? 6 : 5;
  const celdas = (r: RenglonProducto, primera: string, negrita = false) => (
    <>
      <Td className={cn(negrita && "font-semibold")}>{primera}</Td>
      {todas && <Td>{r.sucursalCodigo ?? ""}</Td>}
      <Td>{r.volumen}</Td>
      <Td className="truncate" title={r.producto}>
        {r.producto}
      </Td>
      <Td alinear="derecha">{r.piezas.toLocaleString("es-MX")}</Td>
      <TdMonto centavos={r.montoCentavos} />
    </>
  );

  return (
    <CajaTabla>
      <Tabla aria-label="Ventas por Producto" className="table-fixed min-w-[44rem]">
        <colgroup>
          <col className="w-28" />
          {todas && <col className="w-24" />}
          <col className="w-32" />
          <col />
          <col className="w-36" />
          <col className="w-44" />
        </colgroup>
        <thead>
          <tr>
            <Th>Fecha</Th>
            {todas && <Th>Sucursal</Th>}
            <Th>Presentación</Th>
            <Th>Producto</Th>
            <Th alinear="derecha">Piezas Vendidas</Th>
            <Th alinear="derecha">Monto de la Venta</Th>
          </tr>
        </thead>
        <tbody>
          {datos.dias.length === 0 ? (
            <FilaVacia columnas={columnas}>No hubo ventas en esas fechas.</FilaVacia>
          ) : (
            datos.dias.map((r, i) => (
              <tr key={`${r.fecha}-${r.sucursalCodigo}-${r.volumen}-${r.producto}`}>
                {celdas(r, i === 0 || datos.dias[i - 1].fecha !== r.fecha ? fechaCorta(r.fecha) : "")}
              </tr>
            ))
          )}
        </tbody>
        {datos.dias.length > 0 && (
          <tbody className="font-semibold">
            {datos.totalRango.map((r, i) => (
              <tr key={`total-${r.volumen}-${r.producto}`} className={cn(i === 0 && "[&>td]:border-t-2")}>
                {celdas(r, i === 0 ? "Total" : "", true)}
              </tr>
            ))}
            <FilaTotal>
              <Td colSpan={columnas - 2}>Total general</Td>
              <Td alinear="derecha">{datos.total.piezas.toLocaleString("es-MX")}</Td>
              <TdMonto centavos={datos.total.montoCentavos} />
            </FilaTotal>
          </tbody>
        )}
      </Tabla>
    </CajaTabla>
  );
}
