import { plural } from "@/lib/formato";
import type { RenglonCliente, ReporteLista } from "@/lib/reportes-informacion";
import { TablaRenglones } from "./tabla-renglones";

/**
 * Clientes (reporte 13): los dados de alta como clientes en el rango. Domicilio o, si no tiene y sí
 * coordenada, el enlace a Google Maps. Sin total: abajo el conteo.
 */
export function TablaClientes({ datos, todas }: { datos: ReporteLista<RenglonCliente>; todas: boolean }) {
  return (
    <TablaRenglones
      titulo="Clientes"
      renglones={datos.renglones}
      todas={todas}
      pie={plural(datos.renglones.length, "cliente", "clientes")}
      vacio="No se dieron de alta clientes en esas fechas."
      anchoMinimo="min-w-[64rem]"
      columnas={[
        { encabezado: "Usuario", ancho: "w-24", texto: (r) => r.usuario ?? "—" },
        { encabezado: "Cliente", texto: (r) => r.cliente },
        { encabezado: "Nombre del Encargado", ancho: "w-24", partir: true, texto: (r) => r.encargado },
        { encabezado: "Teléfono", ancho: "w-32", texto: (r) => r.telefono },
        { encabezado: "¿Factura?", ancho: "w-20", celda: (r) => (r.factura ? "Sí" : "No") },
        { encabezado: "Días de Crédito", ancho: "w-16", partir: true, celda: (r) => r.diasCredito ?? "" },
        {
          encabezado: "Domicilio o ubicación",
          ancho: "w-[9.5rem]",
          celda: (r) =>
            r.domicilio ? (
              <span className="block truncate" title={r.domicilio}>
                {r.domicilio}
              </span>
            ) : r.mapa ? (
              <a href={r.mapa} target="_blank" rel="noopener noreferrer" className="text-sucursal underline">
                Ver en Google Maps
              </a>
            ) : (
              ""
            ),
        },
        { encabezado: "Comentario General", ancho: "w-32", partir: true, texto: (r) => r.comentario },
      ]}
    />
  );
}
