"use client";

import { useEffect, useId, useRef } from "react";
import { estadoDe, type EstadoPermiso, type PermisoAgrupado, type SeccionPermisos } from "@/lib/permisos-agrupados";
import { cn } from "@/lib/utils";

/**
 * Los permisos agrupados por sección, en dos columnas: la usan Perfiles y Permisos y el formulario de
 * usuario. Picar uno avisa con todas sus claves; "Marcar todo" / "Quitar todo", con las de la sección.
 */
export function ListaPermisos({
  secciones,
  tiene,
  onCambiar,
  disabled = false,
  base = null,
}: {
  secciones: readonly SeccionPermisos[];
  tiene: ReadonlySet<string>;
  onCambiar: (claves: string[], habilitado: boolean) => void;
  disabled?: boolean;
  /** Usuario: lo que da su perfil; lo que difiere se marca. */
  base?: ReadonlySet<string> | null;
}) {
  return (
    <div className="columns-2 gap-x-12">
      {secciones.map((s) => {
        const todos = s.permisos.every((p) => estadoDe(p, tiene) === "si");
        return (
          <section key={s.titulo} aria-label={s.titulo} className="mb-7 break-inside-avoid">
            <div className="flex items-baseline justify-between gap-4 border-b pb-1.5">
              <h3 className="text-sm font-semibold">{s.titulo}</h3>
              {!disabled && (
                <button
                  type="button"
                  aria-label={`${todos ? "Quitar" : "Marcar"} todo en ${s.titulo}`}
                  className="rounded text-xs text-muted-foreground outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-sucursal"
                  onClick={() => onCambiar(s.permisos.flatMap((p) => p.claves), !todos)}
                >
                  {todos ? "Quitar todo" : "Marcar todo"}
                </button>
              )}
            </div>
            <ul>
              {s.permisos.map((p) => (
                <Renglon key={p.id} permiso={p} tiene={tiene} disabled={disabled} base={base} onCambiar={onCambiar} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

const mismo = (a: EstadoPermiso, b: EstadoPermiso, p: PermisoAgrupado, x: ReadonlySet<string>, y: ReadonlySet<string>) =>
  a === b && p.claves.every((c) => x.has(c) === y.has(c));

function Renglon({
  permiso,
  tiene,
  disabled,
  base,
  onCambiar,
}: {
  permiso: PermisoAgrupado;
  tiene: ReadonlySet<string>;
  disabled: boolean;
  base: ReadonlySet<string> | null;
  onCambiar: (claves: string[], habilitado: boolean) => void;
}) {
  const estado = estadoDe(permiso, tiene);
  const detalle = useId();
  const casilla = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (casilla.current) casilla.current.indeterminate = estado === "parcial";
  }, [estado]);
  const distinto = base !== null && !mismo(estado, estadoDe(permiso, base), permiso, tiene, base);

  return (
    <li>
      <label
        className={cn(
          "flex items-start gap-3 border-b px-1 py-2.5 transition-colors",
          disabled ? "cursor-default" : "cursor-pointer hover:bg-menu/60",
        )}
      >
        <input
          ref={casilla}
          type="checkbox"
          aria-label={permiso.nombre}
          aria-describedby={detalle}
          checked={estado === "si"}
          disabled={disabled}
          // A medias: picarla prende todas.
          onChange={() => onCambiar([...permiso.claves], estado !== "si")}
          className="mt-0.5 size-4 shrink-0 accent-sucursal"
        />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium">
            {permiso.nombre}
            {estado === "parcial" && <span className="text-xs font-normal text-warning">Parcial</span>}
            {distinto && <span aria-hidden className="text-xs font-normal text-info">Distinto a su perfil</span>}
          </span>
          <span id={detalle} className="text-xs leading-snug text-muted-foreground">
            {permiso.explicacion}
            {distinto && <span className="sr-only"> Distinto a su perfil.</span>}
          </span>
        </span>
      </label>
    </li>
  );
}
