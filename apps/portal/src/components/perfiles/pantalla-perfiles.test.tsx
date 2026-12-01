import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useAuth } from "@/components/auth/auth-provider";
import { ErrorApi } from "@/lib/api";
import * as lib from "@/lib/perfiles";
import { PantallaPerfiles } from "./pantalla-perfiles";

vi.mock("@/components/auth/auth-provider");
vi.mock("@/lib/perfiles");

const CLAVES = ["venta.registrar", "cobranza.registrar", "venta.editar_eliminar", "peticiones.gestionar", "reportes.ver", "tesoreria.ver"];
const MATRIZ: lib.MatrizPerfiles = {
  permisos: CLAVES.map((clave) => ({ id: clave, clave, grupo: "x", descripcion: clave })),
  perfiles: [
    { id: "adm", nombre: "Administrador General", esMaestro: true, permisos: CLAVES },
    { id: "alm", nombre: "Almacenista", esMaestro: false, permisos: ["venta.registrar", "reportes.ver", "tesoreria.ver"] },
    { id: "jv", nombre: "Jefe de Ventas", esMaestro: false, permisos: [] },
  ],
};
const asignar = vi.mocked(lib.asignarPermisos);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ usuario: null, cargando: false, cerrarSesion: vi.fn(), puede: () => true });
  vi.mocked(lib.obtenerPerfiles).mockResolvedValue(structuredClone(MATRIZ));
  asignar.mockResolvedValue(undefined);
});

const abrir = async () => {
  const u = userEvent.setup();
  render(<PantallaPerfiles />);
  await screen.findByRole("navigation", { name: "Perfiles" });
  return u;
};
const casilla = (n: string) => screen.getByRole("checkbox", { name: n }) as HTMLInputElement;

describe("Perfiles y Permisos", () => {
  it("sin permiso no pide nada", () => {
    vi.mocked(useAuth).mockReturnValue({ usuario: null, cargando: false, cerrarSesion: vi.fn(), puede: () => false });
    render(<PantallaPerfiles />);
    expect(lib.obtenerPerfiles).not.toHaveBeenCalled();
  });

  it("abre en el primer perfil configurable: agrupados, a medias, sin Finanzas y con la cuenta", async () => {
    await abrir();
    expect(screen.getByRole("heading", { name: "Almacenista" })).toBeInTheDocument();
    expect(screen.getByText("1 de 4 permisos")).toBeInTheDocument();
    await waitFor(() => expect(casilla("Registrar ventas y cobros").indeterminate).toBe(true));
    expect(screen.getByText("Parcial")).toBeInTheDocument();
    expect(casilla("Reportes")).toBeChecked();
    expect(screen.queryByText(/Tesorer/)).not.toBeInTheDocument();
  });

  it("picar uno a medias prende solo lo que falta; volver a picar lo apaga todo", async () => {
    const u = await abrir();
    await u.click(casilla("Registrar ventas y cobros"));
    expect(asignar).toHaveBeenLastCalledWith("alm", ["cobranza.registrar"], true);
    expect(casilla("Registrar ventas y cobros")).toBeChecked();
    await u.click(casilla("Registrar ventas y cobros"));
    await waitFor(() => expect(asignar).toHaveBeenLastCalledWith("alm", ["venta.registrar", "cobranza.registrar"], false));
  });

  it("marcar y quitar todo en una sección", async () => {
    const u = await abrir();
    await u.click(screen.getByRole("button", { name: "Marcar todo en Operación" }));
    expect(asignar).toHaveBeenLastCalledWith("alm", ["cobranza.registrar", "venta.editar_eliminar", "peticiones.gestionar"], true);
    expect(screen.getByText("4 de 4 permisos")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Quitar todo en Operación" }));
    await waitFor(() => expect(asignar).toHaveBeenCalledTimes(2));
    expect(casilla("Autorizar peticiones")).not.toBeChecked();
  });

  it("si falla se regresa y se dice; los guardados van en orden", async () => {
    const u = await abrir();
    asignar.mockRejectedValueOnce(new ErrorApi("x", 500, "Se cayó"));
    await u.click(casilla("Autorizar peticiones"));
    expect(await screen.findByText("Almacenista: Se cayó")).toBeInTheDocument();
    await waitFor(() => expect(casilla("Autorizar peticiones")).not.toBeChecked());

    let soltar: () => void = () => {};
    asignar.mockReturnValueOnce(new Promise((r) => (soltar = () => r())));
    await u.click(casilla("Autorizar peticiones"));
    await u.click(casilla("Autorizar peticiones"));
    expect(asignar).toHaveBeenCalledTimes(2);
    soltar();
    await waitFor(() => expect(asignar).toHaveBeenLastCalledWith("alm", ["peticiones.gestionar"], false));
  });

  it("dos fallas seguidas terminan en lo que tiene el servidor, aunque tampoco cargue", async () => {
    const u = await abrir();
    asignar.mockRejectedValue(new ErrorApi("x", 500, "Sin red"));
    vi.mocked(lib.obtenerPerfiles).mockRejectedValue(new Error("Sin red"));
    // Reportes está prendido en el servidor: apagar y prender fallan los dos.
    await u.click(casilla("Reportes"));
    await u.click(casilla("Reportes"));
    await u.click(casilla("Autorizar peticiones"));
    await waitFor(() => expect(asignar).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(casilla("Autorizar peticiones")).not.toBeChecked());
    expect(casilla("Reportes")).toBeChecked();
    expect(await screen.findByText("No se pudieron cargar los perfiles.")).toBeInTheDocument();
  });

  it("el maestro tiene todo y no se cambia; elegir otro perfil enseña lo suyo", async () => {
    const u = await abrir();
    await u.click(screen.getByRole("button", { name: "Administrador General" }));
    expect(casilla("Reportes")).toBeChecked();
    expect(casilla("Reportes")).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Marcar todo|Quitar todo|Dar de baja/ })).not.toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Jefe de Ventas" }));
    expect(screen.getByText("0 de 4 permisos")).toBeInTheDocument();
  });

  it("nuevo perfil, cambiar nombre y dar de baja", async () => {
    const u = await abrir();
    vi.mocked(lib.crearPerfil).mockResolvedValue({ id: "jv", nombre: "Jefe de Ventas" });
    await u.click(screen.getByRole("button", { name: "Nuevo perfil" }));
    await u.type(within(screen.getByRole("dialog")).getByLabelText("Nombre"), " Chofer ");
    await u.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Guardar" }));
    expect(lib.crearPerfil).toHaveBeenCalledWith("Chofer");
    expect(await screen.findByRole("heading", { name: "Jefe de Ventas" })).toBeInTheDocument();

    vi.mocked(lib.renombrarPerfil).mockRejectedValue(new ErrorApi("x", 409, "Ya existe un perfil llamado \"X\"."));
    await u.click(screen.getByRole("button", { name: "Cambiar nombre" }));
    expect(within(screen.getByRole("dialog")).getByLabelText("Nombre")).toHaveValue("Jefe de Ventas");
    await u.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText(/Ya existe un perfil/)).toBeInTheDocument();
    await u.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancelar" }));

    vi.mocked(lib.darDeBajaPerfil).mockRejectedValue(new ErrorApi("x", 409, "Hay usuarios activos con este perfil."));
    await u.click(screen.getByRole("button", { name: "Dar de baja" }));
    await u.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Dar de baja" }));
    expect(await screen.findByText(/Hay usuarios activos/)).toBeInTheDocument();
  });
});
