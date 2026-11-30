import type { RenglonMantenimiento, ReporteLista } from "@/lib/reportes-informacion";
import { TablaRenglones } from "./tabla-renglones";

/** Mantenimiento de Vehículos (reporte 16): los comentarios de la app y de Procesos. Informativo, sin total. */
export function TablaMantenimiento({ datos, todas }: { datos: ReporteLista<RenglonMantenimiento>; todas: boolean }) {
  return (
    <TablaRenglones
      titulo="Mantenimiento de Vehículos"
      renglones={datos.renglones}
      todas={todas}
      encabezadoFecha="Fecha Registro"
      vacio="No hubo mantenimientos en esas fechas."
      anchoMinimo="min-w-[44rem]"
      columnas={[
        { encabezado: "Usuario", ancho: "w-40", texto: (r) => r.usuario },
        { encabezado: "Vehículo", ancho: "w-48", texto: (r) => r.vehiculo },
        // El comentario es el reporte: completo, en los renglones que ocupe.
        { encabezado: "Comentario General", celda: (r) => <span className="break-words">{r.comentario}</span> },
      ]}
    />
  );
}
