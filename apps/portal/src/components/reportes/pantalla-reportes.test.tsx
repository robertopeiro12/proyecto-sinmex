import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useAuth } from "@/components/auth/auth-provider";
import { apiFetch } from "@/lib/api";
import { exportarExcel } from "@/lib/excel/exportar";
import { primerDiaDelMes } from "@/lib/fechas";
import type {
  OpcionesReporte,
  VentasCliente,
  VentasGeneral,
  VentasProducto,
} from "@/lib/reportes-informacion";
import { hoyEnTijuana } from "@/lib/ventas";
import { PantallaReportes } from "./pantalla-reportes";

vi.mock("@/components/auth/auth-provider");
vi.mock("@/lib/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/api")>();
  return { ...real, apiFetch: vi.fn() };
});
vi.mock("@/lib/excel/exportar", () => ({ exportarExcel: vi.fn() }));

const HOY = hoyEnTijuana();
const INICIO = primerDiaDelMes(HOY);

function mockAuth(permisos: string[], codigo: string | null = null) {
  vi.mocked(useAuth).mockReturnValue({
    usuario: {
      id: "u1",
      login: "ana",
      nombre: "Ana",
      perfil: "Administrador General",
      sucursal: codigo ? { id: "s", codigo, nombre: codigo } : null,
      permisos,
    },
    cargando: false,
    cerrarSesion: vi.fn(),
    puede: (c: string) => permisos.includes(c),
  });
}

const OPCIONES_TJ: OpcionesReporte = {
  vendedores: [
    { id: "ven-ricardo", nombre: "Ricardo" },
    { id: "ven-jesus", nombre: "Jesús" },
  ],
  usuarios: [{ id: "usr-ana", nombre: "Ana" }],
  presentaciones: [
    { id: "pre-h500", volumen: "500 ml", producto: "Horchata" },
    { id: "pre-j500", volumen: "500 ml", producto: "Jamaica" },
    { id: "pre-a1l", volumen: "1 L", producto: "Agua" },
  ],
  productos: [
    { id: "prod-h", nombre: "Horchata" },
    { id: "prod-j", nombre: "Jamaica" },
    { id: "prod-a", nombre: "Agua" },
  ],
  causas: [{ id: "cau-1", nombre: "Rota" }],
};
// En Mexicali Ricardo no existe; Jesús sí.
const OPCIONES_MX: OpcionesReporte = {
  ...OPCIONES_TJ,
  vendedores: [{ id: "ven-jesus", nombre: "Jesús" }],
  usuarios: [],
};

const cliente = (id: string, nombre: string, sucursalCodigo: string) => ({
  id,
  nombre,
  telefono: "1",
  tipo: "cliente" as const,
  tipoNegocio: null,
  sucursalCodigo,
});

const GENERAL: VentasGeneral = {
  desde: INICIO,
  hasta: HOY,
  tope: null,
  bloques: [
    {
      sucursal: "TODAS",
      renglones: [{ fecha: "2026-11-09", volumen: "500 ml", piezas: 15, montoCentavos: 150000 }],
      total: { piezas: 15, montoCentavos: 150000 },
    },
    {
      sucursal: "Tijuana",
      renglones: [{ fecha: "2026-11-09", volumen: "500 ml", piezas: 10, montoCentavos: 100000 }],
      total: { piezas: 10, montoCentavos: 100000 },
    },
    {
      sucursal: "Mexicali",
      renglones: [{ fecha: "2026-11-09", volumen: "500 ml", piezas: 5, montoCentavos: 50000 }],
      total: { piezas: 5, montoCentavos: 50000 },
    },
  ],
};

const PRODUCTO: VentasProducto = {
  desde: INICIO,
  hasta: HOY,
  tope: null,
  dias: [
    { fecha: "2026-11-09", sucursalCodigo: null, volumen: "500 ml", producto: "Horchata", piezas: 96, montoCentavos: 110400 },
    { fecha: "2026-11-10", sucursalCodigo: null, volumen: "500 ml", producto: "Horchata", piezas: 12, montoCentavos: 13800 },
  ],
  totalRango: [{ fecha: "", sucursalCodigo: null, volumen: "500 ml", producto: "Horchata", piezas: 108, montoCentavos: 124200 }],
  total: { piezas: 108, montoCentavos: 124200 },
};

const CLIENTE: VentasCliente = {
  desde: INICIO,
  hasta: HOY,
  tope: null,
  tamanos: ["500 ml", "1 L"],
  notas: [
    {
      fecha: "2026-11-17",
      sucursalCodigo: "TJ",
      vendedor: "Ricardo",
      cliente: "Tacos el Tío",
      folio: "TJ261117RM02",
      piezasPorTamano: { "500 ml": 40 },
      montoCentavos: 250000,
    },
  ],
  total: { piezasPorTamano: { "500 ml": 40 }, montoCentavos: 250000 },
};

let respuestas: Record<string, unknown>;

beforeEach(() => {
  vi.resetAllMocks();
  mockAuth(["reportes.ver"]);
  window.history.replaceState(null, "", "/informacion/reportes?sucursal=TJ");
  respuestas = {
    "ventas-general": GENERAL,
    "ventas-producto": PRODUCTO,
    "ventas-cliente": CLIENTE,
  };
  vi.mocked(apiFetch).mockImplementation(async (ruta: string) => {
    const [camino, consulta] = ruta.split("?");
    const q = new URLSearchParams(consulta);
    if (camino === "/reportes/informacion/opciones") return q.get("sucursal") === "MX" ? OPCIONES_MX : OPCIONES_TJ;
    if (camino === "/clientes")
      return q.get("sucursal") === "MX" ? [cliente("cli-mx", "Abarrotes MX", "MX")] : [cliente("cli-tj", "Tacos el Tío", "TJ")];
    if (camino === "/sucursales")
      return [
        { id: "1", codigo: "TJ", nombre: "Tijuana" },
        { id: "2", codigo: "MX", nombre: "Mexicali" },
      ];
    const clave = camino.replace("/reportes/informacion/", "");
    if (clave in respuestas) return respuestas[clave];
    return { desde: INICIO, hasta: HOY, renglones: [], total: 0, tope: null };
  });
});

/** Las consultas de un reporte (sin opciones, clientes ni sucursales), como URLSearchParams. */
function consultas(reporte: string) {
  return vi
    .mocked(apiFetch)
    .mock.calls.map(([ruta]) => ruta as string)
    .filter((r) => r.startsWith(`/reportes/informacion/${reporte}?`))
    .map((r) => new URLSearchParams(r.split("?")[1]));
}
const ultima = (reporte: string) => consultas(reporte).at(-1);

describe("PantallaReportes", () => {
  it("sin reportes.ver: sin permiso y sin consultar", () => {
    mockAuth([]);
    render(<PantallaReportes sucursal="TJ" reporte={null} />);
    expect(screen.getByText(/permiso/i)).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("4 grupos; abre en el reporte de la URL; uno desconocido cae a Ventas en General", async () => {
    const { unmount } = render(<PantallaReportes sucursal="TJ" reporte="ventas-producto" />);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Ventas", "Cobranza", "Producto", "Clientes"]);
    expect(screen.getByRole("radio", { name: "Ventas por Producto" })).toHaveAttribute("aria-checked", "true");
    await waitFor(() => expect(ultima("ventas-producto")).toBeDefined());
    unmount();
    render(<PantallaReportes sucursal="TJ" reporte="no-existe" />);
    expect(screen.getByRole("radio", { name: "Ventas en General" })).toHaveAttribute("aria-checked", "true");
  });

  it("cambiar de grupo abre su primer reporte y lo escribe en la URL conservando la sucursal", async () => {
    render(<PantallaReportes sucursal="TJ" reporte={null} />);
    await waitFor(() => expect(ultima("ventas-general")).toBeDefined());
    await userEvent.click(screen.getByRole("tab", { name: "Cobranza" }));
    expect(await screen.findByRole("radio", { name: "Cobranza" })).toHaveAttribute("aria-checked", "true");
    await waitFor(() => expect(ultima("cobranza")).toBeDefined());
    const url = new URLSearchParams(window.location.search);
    expect(url.get("reporte")).toBe("cobranza");
    expect(url.get("sucursal")).toBe("TJ");
    await userEvent.click(screen.getByRole("tab", { name: "Ventas" }));
    await userEvent.click(screen.getByRole("radio", { name: "Ventas por Cliente" }));
    expect(new URLSearchParams(window.location.search).get("reporte")).toBe("ventas-cliente");
  });

  it("consulta al entrar con este mes y la sucursal; las opciones se piden por sucursal", async () => {
    render(<PantallaReportes sucursal="TJ" reporte={null} />);
    await waitFor(() => expect(ultima("ventas-general")).toBeDefined());
    const q = ultima("ventas-general")!;
    expect(q.get("desde")).toBe(INICIO);
    expect(q.get("hasta")).toBe(HOY);
    expect(q.get("sucursal")).toBe("TJ");
    expect(q.has("presentaciones")).toBe(false);
    expect(apiFetch).toHaveBeenCalledWith("/reportes/informacion/opciones?sucursal=TJ");
  });

  it("un usuario atado consulta su sucursal", async () => {
    mockAuth(["reportes.ver"], "MX");
    render(<PantallaReportes sucursal={null} reporte={null} />);
    await waitFor(() => expect(ultima("ventas-general")?.get("sucursal")).toBe("MX"));
  });

  it("cambiar la sucursal vuelve a consultar con las mismas fechas y quita vendedor y cliente ajenos", async () => {
    const { rerender } = render(<PantallaReportes sucursal="TJ" reporte="ventas-cliente" />);
    await waitFor(() => expect(ultima("ventas-cliente")).toBeDefined());
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2026-11-02" } });
    fireEvent.change(screen.getByLabelText("Hasta"), { target: { value: "2026-11-20" } });
    await userEvent.selectOptions(screen.getByLabelText("Vendedor"), "ven-ricardo");
    await userEvent.click(screen.getByRole("combobox", { name: "Cliente" }));
    await userEvent.click(await screen.findByRole("option", { name: /Tacos el Tío/ }));
    await userEvent.click(screen.getByRole("button", { name: "Mostrar" }));
    await waitFor(() => expect(ultima("ventas-cliente")?.get("vendedor")).toBe("ven-ricardo"));
    expect(ultima("ventas-cliente")?.get("cliente")).toBe("cli-tj");

    rerender(<PantallaReportes sucursal="MX" reporte="ventas-cliente" />);
    await waitFor(() => expect(ultima("ventas-cliente")?.get("sucursal")).toBe("MX"));
    const q = ultima("ventas-cliente")!;
    expect(q.get("desde")).toBe("2026-11-02");
    expect(q.get("hasta")).toBe("2026-11-20");
    expect(q.has("vendedor")).toBe(false);
    expect(q.has("cliente")).toBe(false);
    // Ninguna consulta a MX salió con el vendedor o el cliente de TJ.
    expect(consultas("ventas-cliente").filter((x) => x.get("sucursal") === "MX" && (x.has("vendedor") || x.has("cliente")))).toEqual([]);
    expect(apiFetch).toHaveBeenCalledWith("/reportes/informacion/opciones?sucursal=MX");
    expect(screen.getByLabelText("Vendedor")).toHaveValue("");
  });

  it("cambiar la sucursal conserva al vendedor que sí es de la nueva, y quita a la persona ajena", async () => {
    const { rerender } = render(<PantallaReportes sucursal="TJ" reporte="ventas-cliente" />);
    await waitFor(() => expect(ultima("ventas-cliente")).toBeDefined());
    await userEvent.selectOptions(screen.getByLabelText("Vendedor"), "ven-jesus");
    await userEvent.click(screen.getByRole("button", { name: "Mostrar" }));
    await waitFor(() => expect(ultima("ventas-cliente")?.get("vendedor")).toBe("ven-jesus"));
    rerender(<PantallaReportes sucursal="MX" reporte="ventas-cliente" />);
    await waitFor(() => expect(ultima("ventas-cliente")?.get("sucursal")).toBe("MX"));
    expect(ultima("ventas-cliente")?.get("vendedor")).toBe("ven-jesus");

    // La persona (Usuario) de un reporte de Clientes: Ana es usuaria de TJ, no de MX.
    rerender(<PantallaReportes sucursal="TJ" reporte="ventas-cliente" />);
    await userEvent.click(screen.getByRole("tab", { name: "Clientes" }));
    await waitFor(() => expect(ultima("prospectos")?.get("sucursal")).toBe("TJ"));
    await userEvent.selectOptions(screen.getByLabelText("Usuario"), "u:usr-ana");
    await userEvent.click(screen.getByRole("button", { name: "Mostrar" }));
    await waitFor(() => expect(ultima("prospectos")?.get("persona")).toBe("u:usr-ana"));
    rerender(<PantallaReportes sucursal="MX" reporte="ventas-cliente" />);
    await waitFor(() => expect(ultima("prospectos")?.get("sucursal")).toBe("MX"));
    expect(ultima("prospectos")?.has("persona")).toBe(false);
  });

  it("cada reporte enseña solo sus filtros y un filtro que el reporte nuevo no tiene no viaja", async () => {
    render(<PantallaReportes sucursal="TJ" reporte="ventas-producto" />);
    await waitFor(() => expect(ultima("ventas-producto")).toBeDefined());
    expect(screen.getByRole("button", { name: /Presentación/ })).toHaveTextContent("Todas (2)");
    expect(screen.getByRole("button", { name: /Producto/ })).toHaveTextContent("Todas (3)");
    expect(screen.queryByLabelText("Vendedor")).toBeNull();

    // Solo Jamaica.
    await userEvent.click(screen.getByRole("button", { name: /Producto/ }));
    await userEvent.click(await screen.findByRole("checkbox", { name: "Horchata" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Agua" }));
    await userEvent.keyboard("{Escape}");
    // Solo el tamaño 500 ml (las dos presentaciones de 500 ml).
    await userEvent.click(screen.getByRole("button", { name: /Presentación/ }));
    await userEvent.click(await screen.findByRole("checkbox", { name: "1 L" }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Mostrar" }));
    await waitFor(() => expect(ultima("ventas-producto")?.get("productos")).toBe("prod-j"));
    expect(ultima("ventas-producto")?.get("presentaciones")).toBe("pre-h500,pre-j500");

    await userEvent.click(screen.getByRole("radio", { name: "Ventas en General" }));
    await waitFor(() => expect(ultima("ventas-general")).toBeDefined());
    expect(ultima("ventas-general")?.has("productos")).toBe(false);
    expect(ultima("ventas-general")?.get("presentaciones")).toBe("pre-h500,pre-j500");
    expect(screen.queryByRole("button", { name: /Producto/ })).toBeNull();

    await userEvent.click(screen.getByRole("radio", { name: "Ventas por Cliente" }));
    expect(screen.getByLabelText("Vendedor")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Cliente" })).toBeInTheDocument();
  });

  it("una lista de casillas sin ninguna palomita no consulta y avisa", async () => {
    render(<PantallaReportes sucursal="TJ" reporte={null} />);
    await waitFor(() => expect(ultima("ventas-general")).toBeDefined());
    const antes = consultas("ventas-general").length;
    await userEvent.click(screen.getByRole("button", { name: /Presentación/ }));
    await userEvent.click(await screen.findByRole("checkbox", { name: "Todas" }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Mostrar" }));
    expect(await screen.findByText("Elige al menos una opción.")).toBeInTheDocument();
    expect(consultas("ventas-general")).toHaveLength(antes);
  });

  it("Ventas en General con Todas: el bloque TODAS y uno por sucursal, con su total", async () => {
    render(<PantallaReportes sucursal="todas" reporte={null} />);
    const tabla = await screen.findByRole("table", { name: "Ventas en General" });
    const grupos = within(tabla).getAllByRole("rowheader").map((th) => th.textContent);
    expect(grupos).toEqual(["TODAS", "Tijuana", "Mexicali"]);
    expect(within(tabla).getAllByText("Total")).toHaveLength(3);
    expect(within(tabla).getAllByText("09-nov")).toHaveLength(3);
    expect(within(tabla).getAllByText("$1,500.00").length).toBeGreaterThan(0);
    expect(ultima("ventas-general")?.get("sucursal")).toBe("todas");
  });

  it("Ventas por Producto: los días y el bloque Total del rango", async () => {
    render(<PantallaReportes sucursal="TJ" reporte="ventas-producto" />);
    const tabla = await screen.findByRole("table", { name: "Ventas por Producto" });
    expect(within(tabla).getAllByRole("columnheader").map((th) => th.textContent)).toEqual([
      "Fecha",
      "Presentación",
      "Producto",
      "Piezas Vendidas",
      "Monto de la Venta",
    ]);
    expect(within(tabla).getByText("09-nov")).toBeInTheDocument();
    expect(within(tabla).getByText("10-nov")).toBeInTheDocument();
    const total = within(tabla).getAllByText("Total")[0].closest("tr") as HTMLElement;
    expect(within(total).getByText("108")).toBeInTheDocument();
    expect(within(total).getByText("Horchata")).toBeInTheDocument();
  });

  it("Ventas por Cliente: una columna por tamaño bajo VENTAS y su total", async () => {
    render(<PantallaReportes sucursal="TJ" reporte="ventas-cliente" />);
    const tabla = await screen.findByRole("table", { name: "Ventas por Cliente" });
    const encabezados = within(tabla).getAllByRole("columnheader").map((th) => th.textContent);
    expect(encabezados).toEqual([
      "Fecha",
      "Vendedor",
      "Cliente",
      "Folio de Venta",
      "VENTAS",
      "Monto de la Venta",
      "500 ml",
      "1 L",
    ]);
    expect(within(tabla).getByText("TJ261117RM02")).toBeInTheDocument();
    expect(within(tabla).getAllByText("40")).toHaveLength(2);
  });

  it("Ventas por Cliente con Todas lleva columna Sucursal", async () => {
    render(<PantallaReportes sucursal="todas" reporte="ventas-cliente" />);
    const tabla = await screen.findByRole("table", { name: "Ventas por Cliente" });
    expect(within(tabla).getAllByRole("columnheader").map((th) => th.textContent)).toContain("Sucursal");
  });

  it("más renglones que el tope: aviso en lugar de la tabla", async () => {
    respuestas["ventas-general"] = { ...GENERAL, bloques: [], tope: 5000 };
    render(<PantallaReportes sucursal="TJ" reporte={null} />);
    expect(await screen.findByText("Son más de 5,000 renglones; acota las fechas.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("Excel: pide el reporte con excel=1 y exporta su definición", async () => {
    render(<PantallaReportes sucursal="todas" reporte={null} />);
    await screen.findByRole("table", { name: "Ventas en General" });
    await userEvent.click(screen.getByRole("button", { name: "Exportar a Excel" }));
    await waitFor(() => expect(exportarExcel).toHaveBeenCalled());
    expect(ultima("ventas-general")?.get("excel")).toBe("1");
    const def = vi.mocked(exportarExcel).mock.calls[0][0];
    expect(def.titulo).toBe("Ventas en General");
    expect(def.columnas.map((c) => c.encabezado)).toEqual([
      "Fecha",
      "Sucursal",
      "Presentación",
      "Piezas Vendidas",
      "Monto de la Venta",
    ]);
    expect(def.filtros).toContainEqual(["Sucursal", "Todas"]);
  });

  it("Excel con más del tope: avisa y no exporta", async () => {
    render(<PantallaReportes sucursal="TJ" reporte={null} />);
    await screen.findByRole("table", { name: "Ventas en General" });
    respuestas["ventas-general"] = { ...GENERAL, bloques: [], tope: 50000 };
    await userEvent.click(screen.getByRole("button", { name: "Exportar a Excel" }));
    expect(await screen.findByText("Son más de 50,000 renglones; acota las fechas.")).toBeInTheDocument();
    expect(exportarExcel).not.toHaveBeenCalled();
  });
});
