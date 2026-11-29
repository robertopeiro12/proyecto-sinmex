import { plural } from "@/lib/formato";
import type { RenglonProspecto, ReporteLista } from "@/lib/reportes-informacion";
import { TablaRenglones } from "./tabla-renglones";

/**
 * Prospectos (reporte 12): los capturados en el rango, aunque ya sean clientes. Usuario = el
 * vendedor de la app, o "—" si lo capturó el portal (la base no guarda quién). Sin total: abajo el conteo.
 */
export function TablaProspectos({ datos, todas }: { datos: ReporteLista<RenglonProspecto>; todas: boolean }) {
  return (
    <TablaRenglones
      titulo="Prospectos"
      renglones={datos.renglones}
      todas={todas}
      pie={plural(datos.renglones.length, "prospecto", "prospectos")}
      vacio="No se capturaron prospectos en esas fechas."
      anchoMinimo="min-w-[56rem]"
      columnas={[
        { encabezado: "Usuario / Vendedor", ancho: "w-36", texto: (r) => r.usuario },
        { encabezado: "Nombre del Prospecto", texto: (r) => r.nombre },
        { encabezado: "Nombre del Encargado", ancho: "w-40", texto: (r) => r.encargado },
        { encabezado: "Teléfono", ancho: "w-28", texto: (r) => r.telefono },
        { encabezado: "Comentario General", texto: (r) => r.comentario },
      ]}
    />
  );
}
