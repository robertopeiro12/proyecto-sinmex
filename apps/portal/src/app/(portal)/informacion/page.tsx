import { redirect } from "next/navigation";

// Información no tiene pantalla propia: lleva a la primera opción de su sección y conserva la sucursal elegida.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ sucursal?: string }>;
}) {
  const { sucursal } = await searchParams;
  redirect(sucursal ? `/informacion/reportes?${new URLSearchParams({ sucursal }).toString()}` : "/informacion/reportes");
}
