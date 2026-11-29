import { CajaTabla, FilaTotal, FilaVacia, Tabla, Td, TdMonto, Th } from "@/components/ui/tabla";
import { fechaCorta, type CuentasPerdidas } from "@/lib/reportes-informacion";
import { TdTexto } from "./celdas";

/**
 * Cuentas Perdidas (reporte 14): notas marcadas como cuenta perdida, por fecha de la VENTA (el
 * sistema no guarda el día en que se marcaron). Monto perdido = lo que faltaba por pagar. El Total
 * lleva el conteo de notas en la columna Folio.
 */
export function TablaCuentasPerdidas({ datos, todas }: { datos: CuentasPerdidas; todas: boolean }) {
  const columnas = todas ? 7 : 6;
  const hay = datos.renglones.length > 0;
  return (
    <div className="flex flex-col gap-2">
      <CajaTabla>
        <Tabla aria-label="Cuentas Perdidas" className="table-fixed min-w-[52rem]">
          <colgroup>
            <col className="w-24" />
            {todas && <col className="w-20" />}
            <col className="w-36" />
            <col />
            <col className="w-40" />
            <col className="w-36" />
            <col className="w-36" />
          </colgroup>
          <thead>
            <tr>
              <Th>Fecha</Th>
              {todas && <Th>Sucursal</Th>}
              <Th>Folio</Th>
              <Th>Cliente</Th>
              <Th>Vendedor</Th>
              <Th alinear="derecha">Monto de la nota</Th>
              <Th alinear="derecha">Monto perdido</Th>
            </tr>
          </thead>
          <tbody>
            {!hay ? (
              <FilaVacia columnas={columnas}>No hay cuentas perdidas en esas fechas.</FilaVacia>
            ) : (
              datos.renglones.map((n) => (
                <tr key={n.folio}>
                  <Td className="whitespace-nowrap">{fechaCorta(n.fecha)}</Td>
                  {todas && <Td>{n.sucursalCodigo}</Td>}
                  <Td className="whitespace-nowrap">{n.folio}</Td>
                  <TdTexto texto={n.cliente} />
                  <TdTexto texto={n.vendedor} />
                  <TdMonto centavos={n.montoCentavos} />
                  <TdMonto centavos={n.perdidoCentavos} />
                </tr>
              ))
            )}
          </tbody>
          {hay && (
            <tfoot>
              <FilaTotal>
                <Td />
                {todas && <Td />}
                <Td className="whitespace-nowrap">
                  {datos.total.notas === 1 ? "1 nota" : `${datos.total.notas.toLocaleString("es-MX")} notas`}
                </Td>
                <Td />
                <Td />
                <TdMonto centavos={datos.total.montoCentavos} />
                <TdMonto centavos={datos.total.perdidoCentavos} />
              </FilaTotal>
            </tfoot>
          )}
        </Tabla>
      </CajaTabla>
      <p className="text-[13px] text-muted-foreground">
        Por fecha de la venta (el sistema no guarda el día en que se marcó como perdida).
      </p>
    </div>
  );
}
