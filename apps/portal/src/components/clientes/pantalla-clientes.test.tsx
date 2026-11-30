import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useAuth } from "@/components/auth/auth-provider";
import { ErrorApi } from "@/lib/api";
import * as clientesLib from "@/lib/clientes";
import type { ClienteDetalle, ClienteResumen } from "@/lib/clientes";
import * as tiposNegocioLib from "@/lib/tipos-negocio";
import * as productosLib from "@/lib/productos";
import * as preciosLib from "@/lib/precios";
import * as sucursalesLib from "@/lib/sucursales";
import * as promocionesLib from "@/lib/promociones";
import { PantallaClientes } from "./pantalla-clientes";

// Mismo limite que pantalla-sucursales.test.tsx (T-65): se mockea la capa de
// red (lib/*.ts), no apiFetch. AuthProvider tambien se mockea porque su
// propia carga de sesion es un problema aparte de esta pantalla.
// next/navigation se mockea porque FiltroTipo (D7 del spec) usa
// useRouter/usePathname/useSearchParams, y jsdom no trae App Router.
vi.mock("@/lib/clientes");
vi.mock("@/lib/tipos-negocio");
vi.mock("@/lib/productos");
vi.mock("@/lib/precios");
vi.mock("@/lib/sucursales");
vi.mock("@/lib/promociones");
vi.mock("@/components/auth/auth-provider");
const paramsUrl = new URLSearchParams("tipo=prospecto");
const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
  usePathname: () => "/catalogo/clientes",
  useSearchParams: () => paramsUrl,
}));

const listarClientes = vi.mocked(clientesLib.listarClientes);
const obtenerCliente = vi.mocked(clientesLib.obtenerCliente);
const crearCliente = vi.mocked(clientesLib.crearCliente);
const editarCliente = vi.mocked(clientesLib.editarCliente);
const eliminarCliente = vi.mocked(clientesLib.eliminarCliente);
const convertirACliente = vi.mocked(clientesLib.convertirACliente);
const ubicarCliente = vi.mocked(clientesLib.ubicarCliente);
const usarAuthMock = vi.mocked(useAuth);

function mockAuth(puede: (clave: string) => boolean) {
  usarAuthMock.mockReturnValue({
    usuario: null,
    cargando: false,
    cerrarSesion: vi.fn(),
    puede,
  });
}

const RESUMEN: ClienteResumen = {
  id: "1",
  nombre: "Abarrotes Lupita",
  telefono: "664-000-0000",
  tipo: "cliente",
  tipoNegocio: null,
  sucursalCodigo: "TJ",
};

const PROSPECTO: ClienteResumen = {
  id: "2",
  nombre: "Tienda El Prospecto",
  telefono: "664-111-1111",
  tipo: "prospecto",
  tipoNegocio: null,
  sucursalCodigo: "TJ",
};

const DETALLE: ClienteDetalle = {
  id: "1",
  nombre: "Abarrotes Lupita",
  domicilio: "Calle Falsa 123",
  telefono: "664-000-0000",
  encargado: null,
  factura: false,
  tipo: "cliente",
  tipoNegocioId: null,
  listaPrecioId: "lista-1",
  pctComision: null,
  plazoCreditoDias: null,
  lat: null,
  lng: null,
  ubicacionOrigen: null,
  comentarios: null,
  sucursalId: "suc-1",
  sucursalCodigo: "TJ",
  // T-40: sin foto. El caso con foto lo cubre foto-prospecto.test.tsx, que es
  // donde vive la regla de "sin foto no se dibuja hueco".
  tieneFoto: false,
  fotoSubidaEn: null,
  overridesPrecio: [],
  primeraVentaEn: null,
};

describe("PantallaClientes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(tiposNegocioLib.listarTiposNegocio).mockResolvedValue([]);
    vi.mocked(productosLib.listarProductos).mockResolvedValue([]);
    vi.mocked(preciosLib.listarListasPrecio).mockResolvedValue([
      { id: "lista-1", nombre: "Lista 1" },
    ]);
    vi.mocked(sucursalesLib.listarSucursales).mockResolvedValue([]);
    vi.mocked(promocionesLib.listarPromociones).mockResolvedValue([]);
  });

  it("muestra los clientes cargados y permite dar de alta cuando el usuario puede gestionar", async () => {
    mockAuth(() => true);
    listarClientes.mockResolvedValue([RESUMEN]);

    render(<PantallaClientes sucursal={null} tipo="todos" />);

    expect(await screen.findByText("Abarrotes Lupita")).toBeInTheDocument();
    expect(screen.getByText("664-000-0000")).toBeInTheDocument();
    expect(screen.getByText("Cliente")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nuevo cliente" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Editar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Eliminar" })).toBeInTheDocument();
  });

  it("la lista muestra encabezado con descripción y el filtro", async () => {
    mockAuth(() => true);
    listarClientes.mockResolvedValue([RESUMEN]);

    render(<PantallaClientes sucursal={null} tipo="todos" />);
    await screen.findByText("Abarrotes Lupita");

    expect(screen.getByRole("heading", { level: 1, name: "Clientes/Prospectos" })).toBeInTheDocument();
    expect(
      screen.getByText("Los clientes y prospectos de la sucursal: datos, ubicación, precios y promociones."),
    ).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Filtrar por tipo" })).toBeInTheDocument();
  });

  it("Nuevo cliente cambia la lista por el formulario y ← Volver a clientes regresa", async () => {
    const usuario = userEvent.setup();
    mockAuth(() => true);
    listarClientes.mockResolvedValue([RESUMEN]);

    render(<PantallaClientes sucursal={null} tipo="todos" />);
    await screen.findByText("Abarrotes Lupita");

    await usuario.click(screen.getByRole("button", { name: "Nuevo cliente" }));
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Nuevo cliente" })).toBeInTheDocument();

    await usuario.click(screen.getByRole("button", { name: "← Volver a clientes" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(crearCliente).not.toHaveBeenCalled();
    // El filtro de tipo vive en la URL: volver no la toca (no navega).
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("oculta el alta, la edicion y la baja cuando el usuario no puede gestionar", async () => {
    mockAuth(() => false);
    listarClientes.mockResolvedValue([RESUMEN]);

    render(<PantallaClientes sucursal={null} tipo="todos" />);
    await screen.findByText("Abarrotes Lupita");

    expect(screen.queryByRole("button", { name: "Nuevo cliente" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Eliminar" })).not.toBeInTheDocument();
  });

  it("muestra el mensaje de error cuando la carga falla", async () => {
    mockAuth(() => true);
    listarClientes.mockRejectedValue(new Error("red caida"));

    render(<PantallaClientes sucursal={null} tipo="todos" />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se pudieron cargar los clientes.",
    );
  });

  it("da de alta un cliente nuevo y recarga la lista", async () => {
    const usuario = userEvent.setup();
    mockAuth(() => true);
    listarClientes.mockResolvedValueOnce([]);
    crearCliente.mockResolvedValue(DETALLE);
    listarClientes.mockResolvedValueOnce([RESUMEN]);

    render(<PantallaClientes sucursal={null} tipo="todos" />);
    await screen.findByText("No hay clientes que mostrar.");

    await usuario.click(screen.getByRole("button", { name: "Nuevo cliente" }));
    await usuario.type(screen.getByLabelText("Nombre"), "Abarrotes Lupita");
    await usuario.type(screen.getByLabelText("Domicilio / referencia"), "Calle Falsa 123");
    await usuario.type(screen.getByLabelText("Teléfono"), "664-000-0000");
    await usuario.type(screen.getByLabelText("Encargado"), "Lupita");
    await usuario.selectOptions(screen.getByLabelText("Lista de precios"), "lista-1");
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(crearCliente).toHaveBeenCalled());
    const payload = crearCliente.mock.calls[0][0];
    expect(payload.nombre).toBe("Abarrotes Lupita");
    expect(payload.listaPrecioId).toBe("lista-1");
    expect(payload.overridesPrecio).toEqual([]);
    expect(payload.plazoCreditoDias).toBe(7);
    expect(payload).not.toHaveProperty("promocion");
    expect(payload).not.toHaveProperty("productosPromocion");

    expect(await screen.findByText("Abarrotes Lupita")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Nuevo cliente" })).not.toBeInTheDocument();
  });

  it("el alta abre con 7 días de crédito; borrarlos lo deja de contado; editar no los pone", async () => {
    const usuario = userEvent.setup();
    mockAuth(() => true);
    listarClientes.mockResolvedValue([RESUMEN]);
    obtenerCliente.mockResolvedValue({ ...DETALLE, plazoCreditoDias: null });
    crearCliente.mockResolvedValue(DETALLE);

    render(<PantallaClientes sucursal={null} tipo="todos" />);
    await usuario.click(await screen.findByRole("button", { name: "Editar" }));
    expect(await screen.findByLabelText(/Plazo de crédito/)).toHaveValue(null);
    await usuario.click(screen.getByRole("button", { name: /Volver a clientes/ }));

    await usuario.click(await screen.findByRole("button", { name: "Nuevo cliente" }));
    const plazo = screen.getByLabelText(/Plazo de crédito/);
    expect(plazo).toHaveValue(7);
    await usuario.clear(plazo);
    await usuario.type(screen.getByLabelText("Nombre"), "Contado");
    await usuario.type(screen.getByLabelText("Domicilio / referencia"), "Calle 1");
    await usuario.type(screen.getByLabelText("Teléfono"), "664");
    await usuario.type(screen.getByLabelText("Encargado"), "Ana");
    await usuario.selectOptions(screen.getByLabelText("Lista de precios"), "lista-1");
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(crearCliente).toHaveBeenCalled());
    expect(crearCliente.mock.calls[0][0].plazoCreditoDias).toBeUndefined();
  });

  it("alta: el campo Encargado es obligatorio", async () => {
    const usuario = userEvent.setup();
    mockAuth(() => true);
    listarClientes.mockResolvedValueOnce([]);

    render(<PantallaClientes sucursal={null} tipo="todos" />);
    await screen.findByText("No hay clientes que mostrar.");

    await usuario.click(screen.getByRole("button", { name: "Nuevo cliente" }));
    expect(screen.getByLabelText("Encargado")).toBeRequired();
  });

  it("edita un cliente existente precargando su detalle completo", async () => {
    const usuario = userEvent.setup();
    mockAuth(() => true);
    listarClientes.mockResolvedValueOnce([RESUMEN]);
    obtenerCliente.mockResolvedValue(DETALLE);
    editarCliente.mockResolvedValue({ ...DETALLE, nombre: "Abarrotes Lupita 2" });
    listarClientes.mockResolvedValueOnce([
      { ...RESUMEN, nombre: "Abarrotes Lupita 2" },
    ]);

    render(<PantallaClientes sucursal={null} tipo="todos" />);
    await screen.findByText("Abarrotes Lupita");

    await usuario.click(screen.getByRole("button", { name: "Editar" }));
    await waitFor(() => expect(obtenerCliente).toHaveBeenCalledWith("1"));

    const campoNombre = (await screen.findByLabelText("Nombre")) as HTMLInputElement;
    expect(campoNombre.value).toBe("Abarrotes Lupita");

    await usuario.clear(campoNombre);
    await usuario.type(campoNombre, "Abarrotes Lupita 2");
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(editarCliente).toHaveBeenCalledWith("1", expect.anything()));
    expect(await screen.findByText("Abarrotes Lupita 2")).toBeInTheDocument();
  });

  it("edicion: Encargado es obligatorio si el cliente ya lo tiene", async () => {
    const usuario = userEvent.setup();
    mockAuth(() => true);
    listarClientes.mockResolvedValueOnce([RESUMEN]);
    obtenerCliente.mockResolvedValue({ ...DETALLE, encargado: "Lupita" });

    render(<PantallaClientes sucursal={null} tipo="todos" />);
    await screen.findByText("Abarrotes Lupita");

    await usuario.click(screen.getByRole("button", { name: "Editar" }));
    await waitFor(() => expect(obtenerCliente).toHaveBeenCalledWith("1"));
    expect(await screen.findByLabelText("Encargado")).toBeRequired();
  });

  it("edicion: Encargado no es obligatorio en un cliente heredado sin encargado", async () => {
    const usuario = userEvent.setup();
    mockAuth(() => true);
    listarClientes.mockResolvedValueOnce([RESUMEN]);
    obtenerCliente.mockResolvedValue({ ...DETALLE, encargado: null });

    render(<PantallaClientes sucursal={null} tipo="todos" />);
    await screen.findByText("Abarrotes Lupita");

    await usuario.click(screen.getByRole("button", { name: "Editar" }));
    await waitFor(() => expect(obtenerCliente).toHaveBeenCalledWith("1"));
    expect(await screen.findByLabelText("Encargado")).not.toBeRequired();
  });

  it("al editar un cliente se ve el bloque Promociones de este cliente y ya no el enum; al dar de alta no", async () => {
    const usuario = userEvent.setup();
    mockAuth(() => true);
    listarClientes.mockResolvedValue([RESUMEN]);
    obtenerCliente.mockResolvedValue(DETALLE);

    render(<PantallaClientes sucursal={null} tipo="todos" />);
    await screen.findByText("Abarrotes Lupita");

    await usuario.click(screen.getByRole("button", { name: "Nuevo cliente" }));
    await screen.findByLabelText("Lista de precios");
    expect(screen.queryByText("Promociones de este cliente")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Promoción")).not.toBeInTheDocument();
    await usuario.click(screen.getByRole("button", { name: "Cancelar" }));

    await usuario.click(screen.getByRole("button", { name: "Editar" }));
    expect(await screen.findByText("Promociones de este cliente")).toBeInTheDocument();
    expect(promocionesLib.listarPromociones).toHaveBeenCalledWith({ clienteId: "1" });
    expect(screen.queryByLabelText("Promoción")).not.toBeInTheDocument();
    expect(screen.queryByText("Productos Jawa con promoción")).not.toBeInTheDocument();
  });

  it("da de baja un cliente tras confirmar, y recarga la lista", async () => {
    const usuario = userEvent.setup();
    mockAuth(() => true);
    listarClientes.mockResolvedValueOnce([RESUMEN]);
    eliminarCliente.mockResolvedValue(undefined);
    listarClientes.mockResolvedValueOnce([]);

    render(<PantallaClientes sucursal={null} tipo="todos" />);
    await screen.findByText("Abarrotes Lupita");

    await usuario.click(screen.getByRole("button", { name: "Eliminar" }));
    const ventana = screen.getByRole("alertdialog", { name: '¿Dar de baja a "Abarrotes Lupita"?' });
    expect(ventana).toHaveTextContent("Se conserva su historial.");
    await usuario.click(within(ventana).getByRole("button", { name: "Dar de baja" }));

    await waitFor(() => expect(eliminarCliente).toHaveBeenCalledWith("1"));
    expect(await screen.findByText("No hay clientes que mostrar.")).toBeInTheDocument();
  });

  it("no llama a eliminarCliente si el usuario cancela la confirmacion", async () => {
    const usuario = userEvent.setup();
    mockAuth(() => true);
    listarClientes.mockResolvedValue([RESUMEN]);

    render(<PantallaClientes sucursal={null} tipo="todos" />);
    await screen.findByText("Abarrotes Lupita");

    await usuario.click(screen.getByRole("button", { name: "Eliminar" }));
    await usuario.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));

    expect(eliminarCliente).not.toHaveBeenCalled();
  });

  it('muestra "Convertir a Cliente" solo para prospectos', async () => {
    mockAuth(() => true);
    listarClientes.mockResolvedValue([RESUMEN, PROSPECTO]);

    render(<PantallaClientes sucursal={null} tipo="todos" />);
    await screen.findByText("Tienda El Prospecto");

    expect(
      screen.getAllByRole("button", { name: "Convertir a Cliente" }),
    ).toHaveLength(1);
  });

  it("convierte un prospecto en cliente tras confirmar, y recarga la lista", async () => {
    const usuario = userEvent.setup();
    mockAuth(() => true);
    listarClientes.mockResolvedValueOnce([PROSPECTO]);
    convertirACliente.mockResolvedValue({ ...DETALLE, id: "2", tipo: "cliente" });
    listarClientes.mockResolvedValueOnce([
      { ...PROSPECTO, tipo: "cliente" },
    ]);

    render(<PantallaClientes sucursal={null} tipo="todos" />);
    await screen.findByText("Tienda El Prospecto");

    await usuario.click(screen.getByRole("button", { name: "Convertir a Cliente" }));
    const ventana = screen.getByRole("alertdialog", { name: '¿Convertir a "Tienda El Prospecto" en Cliente?' });
    expect(ventana).toHaveTextContent("No se puede deshacer.");
    await usuario.click(within(ventana).getByRole("button", { name: "Convertir en cliente" }));

    await waitFor(() => expect(convertirACliente).toHaveBeenCalledWith("2"));
    expect(
      screen.queryByRole("button", { name: "Convertir a Cliente" }),
    ).not.toBeInTheDocument();
  });

  it("muestra el mensaje del servidor cuando no se puede convertir (T-70: falta el encargado)", async () => {
    const usuario = userEvent.setup();
    mockAuth(() => true);
    listarClientes.mockResolvedValue([PROSPECTO]);
    convertirACliente.mockRejectedValue(
      new ErrorApi(
        "fallo",
        409,
        "Antes de convertir este prospecto en cliente hay que capturarle el encargado.",
      ),
    );

    render(<PantallaClientes sucursal={null} tipo="todos" />);
    await screen.findByText("Tienda El Prospecto");
    await usuario.click(screen.getByRole("button", { name: "Convertir a Cliente" }));
    await usuario.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Convertir en cliente" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "hay que capturarle el encargado",
    );
  });

  it("no llama a convertirACliente si el usuario cancela la confirmacion", async () => {
    const usuario = userEvent.setup();
    mockAuth(() => true);
    listarClientes.mockResolvedValue([PROSPECTO]);

    render(<PantallaClientes sucursal={null} tipo="todos" />);
    await screen.findByText("Tienda El Prospecto");

    await usuario.click(screen.getByRole("button", { name: "Convertir a Cliente" }));
    await usuario.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));

    expect(convertirACliente).not.toHaveBeenCalled();
  });
});

describe("PantallaClientes · ubicación (T-72, D6)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(tiposNegocioLib.listarTiposNegocio).mockResolvedValue([]);
    vi.mocked(productosLib.listarProductos).mockResolvedValue([]);
    vi.mocked(preciosLib.listarListasPrecio).mockResolvedValue([
      { id: "lista-1", nombre: "Lista 1" },
    ]);
    vi.mocked(sucursalesLib.listarSucursales).mockResolvedValue([]);
    vi.mocked(promocionesLib.listarPromociones).mockResolvedValue([]);
  });

  /** Abre la edición del cliente con este detalle y espera al formulario. */
  async function abrirEdicion(detalle: ClienteDetalle) {
    const usuario = userEvent.setup();
    mockAuth(() => true);
    listarClientes.mockResolvedValue([RESUMEN]);
    obtenerCliente.mockResolvedValue(detalle);
    render(<PantallaClientes sucursal={null} tipo="todos" />);
    await screen.findByText("Abarrotes Lupita");
    await usuario.click(screen.getByRole("button", { name: "Editar" }));
    await screen.findByLabelText(/^Latitud/);
    return usuario;
  }

  const UBICAR = { name: "Ubicar con la dirección" };

  it.each<[NonNullable<ClienteDetalle["ubicacionOrigen"]>, string]>([
    ["gps", "GPS de la tablet"],
    ["geocodificada", "Ubicada por Google"],
    ["manual", "Capturada a mano"],
  ])("con origen %s dice «%s» y no ofrece ubicar", async (origen, texto) => {
    await abrirEdicion({ ...DETALLE, lat: 32.5251, lng: -117.0213, ubicacionOrigen: origen });
    expect(screen.getByText(`Origen de la ubicación: ${texto}`)).toBeInTheDocument();
    expect(screen.queryByRole("button", UBICAR)).not.toBeInTheDocument();
  });

  it("sin coordenada y con domicilio: «Sin ubicación», y el botón pinta la coordenada de Google", async () => {
    ubicarCliente.mockResolvedValue({ lat: 32.5251, lng: -117.0213, ubicacionOrigen: "geocodificada" });
    const usuario = await abrirEdicion(DETALLE);
    expect(screen.getByText("Origen de la ubicación: Sin ubicación")).toBeInTheDocument();

    await usuario.click(screen.getByRole("button", UBICAR));

    expect(await screen.findByText("Origen de la ubicación: Ubicada por Google")).toBeInTheDocument();
    expect(ubicarCliente).toHaveBeenCalledWith("1");
    expect((screen.getByLabelText(/^Latitud/) as HTMLInputElement).value).toBe("32.5251");
    expect((screen.getByLabelText(/^Longitud/) as HTMLInputElement).value).toBe("-117.0213");
    expect(screen.queryByRole("button", UBICAR)).not.toBeInTheDocument();
  });

  it.each([
    [409, "El cliente no tiene domicilio."],
    [409, "Ya tiene ubicación; bórrala primero para volver a ubicarlo."],
    [409, "Google solo encontró la colonia o la ciudad: agrega calle y número."],
    [409, "Google no encontró esa dirección."],
    [409, "Falta configurar la clave de Google en el servidor."],
    [502, "Google no respondió; intenta en un momento."],
  ])("un %i pinta «%s» y deja la ubicación vacía", async (status, motivo) => {
    ubicarCliente.mockRejectedValue(new ErrorApi("Error de la API", status, motivo));
    const usuario = await abrirEdicion(DETALLE);

    await usuario.click(screen.getByRole("button", UBICAR));

    expect(await screen.findByText(motivo)).toBeInTheDocument();
    expect((screen.getByLabelText(/^Latitud/) as HTMLInputElement).value).toBe("");
    expect(screen.getByRole("button", UBICAR)).toBeEnabled();
  });

  it("mientras espera a Google el botón dice «Ubicando…» y no se puede repetir", async () => {
    let responder: (r: clientesLib.UbicacionGeocodificada) => void = () => {};
    ubicarCliente.mockReturnValue(
      new Promise((resolver) => {
        responder = resolver;
      }),
    );
    const usuario = await abrirEdicion(DETALLE);

    await usuario.click(screen.getByRole("button", UBICAR));

    expect(screen.getByRole("button", { name: "Ubicando…" })).toBeDisabled();
    responder({ lat: 32.5251, lng: -117.0213, ubicacionOrigen: "geocodificada" });
    expect(await screen.findByText("Origen de la ubicación: Ubicada por Google")).toBeInTheDocument();
  });

  it("con el domicilio cambiado y sin guardar, «Ubicar» se deshabilita y pide guardarlo", async () => {
    const usuario = await abrirEdicion(DETALLE);
    const domicilio = screen.getByLabelText("Domicilio / referencia");

    await usuario.type(domicilio, " interior 4");

    expect(screen.getByRole("button", UBICAR)).toBeDisabled();
    expect(screen.getByText("Guarda el domicilio antes de ubicarlo.")).toBeInTheDocument();

    await usuario.clear(domicilio);
    await usuario.type(domicilio, "Calle Falsa 123");
    expect(screen.getByRole("button", UBICAR)).toBeEnabled();
    expect(screen.queryByText("Guarda el domicilio antes de ubicarlo.")).not.toBeInTheDocument();
  });

  it("guardar sin tocar la coordenada no la manda (no borra la que Google puso mientras)", async () => {
    editarCliente.mockResolvedValue(DETALLE);
    const usuario = await abrirEdicion(DETALLE);

    await usuario.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(editarCliente).toHaveBeenCalledTimes(1));
    const datos = editarCliente.mock.calls[0][1];
    expect(datos).not.toHaveProperty("lat");
    expect(datos).not.toHaveProperty("lng");
  });

  it("vaciar una coordenada guardada manda null para borrarla", async () => {
    editarCliente.mockResolvedValue(DETALLE);
    const usuario = await abrirEdicion({
      ...DETALLE,
      lat: 32.5251,
      lng: -117.0213,
      ubicacionOrigen: "geocodificada",
    });

    await usuario.clear(screen.getByLabelText(/^Latitud/));
    await usuario.clear(screen.getByLabelText(/^Longitud/));
    await usuario.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(editarCliente).toHaveBeenCalledTimes(1));
    expect(editarCliente.mock.calls[0][1]).toMatchObject({ lat: null, lng: null });
  });

  it("un prospecto sin domicilio no ofrece ubicar", async () => {
    await abrirEdicion({ ...DETALLE, tipo: "prospecto", domicilio: null, listaPrecioId: null });
    expect(screen.queryByRole("button", UBICAR)).not.toBeInTheDocument();
  });

  it("cambiar a mano una coordenada de Google la marca «Capturada a mano»", async () => {
    const usuario = await abrirEdicion({
      ...DETALLE,
      lat: 32.5251,
      lng: -117.0213,
      ubicacionOrigen: "geocodificada",
    });
    const latitud = screen.getByLabelText(/^Latitud/);
    await usuario.clear(latitud);
    await usuario.type(latitud, "32.53");
    expect(screen.getByText("Origen de la ubicación: Capturada a mano")).toBeInTheDocument();
  });
});
