import type { RenglonPromocion, ReporteProducto } from "@/lib/reportes-informacion";
import { TablaRenglones } from "./tabla-renglones";

/**
 * Promociones (reporte 9): piezas regaladas en ventas más Procesos "Promoción", un renglón por
 * (nota o proceso, producto). Un cliente que sigue siendo prospecto lleva la marca "Prospecto".
 */
export function TablaPromociones({ datos, todas }: { datos: ReporteProducto<RenglonPromocion>; todas: boolean }) {
  return (
    <TablaRenglones
      titulo="Promociones"
      renglones={datos.renglones}
      todas={todas}
      encabezadoFecha="Fecha Registro"
      total={datos.total}
      vacio="No hubo promociones en esas fechas."
      anchoMinimo="min-w-[50rem]"
      columnas={[
        { encabezado: "Usuario / Vendedor", ancho: "w-36", texto: (r) => r.usuario },
        {
          encabezado: "Cliente / Prospecto",
          celda: (r) => (
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate" title={r.cliente}>
                {r.cliente}
              </span>
              {r.esProspecto && <span className="shrink-0 text-xs text-muted-foreground">Prospecto</span>}
            </span>
          ),
        },
        { encabezado: "Producto", ancho: "w-36", texto: (r) => r.producto },
        { encabezado: "Presentación", ancho: "w-28", texto: (r) => r.presentacion },
        { encabezado: "Cantidad", ancho: "w-24", piezas: (r) => r.cantidad },
      ]}
    />
  );
}
