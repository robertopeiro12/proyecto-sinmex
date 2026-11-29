import type { RenglonRetiro, ReporteProducto } from "@/lib/reportes-informacion";
import { TablaRenglones } from "./tabla-renglones";

/** Retiro de Merma (reporte 8): un renglón por producto de cada retiro autorizado. */
export function TablaRetiroMerma({ datos, todas }: { datos: ReporteProducto<RenglonRetiro>; todas: boolean }) {
  return (
    <TablaRenglones
      titulo="Retiro de Merma"
      renglones={datos.renglones}
      todas={todas}
      encabezadoFecha="Fecha Registro"
      total={datos.total}
      vacio="No hubo retiros de merma autorizados en esas fechas."
      anchoMinimo="min-w-[36rem]"
      columnas={[
        { encabezado: "Usuario", ancho: "w-48", texto: (r) => r.usuario },
        { encabezado: "Producto Retirado", texto: (r) => r.producto },
        { encabezado: "Cantidad", ancho: "w-28", piezas: (r) => r.cantidad },
      ]}
    />
  );
}
