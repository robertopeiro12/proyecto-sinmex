"use client";

import { Popover } from "@base-ui/react/popover";
import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { cn } from "@/lib/utils";

export interface OpcionCasilla {
  valor: string;
  texto: string;
}

/**
 * Filtro de varias opciones (Reportes, spec G3): un botón "Todas (N)" / "3 de 12" que abre una
 * lista con "Todas" y una casilla por opción (Popover de base-ui). `seleccion` null = todas
 * palomeadas (el filtro no viaja); `[]` = ninguna, y la pantalla no debe consultar con eso. Sin
 * opciones dice "Sin opciones" y el botón se apaga.
 */
export function ListaCasillas({
  etiqueta,
  opciones,
  seleccion,
  onCambio,
  deshabilitado = false,
}: {
  etiqueta: string;
  opciones: OpcionCasilla[];
  seleccion: string[] | null;
  onCambio: (seleccion: string[] | null) => void;
  deshabilitado?: boolean;
}) {
  const id = useId();
  const idEtiqueta = `${id}-etiqueta`;
  const idBoton = `${id}-boton`;
  const elegidas = new Set(seleccion ?? opciones.map((o) => o.valor));
  const cuantas = opciones.filter((o) => elegidas.has(o.valor)).length;
  const todas = seleccion === null || cuantas === opciones.length;
  // Sin opciones (la sucursal no tiene, o aún no llegan) no hay nada que elegir.
  const sinOpciones = opciones.length === 0;
  const texto = sinOpciones ? "Sin opciones" : todas ? `Todas (${opciones.length})` : `${cuantas} de ${opciones.length}`;

  function alternar(valor: string) {
    const nueva = new Set(elegidas);
    if (nueva.has(valor)) nueva.delete(valor);
    else nueva.add(valor);
    const lista = opciones.filter((o) => nueva.has(o.valor)).map((o) => o.valor);
    onCambio(lista.length === opciones.length ? null : lista);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span id={idEtiqueta} className="text-[13px] font-semibold">
        {etiqueta}
      </span>
      <Popover.Root>
        <Popover.Trigger
          id={idBoton}
          aria-labelledby={`${idEtiqueta} ${idBoton}`}
          disabled={deshabilitado || sinOpciones}
          className={cn(
            "flex h-9 min-w-32 items-center justify-between gap-2 rounded-[7px] border border-input bg-background px-2.5 text-sm outline-none transition-colors focus-visible:border-sucursal focus-visible:ring-2 focus-visible:ring-sucursal/25 disabled:cursor-not-allowed disabled:bg-muted",
            !sinOpciones && !todas && cuantas === 0 && "border-destructive",
          )}
        >
          <span>{texto}</span>
          <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
            <Popover.Popup
              aria-label={etiqueta}
              className="max-h-80 min-w-52 overflow-y-auto rounded-[7px] border bg-popover py-1 text-sm text-popover-foreground shadow-[0_8px_24px_rgb(0_0_0/0.14)] outline-none"
            >
              <Casilla
                texto="Todas"
                marcada={todas}
                mixta={!todas && cuantas > 0}
                onCambio={() => onCambio(todas ? [] : null)}
                className="border-b font-semibold"
              />
              {opciones.map((o) => (
                <Casilla key={o.valor} texto={o.texto} marcada={elegidas.has(o.valor)} onCambio={() => alternar(o.valor)} />
              ))}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}

function Casilla({
  texto,
  marcada,
  mixta = false,
  onCambio,
  className,
}: {
  texto: string;
  marcada: boolean;
  mixta?: boolean;
  onCambio: () => void;
  className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = mixta;
  }, [mixta]);
  return (
    <label className={cn("flex cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-accent", className)}>
      <input ref={ref} type="checkbox" checked={marcada} onChange={onCambio} className="size-4 accent-[var(--suc)]" />
      <span className="whitespace-nowrap">{texto}</span>
    </label>
  );
}
