import { redirect } from "next/navigation";

// Catálogo no tiene pantalla propia: lleva a la primera opción de su sección y conserva la sucursal elegida.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ sucursal?: string }>;
}) {
  const { sucursal } = await searchParams;
  redirect(sucursal ? `/catalogo/clientes?${new URLSearchParams({ sucursal }).toString()}` : "/catalogo/clientes");
}
