import type { RenglonConsumoDetallado, RenglonConsumoResumido, ReporteProducto } from "@/lib/reportes-informacion";
import { TablaRenglones } from "./tabla-renglones";

const VACIO = "No hubo consumo propio en esas fechas.";

/**
 * Consumo Propio (reporte 10): Resumido = por día y presentación; Detallado = renglón por renglón
 * con quién lo consumió. Fuentes: la app, el Registro de Operación y Procesos.
 */
export function TablaConsumo({
  datos,
  vista,
  todas,
}: {
  datos: ReporteProducto<RenglonConsumoResumido> | ReporteProducto<RenglonConsumoDetallado>;
  vista: "resumido" | "detallado";
  todas: boolean;
}) {
  if (vista === "detallado") {
    const d = datos as ReporteProducto<RenglonConsumoDetallado>;
    return (
      <TablaRenglones
        titulo="Consumo Propio"
        renglones={d.renglones}
        todas={todas}
        encabezadoFecha="Fecha Registro"
        total={d.total}
        vacio={VACIO}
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
  const d = datos as ReporteProducto<RenglonConsumoResumido>;
  return (
    <TablaRenglones
      titulo="Consumo Propio"
      renglones={d.renglones}
      todas={todas}
      encabezadoFecha="Fecha Registro"
      total={d.total}
      vacio={VACIO}
      anchoMinimo="min-w-[28rem]"
      columnas={[
        { encabezado: "Presentación", texto: (r) => r.volumen },
        { encabezado: "Cantidad", ancho: "w-28", piezas: (r) => r.cantidad },
      ]}
    />
  );
}
