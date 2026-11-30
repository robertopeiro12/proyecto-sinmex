import { describe, expect, it } from "vitest";
import { etiquetaSucursal } from "./reportes";

describe("etiquetaSucursal", () => {
  it("la del usuario atado; si no, la pedida o Todas", () => {
    expect(etiquetaSucursal("TJ", null)).toBe("TJ");
    expect(etiquetaSucursal(null, "MX")).toBe("MX");
    expect(etiquetaSucursal(null, "todas")).toBe("Todas");
    expect(etiquetaSucursal(null, null)).toBe("Todas");
  });
});
