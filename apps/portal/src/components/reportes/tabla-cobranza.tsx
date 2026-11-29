import { CajaTabla, FilaTotal, FilaVacia, Tabla, Td, TdMonto, Th } from "@/components/ui/tabla";
import { fechaCorta, type Cobranza, type DiaCobranza } from "@/lib/reportes-informacion";
import { TdPct } from "./celdas";

type Montos = Omit<DiaCobranza, "fecha">;

/** Las 6 parejas (Monto · %) del tío, en su orden. */
const PAREJAS: { clave: keyof Montos; texto: string }[] = [
  { clave: "contadoCentavos", texto: "Contado" },
  { clave: "creditoCentavos", texto: "Crédito" },
  { clave: "vendedoresCentavos", texto: "Vendedores" },
  { clave: "administracionCentavos", texto: "Administración" },
  { clave: "efectivoCentavos", texto: "Efectivo" },
  { clave: "transferenciaCentavos", texto: "Transferencia" },
];

function Valores({ m }: { m: Montos }) {
  return (
    <>
      <TdMonto centavos={m.totalCentavos} />
      {PAREJAS.map((p) => [
        <TdMonto key={p.clave} centavos={m[p.clave]} />,
        <TdPct key={`${p.clave}-pct`} parte={m[p.clave]} total={m.totalCentavos} />,
      ])}
    </>
  );
}

/**
 * Cobranza (reporte 4, imagen 4 del tío): un renglón por día de pago con la Cobranza Total y tres
 * parejas que suman el total (Contado/Crédito, Vendedores/Administración, Efectivo/Transferencia),
 * cada una con su monto y su %. Es ancha: se recorre de lado dentro de su caja.
 */
export function TablaCobranza({ datos }: { datos: Cobranza }) {
  return (
    <CajaTabla>
      <Tabla aria-label="Cobranza" className="table-fixed min-w-[74rem]">
        <colgroup>
          <col className="w-20" />
          <col className="w-32" />
          {PAREJAS.map((p) => [<col key={p.clave} className="w-28" />, <col key={`${p.clave}-pct`} className="w-14" />])}
        </colgroup>
        <thead>
          <tr>
            <Th rowSpan={2}>Fecha</Th>
            <Th rowSpan={2} alinear="derecha">
              Cobranza Total
            </Th>
            {PAREJAS.map((p) => (
              <Th key={p.clave} colSpan={2} alinear="centro" className="shadow-none">
                {p.texto}
              </Th>
            ))}
          </tr>
          <tr>
            {PAREJAS.map((p) => [
              <Th key={p.clave} alinear="derecha" className="top-[32.5px]">
                Monto
              </Th>,
              <Th key={`${p.clave}-pct`} alinear="derecha" className="top-[32.5px]">
                %
              </Th>,
            ])}
          </tr>
        </thead>
        <tbody>
          {datos.dias.length === 0 ? (
            <FilaVacia columnas={14}>No hubo cobranza en esas fechas.</FilaVacia>
          ) : (
            datos.dias.map((d) => (
              <tr key={d.fecha}>
                <Td>{fechaCorta(d.fecha)}</Td>
                <Valores m={d} />
              </tr>
            ))
          )}
        </tbody>
        {datos.dias.length > 0 && (
          <tfoot>
            <FilaTotal>
              <Td>Total</Td>
              <Valores m={datos.total} />
            </FilaTotal>
          </tfoot>
        )}
      </Tabla>
    </CajaTabla>
  );
}
