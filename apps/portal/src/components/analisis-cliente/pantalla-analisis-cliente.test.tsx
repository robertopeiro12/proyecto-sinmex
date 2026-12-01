import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useAuth } from "@/components/auth/auth-provider";
import * as lib from "@/lib/analisis-cliente";
import { ErrorApi } from "@/lib/api";
import * as clientesLib from "@/lib/clientes";
import { primerDiaDelMes } from "@/lib/fechas";
import { hoyEnTijuana } from "@/lib/ventas";
import { PantallaAnalisisCliente } from "./pantalla-analisis-cliente";

vi.mock("@/components/auth/auth-provider");
vi.mock("@/lib/clientes", () => ({ listarClientes: vi.fn() }));
vi.mock("@/lib/analisis-cliente", () => ({ leerAnalisisCliente: vi.fn() }));

const leer = vi.mocked(lib.leerAnalisisCliente);
const HOY = hoyEnTijuana();

const DATOS: lib.AnalisisCliente = {
  cliente: { id: "c1", nombre: "Tacos Chava", sucursalCodigo: "TJ", diasCredito: 7 },
  desde: "2026-11-01",
  hasta: "2026-11-30",
  total: { piezas: 270, importeCentavos: 550000, merma: 6, promocion: 12, importePromocionCentavos: 12000 },
  promocionSinPrecio: 0,
  visitas: 5,
  compras: 4,
  eficiencia: 80,
  promedioImporteCentavos: 137500,
  deuda: {
    total: { montoCentavos: 112000, notas: 3 },
    sinVencer: { montoCentavos: 35000, notas: 1 },
    vencida: { montoCentavos: 77000, notas: 2 },
  },
  tamanos: [
    {
      volumen: "355 ml",
      piezas: 240,
      importeCentavos: 240000,
      merma: 6,
      promocion: 12,
      importePromocionCentavos: 12000,
      porcentajeMerma: 2.5,
      promedioPiezas: 60,
      productos: [
        { productoId: "h", producto: "Horchata", piezas: 160, importeCentavos: 160000, merma: 6, promocion: 12, importePromocionCentavos: 12000 },
        { productoId: "j", producto: "Jamaica", piezas: 80, importeCentavos: 80000, merma: 0, promocion: 0, importePromocionCentavos: 0 },
      ],
    },
    {
      volumen: "1 L",
      piezas: 0,
      importeCentavos: 0,
      merma: 1,
      promocion: 0,
      importePromocionCentavos: 0,
      porcentajeMerma: null,
      promedioPiezas: 0,
      productos: [{ productoId: "h", producto: "Horchata", piezas: 0, importeCentavos: 0, merma: 1, promocion: 0, importePromocionCentavos: 0 }],
    },
  ],
};

function mockAuth(permisos: string[], codigo: string | null = "TJ") {
  vi.mocked(useAuth).mockReturnValue({
    usuario: { id: "u", login: "l", nombre: "L", perfil: "P", sucursal: codigo ? { id: "s", codigo, nombre: codigo } : null, permisos },
    cargando: false,
    cerrarSesion: vi.fn(),
    puede: (c: string) => permisos.includes(c),
  });
}

const cliente = (id: string, nombre: string) => ({ id, nombre, telefono: "1", tipo: "cliente", tipoNegocio: null, sucursalCodigo: "TJ" });

beforeEach(() => {
  vi.clearAllMocks();
  mockAuth(["analisis_cliente.ver"]);
  vi.mocked(clientesLib.listarClientes).mockResolvedValue([cliente("c1", "Tacos Chava"), cliente("c2", "CVM")] as unknown as clientesLib.ClienteResumen[]);
  leer.mockResolvedValue(DATOS);
});

async function elegir(u: ReturnType<typeof userEvent.setup>, texto: string, nombre: string | RegExp) {
  await u.type(await screen.findByPlaceholderText("Escribe el nombre del cliente"), texto);
  await u.click(await screen.findByText(nombre));
}
const celdas = (fila: HTMLElement) => within(fila).getAllByRole("cell").map((c) => c.textContent);

describe("Análisis de Cliente", () => {
  it("sin permiso no pide nada", () => {
    mockAuth([]);
    render(<PantallaAnalisisCliente sucursal={null} />);
    expect(clientesLib.listarClientes).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Mostrar" })).not.toBeInTheDocument();
  });

  it("no consulta nada hasta elegir cliente y picar Mostrar; solo clientes", async () => {
    const u = userEvent.setup();
    render(<PantallaAnalisisCliente sucursal={null} />);
    expect(screen.getByText("Elige un cliente.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mostrar" })).toBeDisabled();
    expect(clientesLib.listarClientes).toHaveBeenCalledWith("TJ", "cliente");
    await elegir(u, "Tac", "Tacos Chava");
    expect(screen.getByText("Pica Mostrar para ver su análisis.")).toBeInTheDocument();
    expect(leer).not.toHaveBeenCalled();
    await u.click(screen.getByRole("button", { name: "Mostrar" }));
    expect(leer).toHaveBeenCalledWith("c1", primerDiaDelMes(HOY), HOY);
  });

  it("pinta resumen, deuda y la tabla por presentación", async () => {
    const u = userEvent.setup();
    render(<PantallaAnalisisCliente sucursal={null} />);
    await elegir(u, "Tac", "Tacos Chava");
    await u.click(screen.getByRole("button", { name: "Mostrar" }));
    expect(await screen.findByRole("heading", { name: "Tacos Chava" })).toBeInTheDocument();
    expect(screen.getByText("Crédito 7 días · del 01/11/2026 al 30/11/2026")).toBeInTheDocument();
    for (const t of ["$5,500.00", "$1,375.00", "80%", "Compró 4 de 5 visitas"])
      expect(screen.getAllByText(t).length).toBeGreaterThan(0);
    const deuda = screen.getByLabelText("Deuda al 30/11/2026");
    expect(within(deuda).getByText("3 notas")).toBeInTheDocument();
    expect(within(deuda).getByText("1 nota")).toBeInTheDocument();
    expect(within(deuda).getByText("$770.00").closest("dd")).toHaveClass("text-destructive");
    const filas = within(screen.getByRole("table", { name: "Por presentación" })).getAllByRole("row");
    expect(filas.slice(1).map(celdas)).toEqual([
      ["240", "$2,400.00", "6", "2.5%", "12", "$120.00", "60.0"],
      ["Horchata", "160", "$1,600.00", "6", "", "12", "$120.00", ""],
      ["Jamaica", "80", "$800.00", "0", "", "0", "$0.00", ""],
      ["0", "$0.00", "1", "", "0", "$0.00", "0.0"],
      ["Horchata", "0", "$0.00", "1", "", "0", "$0.00", ""],
      ["Total general", "270", "$5,500.00", "6", "", "12", "$120.00", ""],
    ]);
    expect(screen.getAllByRole("rowheader").map((x) => x.textContent)).toEqual(["355 ml", "1 L"]);
    expect(screen.queryByRole("button", { name: /Excel/ })).not.toBeInTheDocument();
  });

  it("sin compras ni visitas: rayas, contado y la tabla lo dice; avisa piezas sin precio", async () => {
    const u = userEvent.setup();
    const cero = { piezas: 0, importeCentavos: 0, merma: 0, promocion: 0, importePromocionCentavos: 0 };
    leer.mockResolvedValue({
      ...DATOS,
      cliente: { ...DATOS.cliente, diasCredito: null },
      total: cero,
      visitas: 0,
      compras: 0,
      eficiencia: null,
      promedioImporteCentavos: null,
      promocionSinPrecio: 3,
      tamanos: [],
    });
    render(<PantallaAnalisisCliente sucursal={null} />);
    await elegir(u, "Tac", "Tacos Chava");
    await u.click(screen.getByRole("button", { name: "Mostrar" }));
    expect(await screen.findByText("No hubo ventas, merma ni promoción en esas fechas.")).toBeInTheDocument();
    expect(screen.getByText(/^Contado/)).toBeInTheDocument();
    expect(screen.getAllByText("—")).toHaveLength(2);
    expect(screen.getByText("3 piezas sin precio")).toBeInTheDocument();
  });

  it("cambiar de cliente quita lo del anterior y descarta una respuesta tardía", async () => {
    const u = userEvent.setup();
    let responder: (d: lib.AnalisisCliente) => void = () => {};
    leer.mockReturnValueOnce(new Promise((r) => (responder = r)));
    render(<PantallaAnalisisCliente sucursal={null} />);
    await elegir(u, "Tac", "Tacos Chava");
    await u.click(screen.getByRole("button", { name: "Mostrar" }));
    await u.click(screen.getByRole("button", { name: "Quitar el cliente" }));
    await elegir(u, "CV", "CVM");
    responder(DATOS);
    await waitFor(() => expect(screen.getByText("Pica Mostrar para ver su análisis.")).toBeInTheDocument());
    expect(screen.queryByRole("heading", { name: "Tacos Chava" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mostrar" })).toBeEnabled();
  });

  it("un error se enseña", async () => {
    const u = userEvent.setup();
    leer.mockRejectedValue(new ErrorApi("x", 404, "No existe ese cliente."));
    render(<PantallaAnalisisCliente sucursal={null} />);
    await elegir(u, "Tac", "Tacos Chava");
    await u.click(screen.getByRole("button", { name: "Mostrar" }));
    expect(await screen.findByText("No existe ese cliente.")).toBeInTheDocument();
  });

  it("General con Todas pide los clientes de todas y dice la sucursal del cliente", async () => {
    const u = userEvent.setup();
    mockAuth(["analisis_cliente.ver"], null);
    render(<PantallaAnalisisCliente sucursal="todas" />);
    expect(clientesLib.listarClientes).toHaveBeenCalledWith("todas", "cliente");
    await elegir(u, "Tac", /^Tacos Chava/);
    await u.click(screen.getByRole("button", { name: "Mostrar" }));
    expect(await screen.findByText(/^TJ · Crédito 7 días/)).toBeInTheDocument();
  });
});
