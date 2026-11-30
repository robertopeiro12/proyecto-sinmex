import { describe, expect, it } from "vitest";
import { kmTexto, leerKm, quienEscrito, recorridos } from "./procesos-vehiculos";

describe("leerKm", () => {
  it.each([
    ["101648", 101648],
    [" 101,648.5 ", 101648.5],
    ["0", 0],
  ])("%s", (texto, n) => expect(leerKm(texto)).toBe(n));
  it.each(["", "abc", "-1", "10.25", "12345678", "1e3"])("rechaza %j", (t) => expect(leerKm(t)).toBeNull());
});

it("kmTexto y recorridos", () => {
  expect(kmTexto(101648)).toBe("101,648");
  expect(kmTexto(101648.5)).toBe("101,648.5");
  expect(recorridos(100.1, 100.4)).toBe(0.3);
});

describe("quienEscrito", () => {
  const vendedores = [{ id: "v1", nombre: "Ricardo López" }];
  it("si es un vendedor, el vendedor", () => {
    expect(quienEscrito("  ricardo   lópez ", vendedores, [])).toEqual({ vendedorId: "v1", nombre: null });
  });
  it("si ya se había escrito, con la misma escritura", () => {
    expect(quienEscrito("brayan chofer", vendedores, ["Brayan Chofer"])).toEqual({ vendedorId: null, nombre: "Brayan Chofer" });
  });
  it("si no, el nombre sin espacios de más", () => {
    expect(quienEscrito("  Víctor  M ", vendedores, [])).toEqual({ vendedorId: null, nombre: "Víctor M" });
  });
});
