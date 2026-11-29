import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ListaCasillas } from "./lista-casillas";

const OPCIONES = [
  { valor: "a", texto: "355 ml" },
  { valor: "b", texto: "500 ml" },
  { valor: "c", texto: "1 L" },
];

function pintar(seleccion: string[] | null, onCambio = vi.fn()) {
  render(<ListaCasillas etiqueta="Presentación" opciones={OPCIONES} seleccion={seleccion} onCambio={onCambio} />);
  return onCambio;
}

const boton = () => screen.getByRole("button", { name: /Presentación/ });

describe("ListaCasillas", () => {
  it("el botón dice Todas (N) o k de N", () => {
    const { unmount } = render(
      <ListaCasillas etiqueta="Presentación" opciones={OPCIONES} seleccion={null} onCambio={() => {}} />,
    );
    expect(boton()).toHaveTextContent("Todas (3)");
    unmount();
    pintar(["a", "c"]);
    expect(boton()).toHaveTextContent("2 de 3");
  });

  it("abre la lista con Todas y una casilla por opción", async () => {
    pintar(null);
    await userEvent.click(boton());
    expect(await screen.findByRole("checkbox", { name: "Todas" })).toBeChecked();
    for (const o of OPCIONES) expect(screen.getByRole("checkbox", { name: o.texto })).toBeChecked();
  });

  it("quitar una desde Todas deja las demás", async () => {
    const onCambio = pintar(null);
    await userEvent.click(boton());
    await userEvent.click(await screen.findByRole("checkbox", { name: "500 ml" }));
    expect(onCambio).toHaveBeenLastCalledWith(["a", "c"]);
  });

  it("palomear la última que faltaba vuelve a Todas (null)", async () => {
    const onCambio = pintar(["a", "c"]);
    await userEvent.click(boton());
    await userEvent.click(await screen.findByRole("checkbox", { name: "500 ml" }));
    expect(onCambio).toHaveBeenLastCalledWith(null);
  });

  it("la casilla Todas palomea todo o lo quita todo", async () => {
    const onCambio = pintar(["a"]);
    await userEvent.click(boton());
    const todas = await screen.findByRole("checkbox", { name: "Todas" });
    expect(todas).not.toBeChecked();
    await userEvent.click(todas);
    expect(onCambio).toHaveBeenLastCalledWith(null);
  });

  it("desde Todas, la casilla Todas lo quita todo", async () => {
    const onCambio = pintar(null);
    await userEvent.click(boton());
    await userEvent.click(await screen.findByRole("checkbox", { name: "Todas" }));
    expect(onCambio).toHaveBeenLastCalledWith([]);
  });

  it("sin ninguna palomita el botón dice 0 de N", () => {
    pintar([]);
    expect(boton()).toHaveTextContent("0 de 3");
  });

  it("sin opciones: dice Sin opciones (nunca Todas (0)) y el botón está apagado", () => {
    for (const seleccion of [null, []] as (string[] | null)[]) {
      const { unmount } = render(
        <ListaCasillas etiqueta="Presentación" opciones={[]} seleccion={seleccion} onCambio={() => {}} />,
      );
      expect(boton()).toHaveTextContent("Sin opciones");
      expect(boton()).not.toHaveTextContent("Todas");
      expect(boton()).toBeDisabled();
      unmount();
    }
  });
});
