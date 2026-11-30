import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Entrada } from "@/components/ui/campo";
import { diaAnterior } from "@/lib/fechas";
import { diaEscrito } from "@/lib/formato";

/**
 * El día de una pestaña de Procesos, en su propio renglón (Roberto, 2026-11-30): vale para lo que
 * se captura y para la lista de abajo. Campo + atajos Hoy · Ayer, como en las demás pantallas.
 */
export function FilaDia({
  id,
  fecha,
  hoy,
  onFecha,
  disabled = false,
}: {
  id: string;
  fecha: string;
  hoy: string;
  onFecha: (fecha: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-sm text-muted-foreground">
        Día
      </label>
      <Entrada
        id={id}
        type="date"
        required
        max={hoy}
        disabled={disabled}
        value={fecha}
        onChange={(e) => onFecha(e.target.value)}
        className="w-40"
      />
      <div role="group" aria-label="Atajos de día" className="flex items-center gap-0.5">
        <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => onFecha(hoy)}>
          Hoy
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => onFecha(diaAnterior(hoy))}>
          Ayer
        </Button>
      </div>
      <span className="text-sm text-muted-foreground">{diaEscrito(fecha, hoy)}</span>
    </div>
  );
}

/** La caja donde se anota: título ("Registrar merma" / "Corregir merma") y lo que se captura. */
export function CajaCaptura({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="flex flex-col gap-4 rounded-[10px] border p-4">
      <h2 className="text-base font-semibold">{titulo}</h2>
      {children}
    </section>
  );
}
