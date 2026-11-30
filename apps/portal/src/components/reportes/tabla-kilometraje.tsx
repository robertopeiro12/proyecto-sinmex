import { CajaTabla, Fila, FilaVacia, Tabla, Td, Th } from "@/components/ui/tabla";
import { kmTexto } from "@/lib/procesos-vehiculos";
import { fechaCorta, type Kilometraje, type RenglonKmDetallado, type RenglonKmResumido } from "@/lib/reportes-informacion";
import { TdTexto } from "./celdas";
import { TablaRenglones } from "./tabla-renglones";

const VACIO = "No hubo kilometraje en esas fechas.";
const decimas = (d: number) => kmTexto(d / 10);

function TdKm({ d }: { d: number }) {
  return (
    <Td alinear="derecha" className="whitespace-nowrap">
      {decimas(d)}
    </Td>
  );
}

/**
 * Kilometraje (reporte 15): Resumido = por vehículo, con cuánto empezó y terminó en las fechas;
 * Detallado = registro por registro. Fuentes: la app y Procesos. Sin total, como la tabla del tío.
 */
export function TablaKilometraje({
  datos,
  vista,
  todas,
}: {
  datos: Kilometraje<RenglonKmResumido> | Kilometraje<RenglonKmDetallado>;
  vista: "resumido" | "detallado";
  todas: boolean;
}) {
  if (vista === "detallado") {
    return (
      <TablaRenglones
        titulo="Kilometraje"
        renglones={(datos as Kilometraje<RenglonKmDetallado>).renglones}
        todas={todas}
        encabezadoFecha="Fecha Registro"
        vacio={VACIO}
        anchoMinimo="min-w-[48rem]"
        columnas={[
          { encabezado: "Usuario", ancho: "w-44", texto: (r) => r.usuario },
          { encabezado: "Vehículo", texto: (r) => r.vehiculo },
          { encabezado: "Km Inicial", ancho: "w-28", numero: (r) => decimas(r.kmInicialDecimas) },
          { encabezado: "Kilometraje Final", ancho: "w-36", numero: (r) => decimas(r.kmFinalDecimas) },
          { encabezado: "Kilómetros recorridos", ancho: "w-44", numero: (r) => decimas(r.recorridosDecimas) },
        ]}
      />
    );
  }
  const d = datos as Kilometraje<RenglonKmResumido>;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        {`Fecha inicial: ${fechaCorta(d.desde)} · Fecha final: ${fechaCorta(d.hasta)} · Días transcurridos: ${d.dias}`}
      </p>
      <CajaTabla>
        <Tabla aria-label="Kilometraje" className="table-fixed min-w-[44rem]">
          <colgroup>
            {todas && <col className="w-20" />}
            <col />
            <col className="w-32" />
            <col className="w-32" />
            <col className="w-44" />
            <col className="w-36" />
          </colgroup>
          <thead>
            <tr>
              {todas && <Th>Sucursal</Th>}
              <Th>Vehículo</Th>
              <Th alinear="derecha">Km Inicial</Th>
              <Th alinear="derecha">Km Final</Th>
              <Th alinear="derecha">Kilómetros recorridos</Th>
              <Th alinear="derecha">Km Prom Diario</Th>
            </tr>
          </thead>
          <tbody>
            {d.renglones.length === 0 ? (
              <FilaVacia columnas={todas ? 6 : 5}>{VACIO}</FilaVacia>
            ) : (
              d.renglones.map((r, i) => (
                <Fila key={i}>
                  {todas && <Td>{r.sucursalCodigo}</Td>}
                  <TdTexto texto={r.vehiculo} />
                  <TdKm d={r.kmInicialDecimas} />
                  <TdKm d={r.kmFinalDecimas} />
                  <TdKm d={r.recorridosDecimas} />
                  <Td alinear="derecha">{kmTexto(r.promedioDiario)}</Td>
                </Fila>
              ))
            )}
          </tbody>
        </Tabla>
      </CajaTabla>
    </div>
  );
}
