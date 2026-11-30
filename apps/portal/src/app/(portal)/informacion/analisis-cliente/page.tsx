import { PantallaAnalisisCliente } from "@/components/analisis-cliente/pantalla-analisis-cliente";

// `key`: cambiar la sucursal del menú vuelve a montar la pantalla (sin cliente ni resultados de la anterior).
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ sucursal?: string }>;
}) {
  const { sucursal } = await searchParams;
  return <PantallaAnalisisCliente key={sucursal ?? ""} sucursal={sucursal ?? null} />;
}
