"use client";

import type { FormEvent, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Campo, Entrada, Lista } from "@/components/ui/campo";
import { FiltroFechas } from "@/components/ui/filtro-fechas";
import { ListaCasillas, type OpcionCasilla } from "@/components/ui/lista-casillas";
import { SelectorSegmentado } from "@/components/ui/selector-segmentado";
import { BuscadorCliente } from "@/components/ventas/buscador-cliente";
import type { ClienteResumen } from "@/lib/clientes";
import { compararTamano } from "@/lib/cortes";
import type { RangoFechas } from "@/lib/fechas";
import {
  filtrosActivos,
  llaveTamano,
  REPORTES,
  type ClaveReporte,
  type Filtro,
  type FiltrosReporte,
  type OpcionesReporte,
} from "@/lib/reportes-informacion";

/**
 * Lo que la pantalla de Reportes tiene elegido en sus filtros. Es más que `FiltrosReporte`: el
 * cliente va completo (el buscador lo pinta) y la presentación se elige por **tamaño** (el tío:
 * "solamente las de 500ml"), que al consultar se vuelve la lista de presentaciones de ese tamaño.
 */
export interface SeleccionReporte {
  desde: string;
  hasta: string;
  corte: string;
  vendedor: string | null;
  persona: string | null;
  quien: string | null;
  vehiculo: string | null;
  cliente: ClienteResumen | null;
  /** Llaves de tamaño (`llaveTamano`: "1 L" y "1 Lt" son una); null = todos. */
  tamanos: string[] | null;
  productos: string[] | null;
  causas: string[] | null;
  recibida: boolean;
  tipoCliente: "cliente" | "prospecto" | null;
  vencidas: boolean;
  vista: "resumido" | "detallado";
}

export const MENSAJE_SIN_CASILLAS = "Elige al menos una opción.";

export function filtrosDeReporte(r: ClaveReporte): Filtro[] {
  return REPORTES.find((x) => x.clave === r)?.filtros ?? [];
}

/** Los filtros que se ven (y viajan) con la vista elegida: Consumo resumido solo lleva presentación. */
export const filtrosVisibles = filtrosActivos;

/** Un tamaño por casilla: el texto del primero visto, en orden de mililitros. */
export function opcionesTamano(opciones: OpcionesReporte | null): OpcionCasilla[] {
  const vistos = new Map<string, string>();
  for (const p of opciones?.presentaciones ?? []) {
    const clave = llaveTamano(p.volumen);
    if (!vistos.has(clave)) vistos.set(clave, p.volumen);
  }
  return [...vistos.entries()]
    .sort((a, b) => compararTamano(a[1], b[1]))
    .map(([valor, texto]) => ({ valor, texto }));
}

/** Alguna lista de casillas que el reporte usa se quedó sin palomitas: no se consulta. */
export function casillasVacias(r: ClaveReporte, s: SeleccionReporte): boolean {
  const visibles = filtrosVisibles(r, s.vista);
  const vacia = (filtro: Filtro, v: string[] | null) => visibles.includes(filtro) && v !== null && v.length === 0;
  return vacia("presentaciones", s.tamanos) || vacia("productos", s.productos) || vacia("causas", s.causas);
}

/** La selección como la piden las llamadas. Nunca manda una lista vacía (`casillasVacias` lo impide antes). */
export function aFiltros(s: SeleccionReporte, sucursal: string, opciones: OpcionesReporte | null): FiltrosReporte {
  const tamanos = s.tamanos;
  return {
    desde: s.desde,
    hasta: s.hasta,
    corte: s.corte,
    sucursal,
    vendedor: s.vendedor,
    persona: s.persona,
    quien: s.quien,
    vehiculo: s.vehiculo,
    clienteId: s.cliente?.id ?? null,
    presentaciones:
      tamanos === null
        ? null
        : (opciones?.presentaciones ?? []).filter((p) => tamanos.includes(llaveTamano(p.volumen))).map((p) => p.id),
    productos: s.productos,
    causas: s.causas,
    recibida: s.recibida,
    tipoCliente: s.tipoCliente,
    vencidas: s.vencidas,
    vista: s.vista,
  };
}

/** Una lista de casillas contra las opciones de otra sucursal: lo que ya no existe se quita. */
function sanearLista(v: string[] | null, validas: string[]): string[] | null {
  if (v === null) return null;
  const quedan = v.filter((x) => validas.includes(x));
  return quedan.length === 0 || quedan.length === validas.length ? null : quedan;
}

/**
 * Al cambiar de sucursal: quita al vendedor, la persona y las casillas que la nueva no tiene
 * (`clientes` null = la lista de clientes no llegó; el cliente se deja).
 */
export function sanear(
  s: SeleccionReporte,
  opciones: OpcionesReporte | null,
  clientes: ClienteResumen[] | null,
): SeleccionReporte {
  let salida = s;
  if (opciones) {
    const vendedores = new Set(opciones.vendedores.map((v) => v.id));
    const usuarios = new Set(opciones.usuarios.map((u) => u.id));
    const personaValida =
      s.persona === null ||
      (s.persona.startsWith("v:") && vendedores.has(s.persona.slice(2))) ||
      (s.persona.startsWith("u:") && usuarios.has(s.persona.slice(2)));
    const quienValido =
      s.quien === null ||
      (s.quien.startsWith("v:") && vendedores.has(s.quien.slice(2))) ||
      (s.quien.startsWith("n:") && opciones.nombres.includes(s.quien.slice(2)));
    salida = {
      ...salida,
      quien: quienValido ? s.quien : null,
      vehiculo: s.vehiculo === null || opciones.vehiculos.some((v) => v.id === s.vehiculo) ? s.vehiculo : null,
      vendedor: s.vendedor === null || s.vendedor === "administracion" || vendedores.has(s.vendedor) ? s.vendedor : null,
      persona: personaValida ? s.persona : null,
      tamanos: sanearLista(s.tamanos, opcionesTamano(opciones).map((o) => o.valor)),
      productos: sanearLista(s.productos, opciones.productos.map((p) => p.id)),
      causas: sanearLista(s.causas, opciones.causas.map((c) => c.id)),
    };
  }
  if (clientes && s.cliente && !clientes.some((c) => c.id === s.cliente?.id)) salida = { ...salida, cliente: null };
  // Sin cambios, el mismo objeto: así no se repite la consulta.
  const mismaLista = (a: string[] | null, b: string[] | null) =>
    a === b || (a !== null && b !== null && a.join(",") === b.join(","));
  const igual =
    salida.vendedor === s.vendedor &&
    salida.persona === s.persona &&
    salida.quien === s.quien &&
    salida.vehiculo === s.vehiculo &&
    salida.cliente === s.cliente &&
    mismaLista(salida.tamanos, s.tamanos) &&
    mismaLista(salida.productos, s.productos) &&
    mismaLista(salida.causas, s.causas);
  return igual ? s : salida;
}

/**
 * Las opciones de la nueva sucursal no llegaron: no se puede saber qué vendedor, persona o casillas
 * son de ella, así que todo eso vuelve a "Todos" (nunca se manda un filtro de la anterior).
 * "Administración" no es de ninguna sucursal y se queda.
 */
export function sinFiltrosDeSucursal(s: SeleccionReporte): SeleccionReporte {
  const vendedor = s.vendedor === "administracion" ? s.vendedor : null;
  const nada = [s.persona, s.quien, s.vehiculo, s.tamanos, s.productos, s.causas].every((x) => x === null);
  if (vendedor === s.vendedor && nada) return s;
  return { ...s, vendedor, persona: null, quien: null, vehiculo: null, tamanos: null, productos: null, causas: null };
}

/** La lista de clientes de la nueva sucursal no llegó: el cliente vuelve a "Todos". */
export function sinCliente(s: SeleccionReporte): SeleccionReporte {
  return s.cliente === null ? s : { ...s, cliente: null };
}

export function BarraFiltrosReporte({
  reporte,
  seleccion,
  onCambio,
  onMostrar,
  onVista,
  opciones,
  clientes,
  deshabilitado,
  acciones,
}: {
  reporte: ClaveReporte;
  seleccion: SeleccionReporte;
  onCambio: (s: SeleccionReporte) => void;
  /** Mostrar, con la selección ya escrita (las fechas ya revisadas por FiltroFechas). */
  onMostrar: (s: SeleccionReporte) => void;
  /** Resumido | Detallado se aplica al picarlo. */
  onVista: (vista: SeleccionReporte["vista"]) => void;
  opciones: OpcionesReporte | null;
  clientes: ClienteResumen[];
  deshabilitado: boolean;
  acciones: ReactNode;
}) {
  const visibles = filtrosVisibles(reporte, seleccion.vista);
  const tiene = (f: Filtro) => visibles.includes(f);
  const cambiar = (parcial: Partial<SeleccionReporte>) => onCambio({ ...seleccion, ...parcial });
  const id = "reportes";

  const filtros = (
    <>
      {filtrosDeReporte(reporte).includes("vista") && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold">Ver</span>
          <SelectorSegmentado
            etiqueta="Ver"
            valor={seleccion.vista}
            onCambio={onVista}
            opciones={[
              { valor: "resumido", texto: "Resumido" },
              { valor: "detallado", texto: "Detallado" },
            ]}
          />
        </div>
      )}
      {tiene("vendedor") && (
        <Campo id={`${id}-vendedor`} etiqueta="Vendedor">
          <Lista value={seleccion.vendedor ?? ""} onChange={(e) => cambiar({ vendedor: e.target.value || null })}>
            <option value="">Todos</option>
            <option value="administracion">Administración</option>
            {(opciones?.vendedores ?? []).map((v) => (
              <option key={v.id} value={v.id}>
                {v.nombre}
              </option>
            ))}
          </Lista>
        </Campo>
      )}
      {tiene("persona") && (
        <Campo id={`${id}-persona`} etiqueta="Usuario">
          <Lista value={seleccion.persona ?? ""} onChange={(e) => cambiar({ persona: e.target.value || null })}>
            <option value="">Todos</option>
            {(opciones?.vendedores.length ?? 0) > 0 && (
              <optgroup label="Vendedores">
                {opciones?.vendedores.map((v) => (
                  <option key={v.id} value={`v:${v.id}`}>
                    {v.nombre}
                  </option>
                ))}
              </optgroup>
            )}
            {(opciones?.usuarios.length ?? 0) > 0 && (
              <optgroup label="Usuarios del portal">
                {opciones?.usuarios.map((u) => (
                  <option key={u.id} value={`u:${u.id}`}>
                    {u.nombre}
                  </option>
                ))}
              </optgroup>
            )}
          </Lista>
        </Campo>
      )}
      {tiene("vehiculo") && (
        <Campo id={`${id}-vehiculo`} etiqueta="Vehículo">
          <Lista value={seleccion.vehiculo ?? ""} onChange={(e) => cambiar({ vehiculo: e.target.value || null })}>
            <option value="">Todos</option>
            {(opciones?.vehiculos ?? []).map((v) => (
              <option key={v.id} value={v.id}>
                {v.nombre}
              </option>
            ))}
          </Lista>
        </Campo>
      )}
      {tiene("quien") && (
        <Campo id={`${id}-quien`} etiqueta="Usuario">
          <Lista value={seleccion.quien ?? ""} onChange={(e) => cambiar({ quien: e.target.value || null })}>
            <option value="">Todos</option>
            {(opciones?.vendedores.length ?? 0) > 0 && (
              <optgroup label="Vendedores">
                {opciones?.vendedores.map((v) => (
                  <option key={v.id} value={`v:${v.id}`}>
                    {v.nombre}
                  </option>
                ))}
              </optgroup>
            )}
            {(opciones?.nombres.length ?? 0) > 0 && (
              <optgroup label="Otros">
                {opciones?.nombres.map((n) => (
                  <option key={n} value={`n:${n}`}>
                    {n}
                  </option>
                ))}
              </optgroup>
            )}
          </Lista>
        </Campo>
      )}
      {tiene("cliente") && (
        <div className="flex flex-col gap-1.5">
          <span aria-hidden className="text-[13px] font-semibold">
            Cliente
          </span>
          <BuscadorCliente
            variante="campo"
            className="w-60"
            clientes={clientes}
            cliente={seleccion.cliente}
            onElegir={(c) => cambiar({ cliente: c })}
            onQuitar={() => cambiar({ cliente: null })}
            etiquetaQuitar="Quitar el cliente"
          />
        </div>
      )}
      {tiene("tipoCliente") && (
        <Campo id={`${id}-tipo`} etiqueta="Cliente / Prospecto">
          <Lista
            value={seleccion.tipoCliente ?? ""}
            onChange={(e) => cambiar({ tipoCliente: (e.target.value || null) as SeleccionReporte["tipoCliente"] })}
          >
            <option value="">Todos</option>
            <option value="cliente">Clientes</option>
            <option value="prospecto">Prospectos</option>
          </Lista>
        </Campo>
      )}
      {tiene("recibida") && (
        <Campo id={`${id}-recibida`} etiqueta="Merma">
          <Lista value={seleccion.recibida ? "1" : ""} onChange={(e) => cambiar({ recibida: e.target.value === "1" })}>
            <option value="">Toda</option>
            <option value="1">Merma recibida</option>
          </Lista>
        </Campo>
      )}
      {tiene("presentaciones") && (
        <ListaCasillas
          etiqueta="Presentación"
          opciones={opcionesTamano(opciones)}
          seleccion={seleccion.tamanos}
          onCambio={(tamanos) => cambiar({ tamanos })}
        />
      )}
      {tiene("productos") && (
        <ListaCasillas
          etiqueta="Producto"
          opciones={(opciones?.productos ?? []).map((p) => ({ valor: p.id, texto: p.nombre }))}
          seleccion={seleccion.productos}
          onCambio={(productos) => cambiar({ productos })}
        />
      )}
      {tiene("causas") && (
        <ListaCasillas
          etiqueta="Causa"
          opciones={(opciones?.causas ?? []).map((c) => ({ valor: c.id, texto: c.nombre }))}
          seleccion={seleccion.causas}
          onCambio={(causas) => cambiar({ causas })}
        />
      )}
      {tiene("vencidas") && (
        <label className="flex h-9 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={seleccion.vencidas}
            onChange={(e) => cambiar({ vencidas: e.target.checked })}
            className="size-4"
          />
          Solo vencidas
        </label>
      )}
    </>
  );

  if (tiene("corte")) {
    const alEnviar = (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      onMostrar(seleccion);
    };
    return (
      <form onSubmit={alEnviar} className="flex flex-wrap items-end gap-3 rounded-[10px] border p-3.5">
        <Campo id={`${id}-corte`} etiqueta="Al cierre del">
          <Entrada type="date" required value={seleccion.corte} onChange={(e) => cambiar({ corte: e.target.value })} />
        </Campo>
        {filtros}
        <Button type="submit" disabled={deshabilitado}>
          Mostrar
        </Button>
        {acciones}
      </form>
    );
  }

  return (
    <FiltroFechas
      id={id}
      desde={seleccion.desde}
      hasta={seleccion.hasta}
      onCambio={(r: RangoFechas) => cambiar(r)}
      onMostrar={(r: RangoFechas) => onMostrar({ ...seleccion, ...r })}
      deshabilitado={deshabilitado}
      acciones={acciones}
    >
      {filtros}
    </FiltroFechas>
  );
}
