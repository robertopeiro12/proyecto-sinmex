/**
 * Los permisos como los ve el cliente (spec 2026-11-30-permisos-agrupados). Cada uno prende o apaga
 * varias claves de la base; el servidor sigue exigiendo clave por clave. Reagrupar es mover un
 * renglón de aquí. Una clave nueva va en un grupo o en `CLAVES_ESCONDIDAS` (una prueba lo exige).
 */
export interface PermisoAgrupado {
  id: string;
  nombre: string;
  explicacion: string;
  claves: readonly string[];
}

export interface SeccionPermisos {
  titulo: string;
  permisos: readonly PermisoAgrupado[];
}

export const SECCIONES_PERMISOS: readonly SeccionPermisos[] = [
  {
    titulo: "Operación",
    permisos: [
      {
        id: "ver-operacion",
        nombre: "Dashboard y Flujo diario",
        explicacion: "Ver cómo va el día y los anteriores, y palomear las notas de papel que entregó el vendedor.",
        claves: ["dashboard.ver", "reporte_ventas.ver", "nota_papel.revisar"],
      },
      {
        id: "registrar-ventas",
        nombre: "Registrar ventas y cobros",
        explicacion: "Registrar ventas, cobrar notas y anotar facturas.",
        claves: ["venta.registrar", "cobranza.registrar", "venta.asignar_factura", "cuentas_cobrar.ver"],
      },
      {
        id: "corregir-ventas",
        nombre: "Corregir y eliminar ventas y cobros",
        explicacion: "Editar o eliminar una venta, marcarla como cuenta perdida y pedir que se elimine un cobro.",
        claves: ["venta.editar_eliminar", "cobranza.editar_eliminar"],
      },
      {
        id: "peticiones",
        nombre: "Autorizar peticiones",
        explicacion: "Autorizar o rechazar que se elimine un cobro y los retiros de merma.",
        claves: ["peticiones.gestionar"],
      },
      {
        id: "procesos",
        nombre: "Procesos",
        explicacion: "Capturar merma, cambios, consumos, promoción, descuentos, kilometraje y mantenimiento de vehículos.",
        claves: [
          "proceso.merma",
          "proceso.cambio",
          "proceso.consumo",
          "proceso.promocion",
          "proceso.descuento",
          "proceso.kilometraje",
          "proceso.mantenimiento",
        ],
      },
      {
        id: "rutas",
        nombre: "Rutas",
        explicacion: "Armar la Ruta Semanal y la Ruta Diaria, y asignar notas por cobrar.",
        claves: ["ruta_diaria.gestionar", "ruta_semanal.gestionar"],
      },
    ],
  },
  {
    titulo: "Producción",
    permisos: [
      {
        id: "registro-operacion",
        nombre: "Registro de Operación",
        explicacion: "Capturar entradas, recargas, envíos, merma, retiro de merma, consumo y descuentos del almacén.",
        claves: [
          "operacion.entrada",
          "carga.gestionar",
          "operacion.envio",
          "operacion.merma",
          "operacion.retiro_merma",
          "operacion.consumo",
          "operacion.descuento",
        ],
      },
      {
        id: "corte",
        nombre: "Corte de mercancía",
        explicacion: "Contar lo que regresa cada vendedor y ver lo que le faltó.",
        claves: ["retorno.gestionar"],
      },
      {
        id: "ver-inventarios",
        nombre: "Ver inventarios",
        explicacion: "Inventario por vendedor, de PT con Recargas, de PT con Ventas e Información de Producción.",
        claves: ["inventario.ver", "inventario_pt.ver", "inventario_pt_recargas.ver", "informacion_produccion.ver"],
      },
      {
        id: "ajustar-inventario",
        nombre: "Ajustar inventario",
        explicacion: "Corregir el inventario después de un conteo físico. Necesita también Ver inventarios.",
        claves: ["inventario_pt.ajustar"],
      },
    ],
  },
  {
    titulo: "Catálogo",
    permisos: [
      {
        id: "clientes",
        nombre: "Clientes, prospectos y promociones",
        explicacion: "Dar de alta y editar clientes y prospectos, y las promociones que aplica la app.",
        claves: ["cliente.gestionar", "promocion.gestionar"],
      },
      {
        id: "productos",
        nombre: "Productos y precios",
        explicacion: "Dar de alta y editar productos, y cambiar las listas de precios.",
        claves: ["producto.gestionar", "precio.gestionar"],
      },
      {
        id: "vendedores",
        nombre: "Vendedores y vehículos",
        explicacion: "Dar de alta y editar vendedores (y su contraseña de la app) y vehículos.",
        claves: ["vendedor.gestionar", "vehiculo.gestionar"],
      },
      {
        id: "motivos",
        nombre: "Motivos y campos de egreso",
        explicacion: "Cambiar los motivos de visita y de merma, y los gastos que usa el vendedor en la app.",
        claves: ["motivo_visita.gestionar", "motivo_merma.gestionar", "campo_egreso.gestionar"],
      },
    ],
  },
  {
    titulo: "Información",
    permisos: [
      {
        id: "reportes",
        nombre: "Reportes",
        explicacion: "Ver todos los reportes y descargarlos en Excel.",
        claves: ["reportes.ver"],
      },
      {
        id: "analisis",
        nombre: "Análisis de Cliente",
        explicacion: "Ver lo que compra un cliente, su merma, sus promociones y lo que debe.",
        claves: ["analisis_cliente.ver"],
      },
    ],
  },
  {
    titulo: "Administración",
    permisos: [
      {
        id: "usuarios",
        nombre: "Usuarios y perfiles",
        explicacion: "Dar de alta usuarios del portal y decidir qué puede hacer cada perfil.",
        claves: ["usuario.gestionar", "perfil.gestionar"],
      },
      {
        id: "sucursales",
        nombre: "Sucursales",
        explicacion: "Dar de alta y editar sucursales, y prender el control de inventario en la app.",
        claves: ["sucursal.gestionar"],
      },
    ],
  },
];

/** Finanzas (escondida del menú) y los que hoy no abren nada. Prender o apagar un grupo no los toca. */
export const CLAVES_ESCONDIDAS: readonly string[] = [
  "flujo_efectivo.ver",
  "gasto.ver",
  "tesoreria.ver",
  "tesoreria.gestionar",
  "almacen_general.gestionar",
  "almacen_sucursal.gestionar",
  "merma.gestionar",
  "prospecto.gestionar",
];

export type EstadoPermiso = "si" | "no" | "parcial";

export function estadoDe(p: PermisoAgrupado, tiene: ReadonlySet<string>): EstadoPermiso {
  const n = p.claves.filter((c) => tiene.has(c)).length;
  return n === 0 ? "no" : n === p.claves.length ? "si" : "parcial";
}

/**
 * Las secciones con las claves que la base tiene (una que no exista no estorba al palomear) y, si trae
 * una sin agrupar, "Otros" con cada una suelta: nada se queda sin poder asignarse.
 */
export function seccionesDe(catalogo: readonly { clave: string; descripcion: string | null }[]): SeccionPermisos[] {
  const existen = new Set(catalogo.map((p) => p.clave));
  const conocidas = new Set([...SECCIONES_PERMISOS.flatMap((s) => s.permisos.flatMap((p) => p.claves)), ...CLAVES_ESCONDIDAS]);
  const secciones = SECCIONES_PERMISOS.map((s) => ({
    titulo: s.titulo,
    permisos: s.permisos.map((p) => ({ ...p, claves: p.claves.filter((c) => existen.has(c)) })).filter((p) => p.claves.length > 0),
  })).filter((s) => s.permisos.length > 0);
  const sueltas = catalogo.filter((p) => !conocidas.has(p.clave));
  if (sueltas.length === 0) return secciones;
  return [
    ...secciones,
    {
      titulo: "Otros",
      permisos: sueltas.map((p) => ({ id: p.clave, nombre: p.descripcion || p.clave, explicacion: "", claves: [p.clave] })),
    },
  ];
}
