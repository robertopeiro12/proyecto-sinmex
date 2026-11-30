import { redirect } from "next/navigation";

// Reportes › Vehículos › Kilometraje reemplazó a esta pantalla: la dirección vieja lleva ahí y conserva la sucursal.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ sucursal?: string }>;
}) {
  const { sucursal } = await searchParams;
  const params = new URLSearchParams({ reporte: "kilometraje" });
  if (sucursal) params.set("sucursal", sucursal);
  redirect(`/informacion/reportes?${params.toString()}`);
}
