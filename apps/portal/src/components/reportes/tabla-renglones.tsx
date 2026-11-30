import type { ReactNode } from "react";
import { CajaTabla, FilaTotal, FilaVacia, Tabla, Td, Th } from "@/components/ui/tabla";
import { fechaCorta } from "@/lib/reportes-informacion";
import { TdPiezas, TdTexto } from "./celdas";

export interface ColumnaRenglon<T> {
  encabezado: string;
  /** Clase de ancho del `<col>` (`w-28`); sin ella, la columna toma lo que sobra. */
  ancho?: string;
  /** Texto que se corta con "…" si no cabe (con el completo al pasar el mouse). */
  texto?: (r: T) => string | null;
  /** Cantidad de piezas, a la derecha; es la columna del Total. */
  piezas?: (r: T) => number;
  /** Número ya escrito, a la derecha; no suma en el Total. */
  numero?: (r: T) => string;
  /** Encabezado largo en una columna angosta: se parte en dos renglones en vez de cortarse. */
  partir?: boolean;
  /** Cualquier otra celda. */
  celda?: (r: T) => ReactNode;
}

/**
 * La tabla de los reportes de renglón suelto (Merma, Retiro, Promociones, Consumo,
 * Producción/Compras, Prospectos, Clientes): la fecha ("Fecha Registro" en las tablas del tío), la
 * columna Sucursal con Todas (G2) y las columnas del reporte. `total` va en la columna de piezas;
 * sin `total` (Prospectos y Clientes) no hay renglón de pie.
 */
export function TablaRenglones<T extends { fecha: string; sucursalCodigo: string }>({
  titulo,
  renglones,
  columnas,
  todas,
  vacio,
  total,
  encabezadoFecha = "Fecha",
  anchoMinimo,
}: {
  titulo: string;
  renglones: T[];
  columnas: ColumnaRenglon<T>[];
  todas: boolean;
  vacio: string;
  total?: number;
  encabezadoFecha?: string;
  /** `min-w-[..rem]` de la tabla: más angosta que eso, se recorre dentro de su caja. */
  anchoMinimo: string;
}) {
  const n = columnas.length + (todas ? 2 : 1);
  const iTotal = columnas.findIndex((c) => c.piezas);
  const conTotal = total !== undefined && iTotal >= 0 && renglones.length > 0;
  return (
    <CajaTabla>
      <Tabla aria-label={titulo} className={`table-fixed ${anchoMinimo}`}>
        <colgroup>
          <col className="w-20" />
          {todas && <col className="w-20" />}
          {columnas.map((c) => (
            <col key={c.encabezado} className={c.ancho} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {/* "Fecha Registro" no cabe en la columna angosta: se parte en dos renglones. */}
            <Th className="whitespace-normal">{encabezadoFecha}</Th>
            {todas && <Th>Sucursal</Th>}
            {columnas.map((c) => (
              <Th
                key={c.encabezado}
                alinear={c.piezas || c.numero ? "derecha" : "izquierda"}
                className={c.partir ? "whitespace-normal" : undefined}
              >
                {c.encabezado}
              </Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {renglones.length === 0 ? (
            <FilaVacia columnas={n}>{vacio}</FilaVacia>
          ) : (
            renglones.map((r, i) => (
              <tr key={i}>
                <Td className="whitespace-nowrap">{fechaCorta(r.fecha)}</Td>
                {todas && <Td>{r.sucursalCodigo}</Td>}
                {columnas.map((c) =>
                  c.texto ? (
                    <TdTexto key={c.encabezado} texto={c.texto(r)} />
                  ) : c.piezas ? (
                    <TdPiezas key={c.encabezado} n={c.piezas(r)} />
                  ) : c.numero ? (
                    <Td key={c.encabezado} alinear="derecha" className="whitespace-nowrap">
                      {c.numero(r)}
                    </Td>
                  ) : (
                    <Td key={c.encabezado}>{c.celda?.(r)}</Td>
                  ),
                )}
              </tr>
            ))
          )}
        </tbody>
        {conTotal && (
          <tfoot>
            <FilaTotal>
              <Td colSpan={iTotal + (todas ? 2 : 1)}>Total</Td>
              <TdPiezas n={total} />
              {columnas.slice(iTotal + 1).map((c) => (
                <Td key={c.encabezado} />
              ))}
            </FilaTotal>
          </tfoot>
        )}
      </Tabla>
    </CajaTabla>
  );
}
