import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CLAVE_SECCIONES, SeccionesMenu } from "./secciones-menu";

describe("SeccionesMenu", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("abre sola la sección de la pantalla actual y marca su opción", () => {
    render(<SeccionesMenu pathname="/operacion/procesos" sucursal={null} />);
    expect(screen.getByRole("navigation", { name: "Menú principal" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Operación" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Producción" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("link", { name: "Procesos" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Peticiones" })).not.toHaveAttribute("aria-current");
    expect(screen.queryByRole("link", { name: "Tesorería" })).not.toBeInTheDocument();
  });

  it("una pantalla dentro de Reportes abre Información y marca Reportes", () => {
    render(<SeccionesMenu pathname="/informacion/reportes/kilometraje" sucursal={null} />);
    expect(screen.getByRole("button", { name: "Información" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "Reportes" })).toHaveAttribute("aria-current", "page");
  });

  it("los enlaces conservan la sucursal elegida", () => {
    render(<SeccionesMenu pathname="/operacion/procesos" sucursal="TJ" />);
    expect(screen.getByRole("link", { name: "Procesos" })).toHaveAttribute("href", "/operacion/procesos?sucursal=TJ");
  });

  it("lo que todavía no existe dice Pronto; lo que existe no", () => {
    render(<SeccionesMenu pathname="/operacion/procesos" sucursal={null} />);
    const notificaciones = screen.getByRole("link", { name: "Notificaciones Pronto" });
    expect(within(notificaciones).getByText("Pronto")).toBeInTheDocument();
    expect(within(screen.getByRole("link", { name: "Peticiones" })).queryByText("Pronto")).not.toBeInTheDocument();
    expect(within(screen.getByRole("link", { name: "Procesos" })).queryByText("Pronto")).not.toBeInTheDocument();
  });

  it("Finanzas no sale: Tesorería, Gastos y Flujo de Efectivo están ocultos", () => {
    render(<SeccionesMenu pathname="/finanzas/gastos" sucursal={null} />);
    expect(screen.queryByRole("button", { name: "Finanzas" })).not.toBeInTheDocument();
    for (const nombre of ["Tesorería", "Gastos", "Flujo de Efectivo"])
      expect(screen.queryByRole("link", { name: nombre })).not.toBeInTheDocument();
  });

  it("Cuentas por Cobrar ya no sale en Operación", () => {
    render(<SeccionesMenu pathname="/operacion/procesos" sucursal={null} />);
    expect(screen.getByRole("link", { name: "Ruta Semanal" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Cuentas por Cobrar" })).not.toBeInTheDocument();
  });

  it("recuerda lo que el usuario abre y cierra", async () => {
    const usuario = userEvent.setup();
    const { unmount } = render(<SeccionesMenu pathname="/operacion/procesos" sucursal={null} />);
    await usuario.click(screen.getByRole("button", { name: "Producción" }));
    expect(screen.getByRole("button", { name: "Producción" })).toHaveAttribute("aria-expanded", "true");
    expect(JSON.parse(localStorage.getItem(CLAVE_SECCIONES) ?? "{}")).toMatchObject({ "Producción": true });
    unmount();

    render(<SeccionesMenu pathname="/operacion/procesos" sucursal={null} />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Producción" })).toHaveAttribute("aria-expanded", "true"));
  });

  it("la sección actual se abre aunque se haya guardado cerrada", async () => {
    localStorage.setItem(CLAVE_SECCIONES, JSON.stringify({ "Operación": false, "Catálogo": true }));
    render(<SeccionesMenu pathname="/operacion/procesos" sucursal={null} />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Catálogo" })).toHaveAttribute("aria-expanded", "true"));
    expect(screen.getByRole("button", { name: "Operación" })).toHaveAttribute("aria-expanded", "true");
  });

  it("Review Focus 2: con basura guardada arranca solo con la sección actual", async () => {
    localStorage.setItem(CLAVE_SECCIONES, "{no es json");
    render(<SeccionesMenu pathname="/produccion/corte" sucursal={null} />);
    expect(screen.getByRole("button", { name: "Producción" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Operación" })).toHaveAttribute("aria-expanded", "false");
  });

  it("Review Focus 2: sin localStorage se puede abrir y cerrar igual", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    const usuario = userEvent.setup();
    render(<SeccionesMenu pathname="/operacion/procesos" sucursal={null} />);
    expect(screen.getByRole("button", { name: "Operación" })).toHaveAttribute("aria-expanded", "true");
    await usuario.click(screen.getByRole("button", { name: "Catálogo" }));
    expect(screen.getByRole("button", { name: "Catálogo" })).toHaveAttribute("aria-expanded", "true");
    await usuario.click(screen.getByRole("button", { name: "Operación" }));
    expect(screen.getByRole("button", { name: "Operación" })).toHaveAttribute("aria-expanded", "false");
  });
});
