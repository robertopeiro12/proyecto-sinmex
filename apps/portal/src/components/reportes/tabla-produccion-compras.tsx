import type { RenglonProduccionCompras, ReporteProducto } from "@/lib/reportes-informacion";
import { TablaRenglones } from "./tabla-renglones";

/** Producción/Compras (reporte 11): un renglón por producto de cada Entrada/Compra del Registro (sin envíos). */
export function TablaProduccionCompras({
  datos,
  todas,
}: {
  datos: ReporteProducto<RenglonProduccionCompras>;
  todas: boolean;
}) {
  return (
    <TablaRenglones
      titulo="Producción/Compras"
      renglones={datos.renglones}
      todas={todas}
      encabezadoFecha="Fecha Registro"
      total={datos.total}
      vacio="No hubo entradas ni compras en esas fechas."
      anchoMinimo="min-w-[44rem]"
      columnas={[
        { encabezado: "Usuario", ancho: "w-44", texto: (r) => r.usuario },
        { encabezado: "Producto", texto: (r) => r.producto },
        { encabezado: "Presentación", ancho: "w-32", texto: (r) => r.presentacion },
        { encabezado: "Cantidad", ancho: "w-28", piezas: (r) => r.cantidad },
      ]}
    />
  );
}
