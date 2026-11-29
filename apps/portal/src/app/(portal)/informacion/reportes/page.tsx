import { PantallaReportes } from "@/components/reportes/pantalla-reportes";

// Server component delgado (mismo patron que /operacion/peticiones). Sin `key={sucursal}` a
// proposito: cambiar la sucursal del menu vuelve a consultar con las mismas fechas y filtros.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ sucursal?: string; reporte?: string }>;
}) {
  const { sucursal, reporte } = await searchParams;
  return <PantallaReportes sucursal={sucursal ?? null} reporte={reporte ?? null} />;
}
