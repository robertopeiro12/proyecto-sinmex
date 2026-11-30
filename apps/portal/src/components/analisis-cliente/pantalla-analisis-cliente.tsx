"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Aviso } from "@/components/ui/aviso";
import { EncabezadoPantalla, Pantalla } from "@/components/ui/encabezado-pantalla";
import { EstadoPantalla } from "@/components/ui/estado-pantalla";
import { FiltroFechas } from "@/components/ui/filtro-fechas";
import { Monto } from "@/components/ui/monto";
import { CajaTabla, FilaTotal, FilaVacia, Tabla, Td, TdMonto, Th } from "@/components/ui/tabla";
import { BuscadorCliente } from "@/components/ventas/buscador-cliente";
import { leerAnalisisCliente, type AnalisisCliente, type Cantidades, type DeudaAnalisis } from "@/lib/analisis-cliente";
import { mensajeDe } from "@/lib/api";
import { listarClientes, type ClienteResumen } from "@/lib/clientes";
import { primerDiaDelMes, type RangoFechas } from "@/lib/fechas";
import { formatearFecha, plural } from "@/lib/formato";
import { hoyEnTijuana } from "@/lib/ventas";
import { cn } from "@/lib/utils";

const TITULO = "Análisis de Cliente";
const DESCRIPCION = "Lo que compra un cliente, su merma, sus promociones y lo que debe.";

const numero = (n: number) => n.toLocaleString("es-MX");
const unDecimal = (n: number) => n.toLocaleString("es-MX", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * Información → Análisis de Cliente (spec 2026-11-30): no consulta nada hasta elegir cliente y picar
 * Mostrar. La sucursal es la del menú; la página la monta con `key={sucursal}`.
 */
export function PantallaAnalisisCliente({ sucursal }: { sucursal: string | null }) {
  const { usuario, puede, cargando: cargandoSesion } = useAuth();
  const permitido = puede("analisis_cliente.ver");
  const codigo = usuario?.sucursal?.codigo ?? (sucursal && sucursal.toLowerCase() !== "todas" ? sucursal.toUpperCase() : "todas");
  const listo = !cargandoSesion && permitido;

  const [clientes, setClientes] = useState<ClienteResumen[]>([]);
  const [cliente, setCliente] = useState<ClienteResumen | null>(null);
  const [rango, setRango] = useState<RangoFechas>(() => {
    const hoy = hoyEnTijuana();
    return { desde: primerDiaDelMes(hoy), hasta: hoy };
  });
  const [datos, setDatos] = useState<AnalisisCliente | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorClientes, setErrorClientes] = useState<string | null>(null);
  const ultima = useRef(0);

  useEffect(() => {
    if (!listo) return;
    let vigente = true;
    listarClientes(codigo, "cliente").then(
      (c) => vigente && setClientes(c),
      () => vigente && setErrorClientes("No se pudieron cargar los clientes."),
    );
    return () => {
      vigente = false;
    };
  }, [codigo, listo]);

  if (cargandoSesion) return <EstadoPantalla titulo={TITULO} tipo="cargando" />;
  if (!permitido) return <EstadoPantalla titulo={TITULO} tipo="sin-permiso" />;

  function elegir(c: ClienteResumen | null) {
    // Lo de otro cliente no se queda a la vista, ni una consulta suya que venga en camino.
    ultima.current++;
    setCliente(c);
    setDatos(null);
    setError(null);
    setCargando(false);
  }

  async function mostrar(r: RangoFechas) {
    if (!cliente) return;
    // "Esta semana" y "Este mes" terminan en un día futuro: se recorta a hoy.
    const hoy = hoyEnTijuana();
    const recortado = { ...r, hasta: r.hasta > hoy ? hoy : r.hasta };
    setRango(recortado);
    const esta = ++ultima.current;
    setCargando(true);
    setError(null);
    try {
      const d = await leerAnalisisCliente(cliente.id, recortado.desde, recortado.hasta);
      if (esta === ultima.current) setDatos(d);
    } catch (err) {
      if (esta !== ultima.current) return;
      setDatos(null);
      setError(mensajeDe(err, "No se pudo cargar el análisis."));
    } finally {
      if (esta === ultima.current) setCargando(false);
    }
  }

  return (
    <Pantalla>
      <EncabezadoPantalla titulo={TITULO} descripcion={DESCRIPCION} />
      <FiltroFechas
        id="analisis"
        desde={rango.desde}
        hasta={rango.hasta}
        onCambio={setRango}
        onMostrar={(r) => void mostrar(r)}
        deshabilitado={!cliente || cargando}
      >
        <div className="flex flex-col gap-1.5">
          <span aria-hidden className="text-[13px] font-semibold">
            Cliente
          </span>
          <BuscadorCliente
            variante="campo"
            className="w-72"
            clientes={clientes}
            cliente={cliente}
            onElegir={elegir}
            onQuitar={() => elegir(null)}
            etiquetaQuitar="Quitar el cliente"
          />
        </div>
      </FiltroFechas>
      {errorClientes && <Aviso tono="error">{errorClientes}</Aviso>}
      {error && <Aviso tono="error">{error}</Aviso>}
      {datos ? (
        <div className={cn("flex flex-col gap-7", cargando && "opacity-60")}>
          <Analisis datos={datos} conSucursal={codigo === "todas"} />
        </div>
      ) : cargando ? (
        <EstadoPantalla tipo="cargando" />
      ) : (
        !error && (
          <p className="rounded-[10px] border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
            {cliente ? "Pica Mostrar para ver su análisis." : "Elige un cliente."}
          </p>
        )
      )}
    </Pantalla>
  );
}

function Analisis({ datos, conSucursal }: { datos: AnalisisCliente; conSucursal: boolean }) {
  const { cliente, deuda } = datos;
  return (
    <>
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-xl font-bold">{cliente.nombre}</h2>
        <p className="text-sm text-muted-foreground">
          {conSucursal && `${cliente.sucursalCodigo} · `}
          {cliente.diasCredito ? `Crédito ${cliente.diasCredito} días` : "Contado"}
          {` · del ${formatearFecha(datos.desde)} al ${formatearFecha(datos.hasta)}`}
        </p>
      </header>

      <Cifras titulo="Resumen" columnas="grid-cols-4">
        <Cifra titulo="Importe vendido">
          <Monto centavos={datos.total.importeCentavos} />
        </Cifra>
        <Cifra titulo="Promedio por visita" detalle={datos.compras > 0 ? `en ${plural(datos.compras, "día que compró", "días que compró")}` : undefined}>
          {datos.promedioImporteCentavos === null ? "—" : <Monto centavos={datos.promedioImporteCentavos} />}
        </Cifra>
        <Cifra titulo="Eficiencia (visita / venta)" detalle={`Compró ${datos.compras} de ${plural(datos.visitas, "visita", "visitas")}`}>
          {datos.eficiencia === null ? "—" : `${datos.eficiencia}%`}
        </Cifra>
        <Cifra
          titulo="Importe promoción"
          detalle={datos.promocionSinPrecio > 0 ? `${plural(datos.promocionSinPrecio, "pieza", "piezas")} sin precio` : undefined}
        >
          <Monto centavos={datos.total.importePromocionCentavos} />
        </Cifra>
      </Cifras>

      <Cifras titulo={`Deuda al ${formatearFecha(datos.hasta)}`} columnas="grid-cols-3">
        <CifraDeuda titulo="Deuda total" deuda={deuda.total} />
        <CifraDeuda titulo="Sin vencer" deuda={deuda.sinVencer} />
        <CifraDeuda titulo="Vencida" deuda={deuda.vencida} alerta />
      </Cifras>

      <section className="flex flex-col gap-3">
        <h3 className="text-base font-semibold">Por presentación</h3>
        <TablaPresentaciones datos={datos} />
      </section>
    </>
  );
}

/** Una tira de cifras con su título, como la del Flujo diario. */
function Cifras({ titulo, columnas, children }: { titulo: string; columnas: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-base font-semibold">{titulo}</h3>
      <dl aria-label={titulo} className={cn("grid overflow-hidden rounded-[10px] border", columnas)}>
        {children}
      </dl>
    </section>
  );
}

function Cifra({ titulo, detalle, children, alerta = false }: { titulo: string; detalle?: string; children: ReactNode; alerta?: boolean }) {
  return (
    <div className="border-r px-4 py-3 last:border-r-0">
      <dt className="mb-0.5 text-xs text-muted-foreground">{titulo}</dt>
      <dd className={cn("text-lg font-bold tabular-nums", alerta && "text-destructive")}>{children}</dd>
      {detalle && <dd className="mt-0.5 text-xs text-muted-foreground">{detalle}</dd>}
    </div>
  );
}

function CifraDeuda({ titulo, deuda, alerta = false }: { titulo: string; deuda: DeudaAnalisis; alerta?: boolean }) {
  return (
    <Cifra titulo={titulo} detalle={plural(deuda.notas, "nota", "notas")} alerta={alerta && deuda.montoCentavos > 0}>
      <Monto centavos={deuda.montoCentavos} />
    </Cifra>
  );
}

/** Un renglón por tamaño (en negrita, con % de merma y promedio) y debajo sus productos. */
function TablaPresentaciones({ datos }: { datos: AnalisisCliente }) {
  return (
    <CajaTabla>
      <Tabla aria-label="Por presentación" className="table-fixed min-w-[56rem]">
        <colgroup>
          <col />
          <col className="w-24" />
          <col className="w-32" />
          <col className="w-24" />
          <col className="w-24" />
          <col className="w-28" />
          <col className="w-32" />
          <col className="w-36" />
        </colgroup>
        <thead>
          <tr>
            <Th className="whitespace-normal">Producto</Th>
            <Th alinear="derecha" className="whitespace-normal">Ventas piezas</Th>
            <Th alinear="derecha" className="whitespace-normal">Importe vendido</Th>
            <Th alinear="derecha" className="whitespace-normal">Merma piezas</Th>
            <Th alinear="derecha" className="whitespace-normal">% Merma</Th>
            <Th alinear="derecha" className="whitespace-normal">Promoción piezas</Th>
            <Th alinear="derecha" className="whitespace-normal">Importe promoción</Th>
            <Th alinear="derecha" className="whitespace-normal">Promedio piezas por visita</Th>
          </tr>
        </thead>
        {datos.tamanos.length === 0 ? (
          <tbody>
            <FilaVacia columnas={8}>No hubo ventas, merma ni promoción en esas fechas.</FilaVacia>
          </tbody>
        ) : (
          datos.tamanos.map((t) => (
            <tbody key={t.volumen}>
              <tr className="bg-menu/50 font-semibold">
                <th scope="rowgroup" className="border-b px-3 py-2 text-left font-semibold">
                  {t.volumen}
                </th>
                <Celdas c={t} merma={t.porcentajeMerma === null ? "" : `${unDecimal(t.porcentajeMerma)}%`} />
                <Td alinear="derecha">{t.promedioPiezas === null ? "" : unDecimal(t.promedioPiezas)}</Td>
              </tr>
              {t.productos.map((p) => (
                <tr key={p.productoId}>
                  <Td className="truncate pl-8" title={p.producto}>
                    {p.producto}
                  </Td>
                  <Celdas c={p} merma="" tenue />
                  <Td />
                </tr>
              ))}
            </tbody>
          ))
        )}
        {datos.tamanos.length > 0 && (
          <tfoot>
            <FilaTotal>
              <Td>Total general</Td>
              <Celdas c={datos.total} merma="" />
              <Td />
            </FilaTotal>
          </tfoot>
        )}
      </Tabla>
    </CajaTabla>
  );
}

/** Las seis celdas comunes. `tenue`: en los productos, un cero va en gris para que resalte lo que sí hubo. */
function Celdas({ c, merma, tenue = false }: { c: Cantidades; merma: string; tenue?: boolean }) {
  const piezas = (n: number) => (
    <Td alinear="derecha" className={cn("whitespace-nowrap", tenue && n === 0 && "text-muted-foreground")}>
      {numero(n)}
    </Td>
  );
  const monto = (centavos: number) => (
    <TdMonto centavos={centavos} className={cn(tenue && centavos === 0 && "text-muted-foreground")} />
  );
  return (
    <>
      {piezas(c.piezas)}
      {monto(c.importeCentavos)}
      {piezas(c.merma)}
      <Td alinear="derecha">{merma}</Td>
      {piezas(c.promocion)}
      {monto(c.importePromocionCentavos)}
    </>
  );
}
