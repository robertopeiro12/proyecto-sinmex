"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Aviso } from "@/components/ui/aviso";
import { Campo, Entrada } from "@/components/ui/campo";
import { EncabezadoPantalla, Pantalla } from "@/components/ui/encabezado-pantalla";
import { useAuth } from "@/components/auth/auth-provider";
import { CajaCaptura, FilaDia } from "@/components/procesos/piezas-captura";
import { useEnvioFormulario } from "@/components/catalogo/use-envio-formulario";
import { ErrorApi } from "@/lib/api";
import { listarClientes, obtenerCliente, type ClienteResumen } from "@/lib/clientes";
import {
  CONDICIONES_INICIALES,
  ETIQUETA_ORIGEN,
  ETIQUETA_STATUS,
  REPARTIDOR_OFICINA,
  buscarVentas,
  camposDeCondiciones,
  conCaptura,
  filasDeCatalogo,
  formatearPesos,
  hoyEnTijuana,
  lineasDeCaptura,
  listarRepartidores,
  obtenerCatalogoVenta,
  registrarVenta,
  totalDeCaptura,
  type Captura,
  type CondicionesVenta,
  type NuevaVenta,
  type PresentacionDeCatalogo,
  type Repartidor,
  type VentaEncontrada,
  type VentaRegistrada,
} from "@/lib/ventas";
import { BuscadorCliente } from "./buscador-cliente";
import { CamposCondicionesVenta } from "./campos-condiciones-venta";
import { SelectorRepartidor } from "./selector-repartidor";
import { TablaProductosVenta } from "./tabla-productos-venta";

const DESCRIPCION = "Captura una venta: cliente, productos, condiciones y quién la entrega.";

/**
 * Registrar venta desde el portal (T-17, parte 1, §3 del spec).
 *
 * El precio no se teclea: sale del catálogo del cliente a la fecha
 * (`GET /ventas/catalogo`) y el servidor lo vuelve a resolver al grabar. El
 * total de aquí es solo una vista previa. La tabla, las condiciones y las
 * reglas del payload son las mismas que usa "Editar venta" (parte 2).
 */
export function PantallaRegistrarVenta({
  sucursal,
  clienteFijo,
  onVerEnNotas,
  onSucio,
  onRegistrada,
}: {
  sucursal: string | null;
  /**
   * Procesos → Ventas (spec D1): el cliente es el de arriba, sin buscador ni encabezado
   * propio. Quien lo usa lo monta con `key` del cliente: cambiar de cliente empieza limpio.
   */
  clienteFijo?: ClienteResumen;
  /** Procesos: el botón "Ver en Notas" del aviso de la venta grabada. */
  onVerEnNotas?: (folio: string) => void;
  /** Procesos: hay algo capturado (pregunta antes de perderlo). */
  onSucio?: (sucio: boolean) => void;
  /** Procesos: se grabó una venta (la línea del cliente cambia). */
  onRegistrada?: () => void;
}) {
  const incrustada = clienteFijo !== undefined;
  const { puede, cargando: cargandoSesion } = useAuth();
  const puedeRegistrar = puede("venta.registrar");

  const [fecha, setFecha] = useState(() => hoyEnTijuana());
  const [clientes, setClientes] = useState<ClienteResumen[]>([]);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [cliente, setCliente] = useState<ClienteResumen | null>(clienteFijo ?? null);
  const [repartidores, setRepartidores] = useState<Repartidor[]>([]);
  const [repartidor, setRepartidor] = useState(REPARTIDOR_OFICINA);
  const [catalogo, setCatalogo] = useState<PresentacionDeCatalogo[]>([]);
  const [captura, setCaptura] = useState<Captura>({});
  const [ventasDelDia, setVentasDelDia] = useState<VentaEncontrada[]>([]);
  // Sube con cada venta grabada en Procesos (mismo cliente y fecha): vuelve a pedir
  // las ventas del dia para que el aviso de duplicado cuente la que se acaba de grabar.
  const [grabadas, setGrabadas] = useState(0);
  const [condiciones, setCondiciones] = useState<CondicionesVenta>(CONDICIONES_INICIALES);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const [resultado, setResultado] = useState<VentaRegistrada | null>(null);
  const { enviando, error, enviar } = useEnvioFormulario("No se pudo registrar la venta.");

  // Clientes y prospectos del alcance (el backend acota por sucursal). En Procesos el
  // cliente viene de arriba: no hace falta la lista.
  useEffect(() => {
    if (incrustada) return;
    let vigente = true;
    listarClientes(sucursal, "todos")
      .then((lista) => {
        if (vigente) setClientes(lista);
      })
      .catch(() => {
        if (vigente) setErrorCarga("No se pudieron cargar los clientes.");
      });
    return () => {
      vigente = false;
    };
  }, [sucursal, incrustada]);

  // Repartidores: la sucursal sale del DETALLE (la fila de la lista solo trae el código).
  useEffect(() => {
    if (!cliente) return;
    let vigente = true;
    obtenerCliente(cliente.id)
      .then((detalle) => listarRepartidores(detalle.sucursalId))
      .then((lista) => {
        if (vigente) setRepartidores(lista);
      })
      .catch(() => {
        if (vigente) setErrorCarga("No se pudieron cargar los repartidores.");
      });
    return () => {
      vigente = false;
    };
  }, [cliente]);

  // Productos con el precio de ESA fecha. `vigente` descarta una respuesta vieja
  // si la fecha cambia antes de que llegue.
  useEffect(() => {
    if (!cliente || !fecha) return;
    let vigente = true;
    obtenerCatalogoVenta(cliente.id, fecha)
      .then((lista) => {
        if (!vigente) return;
        setCatalogo(lista);
        setErrorCarga(null);
      })
      .catch((err: unknown) => {
        if (!vigente) return;
        setCatalogo([]);
        setErrorCarga(
          err instanceof ErrorApi && err.mensajeApi
            ? err.mensajeApi
            : "No se pudieron cargar los productos del cliente.",
        );
      });
    return () => {
      vigente = false;
    };
  }, [cliente, fecha]);

  // Aviso de posible duplicado: las ventas vivas de ese cliente en esa fecha.
  // Nada impide capturar
  // dos veces la misma venta (la tablet la subio y la oficina la vuelve a
  // capturar porque "fallo el sistema"). Solo avisa; si la busqueda falla, se
  // sigue sin aviso: no debe estorbar a la captura.
  useEffect(() => {
    if (!cliente || !fecha) {
      setVentasDelDia([]);
      return;
    }
    let vigente = true;
    buscarVentas({ desde: fecha, hasta: fecha, sucursal: null, clienteId: cliente.id })
      .then((r) => {
        if (vigente) setVentasDelDia(r.ventas);
      })
      .catch(() => {
        if (vigente) setVentasDelDia([]);
      });
    return () => {
      vigente = false;
    };
  }, [cliente, fecha, grabadas]);

  // Solo cuentan las presentaciones con precio: una deshabilitada nunca suma ni viaja.
  const filas = useMemo(() => filasDeCatalogo(catalogo), [catalogo]);
  const totalCentavos = totalDeCaptura(filas, captura);

  const sucio =
    Object.values(captura).some((c) => c.cantidad.trim() !== "" || c.promocion.trim() !== "") ||
    condiciones.comentarios.trim() !== "";
  useEffect(() => {
    onSucio?.(sucio);
  }, [sucio, onSucio]);

  function elegirCliente(elegido: ClienteResumen) {
    setCliente(elegido);
    setRepartidor(REPARTIDOR_OFICINA);
    setRepartidores([]);
    setCatalogo([]);
    setCaptura({});
    setErrorCarga(null);
  }

  /** Sin cliente no hay catalogo ni repartidores: nada viejo puede sumar al total. */
  function quitarCliente() {
    setCliente(null);
    setRepartidor(REPARTIDOR_OFICINA);
    setRepartidores([]);
    setCatalogo([]);
    setCaptura({});
  }

  function registrarOtra() {
    setCliente(null);
    setRepartidores([]);
    setRepartidor(REPARTIDOR_OFICINA);
    setCatalogo([]);
    setCaptura({});
    setCondiciones(CONDICIONES_INICIALES);
    setErrorLocal(null);
    setResultado(null);
  }

  async function alEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErrorLocal(null);
    if (!cliente) {
      setErrorLocal("Elige el cliente.");
      return;
    }
    const armadas = lineasDeCaptura(filas, captura);
    if (!armadas.ok) {
      setErrorLocal(armadas.error);
      return;
    }

    const venta: NuevaVenta = {
      fecha,
      clienteId: cliente.id,
      vendedorId: repartidor === REPARTIDOR_OFICINA ? null : repartidor,
      ...camposDeCondiciones(condiciones),
      lineas: armadas.lineas,
    };
    await enviar(
      async () => {
        const registrada = await registrarVenta(venta);
        setResultado(registrada);
        if (incrustada) {
          // Procesos: el aviso queda arriba y el formulario, limpio para la siguiente.
          setRepartidor(REPARTIDOR_OFICINA);
          setCaptura({});
          setCondiciones(CONDICIONES_INICIALES);
          setGrabadas((n) => n + 1);
          onRegistrada?.();
        }
      },
      () => {},
    );
  }

  if (resultado && !incrustada) {
    return (
      <Pantalla>
        <EncabezadoPantalla titulo="Registrar venta" descripcion={DESCRIPCION} />
        <Aviso tono="exito">
          <p className="font-semibold">Venta registrada</p>
          <p>
            Folio <span>{resultado.folio}</span> ·{" "}
            {formatearPesos(resultado.montoCentavos)} · {ETIQUETA_STATUS[resultado.status]}
          </p>
          <p>Si hay nota de papel, anota el folio en ella.</p>
        </Aviso>
        <div>
          <Button onClick={registrarOtra}>Registrar otra</Button>
        </div>
      </Pantalla>
    );
  }

  const mensajeError = errorLocal ?? error;

  const formulario = (
    <form onSubmit={alEnviar} className="flex flex-col gap-5">
      {errorCarga && <Aviso tono="error">{errorCarga}</Aviso>}

      <div className="flex flex-wrap gap-4">
        {!incrustada && (
          <Campo id="fecha" etiqueta="Fecha">
            <Entrada
              type="date"
              required
              max={hoyEnTijuana()}
              disabled={enviando}
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
            />
          </Campo>
        )}

        {!incrustada && (
          <BuscadorCliente
            clientes={clientes}
            cliente={cliente}
            onElegir={elegirCliente}
            onQuitar={quitarCliente}
            disabled={enviando}
          />
        )}

        <SelectorRepartidor
          repartidores={repartidores}
          valor={repartidor}
          onCambio={setRepartidor}
          disabled={enviando || !cliente}
          conOficina
        />
      </div>

      {cliente && ventasDelDia.length > 0 && (
        <Aviso tono="advertencia">
          <p className="font-semibold">
            Este cliente ya tiene {ventasDelDia.length}{" "}
            {ventasDelDia.length === 1 ? "venta" : "ventas"} el {fecha}. Revisa que no sea la misma.
          </p>
          <ul className="mt-1 list-disc pl-5">
            {ventasDelDia.map((v) => (
              <li key={v.id}>
                <span>{v.folio}</span> · {v.repartidor ?? "Administración"} ·{" "}
                {formatearPesos(v.montoCentavos)} · {ETIQUETA_ORIGEN[v.origen]}
              </li>
            ))}
          </ul>
        </Aviso>
      )}

      {cliente && (
        <TablaProductosVenta
          filas={filas}
          captura={captura}
          onCambio={(id, campo, valor) => setCaptura((actual) => conCaptura(actual, id, campo, valor))}
          disabled={enviando}
        />
      )}

      <p className="text-right text-base font-semibold">Total: {formatearPesos(totalCentavos)}</p>

      <CamposCondicionesVenta
        valores={condiciones}
        onCambio={(cambio) => setCondiciones((actual) => ({ ...actual, ...cambio }))}
        disabled={enviando}
      />

      {mensajeError && <Aviso tono="error">{mensajeError}</Aviso>}

      {cargandoSesion ? null : puedeRegistrar ? (
        <div>
          <Button type="submit" disabled={enviando}>
            {enviando ? "Grabando…" : "Grabar"}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          No tienes permiso para registrar ventas.
        </p>
      )}
    </form>
  );

  if (incrustada) {
    return (
      <div className="flex flex-col gap-6">
        {resultado && (
          <Aviso tono="exito">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">Venta registrada</p>
                <p>
                  Folio <span>{resultado.folio}</span> ·{" "}
                  {formatearPesos(resultado.montoCentavos)} · {ETIQUETA_STATUS[resultado.status]}. Si hay nota de
                  papel, anota el folio en ella.
                </p>
              </div>
              {onVerEnNotas && (
                <Button type="button" variant="outline" onClick={() => onVerEnNotas(resultado.folio)}>
                  Ver en Notas
                </Button>
              )}
            </div>
          </Aviso>
        )}
        <FilaDia id="fecha" fecha={fecha} hoy={hoyEnTijuana()} onFecha={setFecha} disabled={enviando} />
        <CajaCaptura titulo="Registrar venta">{formulario}</CajaCaptura>
      </div>
    );
  }

  return (
    <Pantalla>
      <EncabezadoPantalla titulo="Registrar venta" descripcion={DESCRIPCION} />
      {formulario}
    </Pantalla>
  );
}
