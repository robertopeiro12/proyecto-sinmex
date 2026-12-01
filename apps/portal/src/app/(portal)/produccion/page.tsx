import { redirect } from "next/navigation";

// Producción no tiene pantalla propia: lleva a la primera opción de su sección y conserva la sucursal elegida.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ sucursal?: string }>;
}) {
  const { sucursal } = await searchParams;
  redirect(sucursal ? `/produccion/corte?${new URLSearchParams({ sucursal }).toString()}` : "/produccion/corte");
}
