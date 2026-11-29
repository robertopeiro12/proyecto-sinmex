import type { RenglonMerma, ReporteProducto } from "@/lib/reportes-informacion";
import { TablaRenglones } from "./tabla-renglones";

/**
 * Merma (reporte 7): un renglón por registro de merma, de cliente (app y Procesos), de almacén
 * (Cliente "Almacén") y del vehículo (Cliente "Vehículo"). Recibida y cambiada como texto
 * ("Jamaica 500 ml × 3"; sin cambio, "N/A"); Cantidad = piezas recibidas.
 */
export function TablaMerma({ datos, todas }: { datos: ReporteProducto<RenglonMerma>; todas: boolean }) {
  return (
    <TablaRenglones
      titulo="Merma"
      renglones={datos.renglones}
      todas={todas}
      encabezadoFecha="Fecha Registro"
      total={datos.total}
      vacio="No hubo merma en esas fechas."
      anchoMinimo="min-w-[58rem]"
      columnas={[
        { encabezado: "Cliente", ancho: "w-40", texto: (r) => r.cliente },
        { encabezado: "Usuario", ancho: "w-28", texto: (r) => r.usuario },
        { encabezado: "Merma Recibida", texto: (r) => r.recibida },
        { encabezado: "Producto Bueno Cambiado", texto: (r) => r.cambiada },
        { encabezado: "Cantidad", ancho: "w-24", piezas: (r) => r.cantidad },
        { encabezado: "Causa", ancho: "w-40", texto: (r) => r.causa },
      ]}
    />
  );
}
