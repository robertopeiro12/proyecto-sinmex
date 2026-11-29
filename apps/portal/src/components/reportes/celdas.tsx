import type { ComponentProps } from "react";
import { Td } from "@/components/ui/tabla";
import { porcentaje } from "@/lib/reportes-informacion";
import { cn } from "@/lib/utils";

/** Celdas que comparten las tablas de Reportes. */

/** % entero de `parte` sobre `total`; total 0 = celda vacía. */
export function TdPct({ parte, total }: { parte: number; total: number }) {
  const p = porcentaje(parte, total);
  return (
    <Td alinear="derecha" className="whitespace-nowrap text-muted-foreground">
      {p === null ? "" : `${p}%`}
    </Td>
  );
}

export function TdPiezas({ n, className, ...props }: Omit<ComponentProps<"td">, "children"> & { n: number }) {
  return (
    <Td {...props} alinear="derecha" className={cn("whitespace-nowrap", className)}>
      {n.toLocaleString("es-MX")}
    </Td>
  );
}

/** Texto que no cabe: se corta con "…" y el renglón completo sale al pasar el mouse. */
export function TdTexto({ texto, className }: { texto: string | null; className?: string }) {
  return (
    <Td className={cn("truncate", className)} title={texto ?? undefined}>
      {texto ?? ""}
    </Td>
  );
}
