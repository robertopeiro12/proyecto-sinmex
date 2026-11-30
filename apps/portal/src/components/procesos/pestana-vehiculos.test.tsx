import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useAuth } from "@/components/auth/auth-provider";
import { ErrorApi } from "@/lib/api";
import * as clientesLib from "@/lib/clientes";
import * as lib from "@/lib/procesos-vehiculos";
import * as vehiculosLib from "@/lib/vehiculos";
import * as vendedoresLib from "@/lib/vendedores";
import { hoyEnTijuana } from "@/lib/ventas";
import { PantallaProcesos } from "./pantalla-procesos";

vi.mock("@/components/auth/auth-provider");
vi.mock("@/lib/procesos-vehiculos", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/procesos-vehiculos")>();
  return {
    ...real,
    listarKilometrajes: vi.fn(),
    listarMantenimientos: vi.fn(),
    ultimoKm: vi.fn(),
    guardarKilometraje: vi.fn(),
    guardarMantenimiento: vi.fn(),
    eliminarRegistroVehiculo: vi.fn(),
  };
});
vi.mock("@/lib/clientes", () => ({ listarClientes: vi.fn(), obtenerCliente: vi.fn() }));
vi.mock("@/lib/vendedores", () => ({ listarVendedores: vi.fn() }));
vi.mock("@/lib/procesos", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/procesos")>();
  return { ...real, resumenCliente: vi.fn().mockRejectedValue(new Error("no hace falta")) };
});
vi.mock("@/lib/vehiculos", () => ({ listarVehiculos: vi.fn() }));

const HOY = hoyEnTijuana();

const veh = (id: string, nombre: string, extra: Partial<vehiculosLib.Vehiculo> = {}): vehiculosLib.Vehiculo => ({
  id,
  nombre,
  placas: null,
  kmInicial: null,
  sucursalId: "s",
  sucursalCodigo: "TJ",
  activo: true,
  ...extra,
});

const KM: lib.RegistroKilometraje = {
  id: "k1",
  fecha: HOY,
  hora: "09:30",
  vehiculo: { id: "viejo", nombre: "Camión viejo" },
  vendedor: null,
  nombre: "Brayan Chofer",
  capturo: "Lupe",
  kmInicial: 100,
  kmFinal: 150.5,
};

function mockAuth(permisos: string[]) {
  vi.mocked(useAuth).mockReturnValue({
    usuario: {
      id: "u1",
      login: "lupe",
      nombre: "Lupe",
      perfil: { id: "p", nombre: "X" },
      sucursal: { id: "s", codigo: "TJ", nombre: "Tijuana" },
      permisos,
    },
    cargando: false,
    cerrarSesion: vi.fn(),
    puede: (c: string) => permisos.includes(c),
  } as unknown as ReturnType<typeof useAuth>);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockAuth(["proceso.kilometraje", "proceso.mantenimiento"]);
  vi.mocked(clientesLib.listarClientes).mockResolvedValue([]);
  vi.mocked(vendedoresLib.listarVendedores).mockResolvedValue([
    { id: "ven-1", nombre: "Ricardo", sucursalCodigo: "TJ", activo: true },
  ] as unknown as vendedoresLib.Vendedor[]);
  vi.mocked(vehiculosLib.listarVehiculos).mockResolvedValue([
    veh("isuzu", "Isuzu"),
    veh("viejo", "Camión viejo", { activo: false }),
    veh("mx", "De Mexicali", { sucursalCodigo: "MX" }),
  ]);
  vi.mocked(lib.listarKilometrajes).mockResolvedValue({ fecha: HOY, hoy: HOY, registros: [], nombres: ["Brayan Chofer"] });
  vi.mocked(lib.listarMantenimientos).mockResolvedValue({ fecha: HOY, hoy: HOY, registros: [], nombres: [] });
  vi.mocked(lib.ultimoKm).mockResolvedValue({ ultimo: { km: 1000, fecha: "2026-11-09", quien: "Ricardo" }, kmAlta: null });
  vi.mocked(lib.guardarKilometraje).mockResolvedValue(KM);
  vi.mocked(lib.eliminarRegistroVehiculo).mockResolvedValue(undefined);
});

async function abrir(pestana: "kilometraje" | "mantenimiento") {
  const user = userEvent.setup();
  render(<PantallaProcesos sucursal="TJ" pestanaInicial={pestana} />);
  await screen.findByText("No hay registros ese día.");
  return user;
}

describe("Procesos › Kilometraje", () => {
  it("cada pestaña sale con su permiso", async () => {
    mockAuth(["proceso.kilometraje"]);
    await abrir("kilometraje");
    expect(screen.getByRole("tab", { name: "Kilometraje" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Mantenimiento de Vehículos" })).not.toBeInTheDocument();
  });

  it("solo ofrece vehículos activos de la sucursal; muestra el último y manda el cuerpo exacto", async () => {
    const user = await abrir("kilometraje");
    const vehiculo = screen.getByLabelText("Vehículo");
    await within(vehiculo).findByRole("option", { name: "Isuzu" });
    expect(within(vehiculo).queryByRole("option", { name: "Camión viejo" })).not.toBeInTheDocument();
    expect(within(vehiculo).queryByRole("option", { name: "De Mexicali" })).not.toBeInTheDocument();
    const guardar = screen.getByRole("button", { name: "Guardar kilometraje" });
    expect(guardar).toBeDisabled();

    await user.selectOptions(vehiculo, "isuzu");
    expect(await screen.findByText("Último: 1,000 (lun 9 nov, Ricardo)")).toBeInTheDocument();
    expect(lib.ultimoKm).toHaveBeenCalledWith("isuzu", HOY, null);
    await user.selectOptions(screen.getByLabelText("Quién"), "n:Brayan Chofer");
    await user.type(screen.getByLabelText("Km inicial"), "999");
    await user.type(screen.getByLabelText("Km final"), "1,085.5");
    expect(screen.getByText(/no puede ser menor que el último kilometraje/)).toBeInTheDocument();
    expect(guardar).toBeDisabled();
    await user.clear(screen.getByLabelText("Km inicial"));
    await user.type(screen.getByLabelText("Km inicial"), "1,000");
    expect(screen.getByText("Recorridos: 85.5")).toBeInTheDocument();
    await user.click(guardar);
    expect(lib.guardarKilometraje).toHaveBeenCalledWith(null, "TJ", {
      fecha: HOY,
      vehiculoId: "isuzu",
      vendedorId: null,
      nombre: "Brayan Chofer",
      kmInicial: 1000,
      kmFinal: 1085.5,
    });
    await waitFor(() => expect(lib.listarKilometrajes).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("Km inicial")).toHaveValue("");
  });

  it("Otro nombre: si es un vendedor manda el vendedor", async () => {
    const user = await abrir("kilometraje");
    await within(screen.getByLabelText("Vehículo")).findByRole("option", { name: "Isuzu" });
    await user.selectOptions(screen.getByLabelText("Vehículo"), "isuzu");
    await user.selectOptions(screen.getByLabelText("Quién"), "Otro nombre…");
    await user.type(screen.getByLabelText("Nombre"), " ricardo ");
    await user.type(screen.getByLabelText("Km inicial"), "1000");
    await user.type(screen.getByLabelText("Km final"), "1000");
    await user.click(screen.getByRole("button", { name: "Guardar kilometraje" }));
    expect(vi.mocked(lib.guardarKilometraje).mock.calls[0][2]).toMatchObject({ vendedorId: "ven-1", nombre: null });
  });

  it("km final menor o mal escrito no deja guardar; sin registros enseña el del alta", async () => {
    vi.mocked(lib.ultimoKm).mockResolvedValue({ ultimo: null, kmAlta: 500 });
    const user = await abrir("kilometraje");
    await within(screen.getByLabelText("Vehículo")).findByRole("option", { name: "Isuzu" });
    await user.selectOptions(screen.getByLabelText("Vehículo"), "isuzu");
    expect(await screen.findByText("Sin registros; en su alta: 500")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Quién"), "v:ven-1");
    await user.type(screen.getByLabelText("Km inicial"), "10");
    await user.type(screen.getByLabelText("Km final"), "9");
    expect(screen.getByText("El km final no puede ser menor que el km inicial.")).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Km final"));
    await user.type(screen.getByLabelText("Km final"), "1x");
    expect(screen.getByText(/El kilometraje es un número/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar kilometraje" })).toBeDisabled();
  });

  it("el 400 del servidor se enseña y lo escrito se queda", async () => {
    vi.mocked(lib.guardarKilometraje).mockRejectedValue(new ErrorApi("x", 400, "El último kilometraje de Isuzu es 1,200"));
    const user = await abrir("kilometraje");
    await within(screen.getByLabelText("Vehículo")).findByRole("option", { name: "Isuzu" });
    await user.selectOptions(screen.getByLabelText("Vehículo"), "isuzu");
    await user.selectOptions(screen.getByLabelText("Quién"), "v:ven-1");
    await user.type(screen.getByLabelText("Km inicial"), "1000");
    await user.type(screen.getByLabelText("Km final"), "1100");
    await user.click(screen.getByRole("button", { name: "Guardar kilometraje" }));
    expect(await screen.findByText(/El último kilometraje de Isuzu es 1,200/)).toBeInTheDocument();
    expect(screen.getByLabelText("Km inicial")).toHaveValue("1000");
  });

  it("lista, corrige (con el vehículo desactivado que ya tenía) y elimina preguntando", async () => {
    vi.mocked(lib.listarKilometrajes).mockResolvedValue({ fecha: HOY, hoy: HOY, registros: [KM], nombres: ["Brayan Chofer"] });
    vi.mocked(lib.ultimoKm).mockResolvedValue({ ultimo: null, kmAlta: null });
    const user = userEvent.setup();
    render(<PantallaProcesos sucursal="TJ" pestanaInicial="kilometraje" />);
    const tabla = await screen.findByRole("table", { name: "Kilometrajes del día" });
    expect(within(tabla).getByText("150.5")).toBeInTheDocument();
    expect(within(tabla).getByText("50.5")).toBeInTheDocument();
    await user.click(within(tabla).getByRole("button", { name: "Editar" }));
    expect(screen.getByText("Corrigiendo el registro de las 09:30 (Camión viejo).")).toBeInTheDocument();
    expect(screen.getByLabelText("Vehículo")).toHaveValue("viejo");
    expect(screen.getByLabelText("Quién")).toHaveValue("n:Brayan Chofer");
    await user.clear(screen.getByLabelText("Km final"));
    await user.type(screen.getByLabelText("Km final"), "160");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(lib.guardarKilometraje).toHaveBeenCalledWith("k1", "TJ", expect.objectContaining({ vehiculoId: "viejo", kmFinal: 160 }));
    await user.click(within(await screen.findByRole("table")).getByRole("button", { name: "Eliminar" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Eliminar" }));
    expect(lib.eliminarRegistroVehiculo).toHaveBeenCalledWith("kilometraje", "k1");
  });

  it("cambiar de cliente no toca lo escrito (no es de un cliente)", async () => {
    vi.mocked(clientesLib.listarClientes).mockResolvedValue([
      { id: "c1", nombre: "Tacos", telefono: "1", tipo: "cliente", tipoNegocio: null, sucursalCodigo: "TJ" },
    ] as unknown as clientesLib.ClienteResumen[]);
    const user = await abrir("kilometraje");
    await user.type(screen.getByLabelText("Km inicial"), "5");
    await user.type(screen.getByPlaceholderText("Escribe el nombre del cliente"), "Tac");
    await user.click(await screen.findByText("Tacos"));
    expect(screen.queryByText("¿Descartar lo que escribiste?")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Km inicial")).toHaveValue("5");
    await user.click(screen.getByRole("tab", { name: "Mantenimiento de Vehículos" }));
    expect(await screen.findByText("¿Descartar lo que escribiste?")).toBeInTheDocument();
  });

  it("el nombre elegido sigue a la vista aunque la lista recargada ya no lo traiga", async () => {
    vi.mocked(lib.listarKilometrajes)
      .mockResolvedValueOnce({ fecha: HOY, hoy: HOY, registros: [KM], nombres: ["Brayan Chofer"] })
      .mockResolvedValue({ fecha: HOY, hoy: HOY, registros: [], nombres: [] });
    const user = userEvent.setup();
    render(<PantallaProcesos sucursal="TJ" pestanaInicial="kilometraje" />);
    const tabla = await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Quién"), "n:Brayan Chofer");
    await user.click(within(tabla).getByRole("button", { name: "Eliminar" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Eliminar" }));
    await screen.findByText("No hay registros ese día.");
    expect(screen.getByLabelText("Quién")).toHaveValue("n:Brayan Chofer");
  });

  it("cambiar de pestaña con algo escrito pregunta", async () => {
    const user = await abrir("kilometraje");
    await user.type(screen.getByLabelText("Km inicial"), "5");
    await user.click(screen.getByRole("tab", { name: "Mantenimiento de Vehículos" }));
    expect(await screen.findByText("¿Descartar lo que escribiste?")).toBeInTheDocument();
  });
});

describe("Procesos › Mantenimiento de Vehículos", () => {
  it("manda fecha, vehículo, quién y comentario; no pide el último km", async () => {
    vi.mocked(lib.guardarMantenimiento).mockResolvedValue({} as lib.RegistroMantenimiento);
    const user = await abrir("mantenimiento");
    await within(screen.getByLabelText("Vehículo")).findByRole("option", { name: "Isuzu" });
    await user.selectOptions(screen.getByLabelText("Vehículo"), "isuzu");
    await user.selectOptions(screen.getByLabelText("Quién"), "Otro nombre…");
    await user.type(screen.getByLabelText("Nombre"), "Brayan Chofer");
    const guardar = screen.getByRole("button", { name: "Guardar mantenimiento" });
    expect(guardar).toBeDisabled();
    await user.type(screen.getByLabelText("Comentario"), " Suenan balatas ");
    await user.click(guardar);
    expect(lib.guardarMantenimiento).toHaveBeenCalledWith(null, "TJ", {
      fecha: HOY,
      vehiculoId: "isuzu",
      vendedorId: null,
      nombre: "Brayan Chofer",
      comentario: "Suenan balatas",
    });
    expect(lib.ultimoKm).not.toHaveBeenCalled();
  });
});
