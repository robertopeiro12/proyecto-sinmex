# Reportes fijos — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** *Información → Reportes* con las 9 pestañas del sistema viejo (ventas, cobranza, cuentas por cobrar, merma,
promoción, prospectos), filtros a la vista y Excel por pestaña.

**Architecture:** Backend: un controlador nuevo `ReportesFijosController` (prefijo `reportes`, permiso `reportes.ver`) en
`modules/estadisticas/`, con reglas puras en `reglas-reportes-fijos.ts`, consultas en `reportes-fijos.repository.ts` y el
servicio `reportes-fijos.service.ts`. Portal: `/informacion/reportes` pasa a ser una pantalla con `Pestanas`, una barra de
filtros que cambia por pestaña y una tabla por pestaña; tipos duplicados en `lib/reportes-fijos.ts`.

**Tech Stack:** NestJS + Kysely (`sql`), Postgres; Next.js + Vitest + Testing Library; `lib/excel`.

**Spec:** `docs/superpowers/specs/2026-11-28-reportes-fijos-design.md` (D1–D6, pestañas 1–9, precisiones P1–P8).

## Global Constraints

- Todo **vivo**: `deleted_at is null` en venta, línea, abono, cobro, movimiento, proceso y sus líneas.
- Dinero en **centavos enteros** en la API (`aCentavos` de `sincronizacion/dinero`); piezas enteras.
- Ventas por la **sucursal de la venta**; CxC y Prospectos por la **del cliente**; Cobranza: contado por la de la venta,
  crédito por la del cliente; Merma y Promoción de la tablet por `movimiento_inventario.sucursal_id`, de Procesos por
  `proceso_oficina.sucursal_id`.
- Alcance con `resolverAlcance`/`normalizarSucursalPedida` (`sucursales/alcance-sucursal.ts`), como `ReporteVentasService`:
  atado a otra sucursal = **403**; `todas` o sin sucursal = todas para un General.
- Fechas: `desde`/`hasta` `AAAA-MM-DD` obligatorias; `validarRango` (`estadisticas/reglas-kilometraje.ts`, tope 366 días)
  y `hasta` > `hoyEnTijuana()` (`sincronizacion/operaciones.ts`) = 400 "La fecha final no puede ser futura.".
- `vendedor` = uuid u `oficina` (otro = 400 "El vendedor no es válido."); `cliente`/`producto`/`presentacion` = uuid
  (otro = 400); un vendedor o cliente ajeno simplemente no trae filas (no es 404).
- Tope: pestañas de renglón suelto devuelven `tope: 5000` y `renglones: []` si pasan de 5,000 (pantalla), o con
  `excel=1` hasta 50,000 (`tope: 50000` y `renglones: []` si pasan). Con `tope` puesto por 50,000, `totales` = `null`.
- "Oficina" = sin vendedor (`vendedor_id` null). Mismo texto en tabla y Excel.
- Portal: piezas comunes de `components/ui/` (`EncabezadoPantalla`, `EstadoPantalla`, `Pestanas`, `FiltroFechas` con
  `children`/`acciones`, `SelectorSegmentado`, `Tabla`/`Th`/`Td`/`TdMonto`/`CajaTabla`, `Ventana`, `Aviso`, `BotonExcel`),
  formatos de `lib/formato.ts`, tamaños con `claveTamano`/`compararTamano` de `lib/cortes.ts`. Cabe a **1366 px** sin
  desplazamiento horizontal de la página; las 9 pestañas en un renglón.
- Tipos duplicados backend ↔ portal: si cambias uno, cambia el otro en el mismo commit.
- Sin migración. No tocar `apps/tablet`. No `window.confirm`.

## Review Focus

1. **Ventas en General, por Producto y Desglosadas no cuadran** con los mismos filtros → deben salir de la misma lectura de
   líneas; e2e lo comprueba (Tarea 2).
2. **Cobranza distinta de Tesorería/Flujo diario** el mismo día y sucursal → e2e compara contra
   `CobranzaTesoreriaRepository.porDia` (Tarea 3).
3. **Cuentas por Cobrar lenta con un año** (generate_series × notas) → una sola consulta con abonos acumulados por nota;
   e2e con 366 días responde (Tarea 3).
4. **Un vendedor o cliente filtrado deja fuera "Oficina"** o al revés → e2e por pestaña con `vendedor=oficina` (Tareas 2–4).
5. **Cambiar de pestaña con un filtro que la nueva no tiene** (p. ej. Folio puesto y pasar a Cuentas por Cobrar) → el
   filtro que no aplica no se manda; prueba de portal (Tarea 6).

---

### Tarea 1: Reglas puras y consulta común

**Files:**
- Create: `apps/backend/src/modules/estadisticas/reglas-reportes-fijos.ts`, `reglas-reportes-fijos.spec.ts`
- Create: `apps/backend/src/modules/estadisticas/dto/reportes-fijos.dto.ts`

**Interfaces — Produces (tipos y funciones; los usan las Tareas 2–5):**
```ts
export type FiltroVendedor = { tipo: 'todos' } | { tipo: 'oficina' } | { tipo: 'vendedor'; id: string };
export interface ConsultaReporte { desde: string; hasta: string; codigoSucursal: string | null;
  vendedor: FiltroVendedor; clienteId: string | null; folio: string | null; productoId: string | null;
  presentacionId: string | null; excel: boolean }
export const TOPE_PANTALLA = 5000; export const TOPE_EXCEL = 50000;
export function interpretarVendedor(crudo: string | undefined): FiltroVendedor; // lanza BadRequest
export function aplicarTope<T>(filas: T[], excel: boolean): { renglones: T[]; tope: number | null };
// filas trae hasta TOPE_EXCEL + 1; con excel=false y > 5000 → [] y 5000; > 50000 → [] y 50000.

export interface TotalVentas { piezas: number; montoCentavos: number }
export interface LineaVentas { fecha: string; presentacionId: string; productoId: string; producto: string;
  volumen: string; piezas: number; montoCentavos: number }   // ya agrupada por (fecha, presentación)
export interface VentasGeneral { desde: string; hasta: string;
  dias: { fecha: string; renglones: ({ volumen: string } & TotalVentas)[]; total: TotalVentas }[]; total: TotalVentas }
export function ventasEnGeneral(desde: string, hasta: string, lineas: LineaVentas[]): VentasGeneral;
// días de más reciente a más viejo; tamaños con compararTamano; tamaño = volumen tal cual (el primero visto por clave).
export type VistaProducto = 'rango' | 'dia';
export interface RenglonProducto extends TotalVentas { presentacionId: string; productoId: string; producto: string }
export interface GrupoTamano { volumen: string; renglones: RenglonProducto[]; total: TotalVentas }
export interface VentasProducto { desde: string; hasta: string; vista: VistaProducto;
  grupos: { fecha: string | null; tamanos: GrupoTamano[]; total: TotalVentas }[]; total: TotalVentas }
export function ventasPorProducto(desde: string, hasta: string, vista: VistaProducto, lineas: LineaVentas[]): VentasProducto;
// 'rango' = un solo grupo con fecha null; 'dia' = un grupo por día (desc). Dentro: tamaños por compararTamano y
// productos alfabéticos (localeCompare 'es').

export interface DiaCobranza { fecha: string; contadoCentavos: number; creditoCentavos: number;
  vendedoresCentavos: number; oficinaCentavos: number; totalCentavos: number }
export interface MovCobranza { fecha: string; tipo: 'contado' | 'credito'; conVendedor: boolean; montoCentavos: number }
export function cobranzaPorDia(movs: MovCobranza[]): { dias: DiaCobranza[]; total: Omit<DiaCobranza, 'fecha'> };

export interface NotaParaCxc { fecha: string; montoCentavos: number; plazoDias: number | null;
  abonos: { fechaPago: string; montoCentavos: number }[] }
export interface DiaCxc { fecha: string; totalCentavos: number; sinVencerCentavos: number; vencidoCentavos: number }
export function cxcPorDia(desde: string, hasta: string, notas: NotaParaCxc[]): DiaCxc[];
// Referencia pura (la usa la prueba de la consulta SQL de la Tarea 3): por cada día D del rango (desc), saldo de la nota
// = monto − abonos con fechaPago ≤ D, solo notas con fecha ≤ D y saldo > 0; vencida si plazo != null y D > fecha + plazo.
export function diasParaVencer(fecha: string, plazoDias: number | null, hoy: string): number | null;
export function textoLineas(lineas: { producto: string; volumen: string; piezas: number }[]): string;
// "Horchata 1 L × 2, Jamaica 500 ml × 3": orden por producto y luego compararTamano; '' si no hay.
```
`dto/reportes-fijos.dto.ts`: `ConsultaReportesFijosDto` con `desde`, `hasta` (`@Matches(/^\d{4}-\d{2}-\d{2}$/)`, mismos
mensajes que `ReporteVentasDto`), opcionales `sucursal`, `vendedor`, `cliente`, `folio`, `producto`, `presentacion`,
`vista` (`@IsIn(['rango','dia'])`), `excel` (`@IsIn(['1'])`), y `ConsultaCobrosDiaDto` = lo mismo + `fecha` obligatoria
(formato `AAAA-MM-DD`). `cliente`/`producto`/`presentacion` con `@IsUUID('all', { message: 'El … no es válido.' })`.

- [ ] **Paso 1: pruebas** en `reglas-reportes-fijos.spec.ts`:
  - `ventasEnGeneral`: dos días y tres tamaños (`'500 ml'`, `'1 L'`, `'355 ml'`): días desc, tamaños 355 ml, 500 ml, 1 L,
    `total` del día y del rango = suma; dos presentaciones del mismo tamaño se suman en un renglón.
  - `ventasPorProducto` 'rango': mismo tamaño agrupa productos alfabéticos; `total` = el de `ventasEnGeneral` con las
    mismas líneas (cuadran). 'dia': un grupo por día desc con su total.
  - `cobranzaPorDia`: contado con vendedor 100 + crédito sin vendedor 50 el mismo día → contado 100, crédito 50,
    vendedores 100, oficina 50, total 150; días desc; total general.
  - `cxcPorDia`: nota del 1 nov por 1000 centavos, plazo 7, abono de 400 el 5 nov; rango 4–10 nov → 4 nov: total 1000 sin
    vencer; 5 nov: 600 sin vencer; 8 nov (1+7 = 8, no vencida): 600 sin vencer; 9 nov: 600 vencido; nota con plazo null
    nunca vencida; nota con fecha posterior al día no cuenta; saldo 0 no cuenta.
  - `diasParaVencer('2026-11-23', 7, '2026-11-28')` = 2; plazo null = null; vencida → negativo.
  - `interpretarVendedor`: `undefined`/`''` todos; `'OFICINA'` oficina; uuid en mayúsculas → id en minúsculas; `'x'` 400.
  - `aplicarTope`: 5001 filas sin excel → `[]`, 5000; con excel → las 5001, null; 50001 con excel → `[]`, 50000.
  - `textoLineas`: orden y formato exacto del ejemplo de arriba.
- [ ] **Paso 2:** `npm test --workspace=apps/backend -- reglas-reportes-fijos` → falla (no existe).
- [ ] **Paso 3:** implementar las funciones (puras, sin Nest salvo `BadRequestException` en `interpretarVendedor`) y el DTO.
  `compararTamano`/`claveTamano` se importan de `../produccion/reglas-corte`.
- [ ] **Paso 4:** la prueba pasa; `npm run lint --workspace=apps/backend`.
- [ ] **Paso 5:** commit "Reportes fijos: reglas puras".

### Tarea 2: Ventas (General, por Producto, Desglosadas, notas de un producto)

**Files:**
- Create: `apps/backend/src/modules/estadisticas/reportes-fijos.repository.ts`, `reportes-fijos.service.ts`,
  `reportes-fijos.controller.ts`; Modify: `estadisticas.module.ts`
- Test: `apps/backend/test/reportes-fijos-ventas.e2e-spec.ts`

**Interfaces:**
- Consumes: Tarea 1.
- Produces (endpoints, todos `@RequierePermiso('reportes.ver')`, con `ConsultaReportesFijosDto`):
  - `GET /reportes/ventas-general` → `VentasGeneral`
  - `GET /reportes/ventas-producto?vista` → `VentasProducto` (vista por omisión `rango`)
  - `GET /reportes/ventas-desglosadas` → `VentasDesglosadas`
  - `GET /reportes/ventas-producto/notas?(presentacion|producto)` → `VentasDesglosadas` (ninguno o los dos = 400
    "Elige un producto o una presentación.")
  ```ts
  export interface NotaDesglosada { ventaNotaId: string; fecha: string; folio: string; cliente: string;
    vendedor: string | null; sucursalCodigo: string; piezas: number; totalCentavos: number; pendienteCentavos: number }
  export interface VentasDesglosadas { desde: string; hasta: string; notas: NotaDesglosada[];
    totales: { notas: number; piezas: number; totalCentavos: number; pendienteCentavos: number } | null; tope: number | null }
  ```
  - Servicio: `ReportesFijosService.consulta(usuarioId, dto): Promise<ConsultaReporte>` (valida y resuelve alcance; la
    usan todas las tareas) y un método por endpoint.
  - Repositorio: `lineasVentas(c: ConsultaReporte): Promise<LineaVentas[]>` y
    `notas(c: ConsultaReporte, limite: number): Promise<NotaDesglosada[]>`.

- [ ] **Paso 1: e2e** (sucursales propias del archivo, p. ej. `RA`/`RB`, para no chocar con otros e2e; datos con
  `apoyo-cobros.ts` donde haya cobros):
  - venta viva con 2 líneas (una borrada) + venta borrada → solo cuentan la viva y su línea viva.
  - `ventas-general` y `ventas-producto` (rango y día) dan el **mismo** `total` y la suma de `piezas` de `ventas-desglosadas`
    es igual.
  - venta con `cantidad_promocion` → no suma piezas ni monto.
  - `vendedor=oficina` trae solo la venta sin vendedor; `vendedor=<id>` solo la suya; `cliente=<id>` solo la suya.
  - `folio` en desglosadas trae esa nota aunque esté fuera del rango de fechas.
  - pendiente = total − abonos vivos (una nota con abono borrado conserva el saldo).
  - `ventas-producto/notas?presentacion=` trae la nota con las piezas de esa presentación; sin ninguno = 400.
  - más de 5,000 notas no se siembra: el tope se prueba en unit (Tarea 1).
  - sucursal ajena para un atado = 403; sin `reportes.ver` = 403; `hasta` futuro = 400; rango de 367 días = 400.
- [ ] **Paso 2:** `npm run test:e2e --workspace=apps/backend -- reportes-fijos-ventas` → falla.
- [ ] **Paso 3:** implementar. `lineasVentas`: una consulta sobre `venta_nota_detalle` viva (`cantidad > 0`) de
  `venta_nota` viva, `group by fecha, presentación` con `sum(cantidad)` y `sum(round(cantidad * precio * 100))`, filtros de
  `ConsultaReporte` (sucursal por `vn.sucursal_id`; producto/presentación sobre la línea). `notas`: una fila por nota con
  piezas de sus líneas vivas (restringidas a la presentación/producto cuando se pide), total = `monto_total`,
  pendiente = `greatest(monto_total − abonos vivos, 0)`, orden fecha desc, folio desc, `limit limite`. Con `folio` se
  ignoran fechas (folio exacto, sin espacios, en mayúsculas). El servicio pide `TOPE_EXCEL + 1` y aplica `aplicarTope`.
- [ ] **Paso 4:** e2e pasa; unit, lint y `npx tsc --noEmit -p apps/backend` limpios.
- [ ] **Paso 5:** commit "Reportes fijos: ventas".

### Tarea 3: Cobranza y Cuentas por Cobrar

**Files:**
- Modify: `reportes-fijos.repository.ts`, `reportes-fijos.service.ts`, `reportes-fijos.controller.ts`
- Test: `apps/backend/test/reportes-fijos-cobranza.e2e-spec.ts`

**Interfaces — Produces:**
- `GET /reportes/cobranza` → `{ desde; hasta; dias: DiaCobranza[]; total: Omit<DiaCobranza,'fecha'> }`
- `GET /reportes/cobranza/dia?fecha&…filtros` (`ConsultaCobrosDiaDto`; `fecha` fuera del rango no importa: se usa sola) →
  `{ cobros: CobroDelDia[] }` con
  `CobroDelDia = { tipo: 'contado' | 'credito'; hora: string; cliente: string; folios: string[]; cobro: string | null;
  metodo: 'efectivo' | 'transferencia' | 'cheque'; montoCentavos: number; sucursalCodigo: string }` (`cobro` = nombre del
  vendedor, `null` = Oficina; `hora` `hh:mm` de Tijuana de `created_at`), orden por hora.
- `GET /reportes/cuentas-por-cobrar` → `{ desde; hasta; hoyEnTijuana; dias: DiaCxc[] }` (solo filtro de sucursal y fechas).
- `GET /reportes/cxc-detallado` → `{ desde; hasta; hoyEnTijuana; notas: NotaCxc[]; totales: { notas; pendienteCentavos } |
  null; tope }` con `NotaCxc = { ventaNotaId; cliente; vendedor: string | null; sucursalCodigo; diasCredito: number | null;
  fecha; folio; pendienteCentavos; diasParaVencer: number | null }`, orden fecha desc.

- [ ] **Paso 1: e2e:**
  - Cobranza: contado (abono `venta_contado` de venta con vendedor), crédito (cobro `cobro` sin vendedor), aplicación de
    saldo a favor (no cuenta), cobro borrado (no cuenta) → contado/crédito/vendedores/oficina correctos y **el total del día
    y sucursal = la suma de `CobranzaTesoreriaRepository.porDia`** para ese día y sucursal (instanciar el repo con la misma
    conexión).
  - crédito va por la sucursal del cliente aunque la venta sea de otra; contado por la de la venta.
  - `vendedor=oficina`, `cliente=`, `folio=` (con folio: crédito suma solo los abonos a esa nota; sin folio suma
    `cobro.monto`).
  - `cobranza/dia`: folios de un cobro que reparte entre 2 notas = las 2; orden por hora.
  - CxC: dos días del rango con un abono en medio dan saldos distintos; nota en `cuenta_perdida` no cuenta; nota de otra
    sucursal de cliente no cuenta; vencido según `plazo_credito_dias`; resultados = `cxcPorDia` (Tarea 1) con las mismas
    notas. Un rango de 366 días responde (sin tiempo fijo: que no truene).
  - CxC Detallado: nota creada en el rango con saldo sí, liquidada no, creada antes del rango no; `diasParaVencer`.
- [ ] **Paso 2:** e2e falla.
- [ ] **Paso 3:** implementar. Cobranza: una consulta `union all` (contado: `cobranza_abono` `venta_contado` vivo de venta
  viva; crédito: `cobro` vivo `origen = 'cobro'`, o con `folio` sus `cobranza_abono` vivos de origen `cobro` a esa nota)
  → `MovCobranza[]` → `cobranzaPorDia`. CxC: **una** consulta con `generate_series(desde, hasta)` y los abonos vivos
  acumulados por nota (no un query por día), notas vivas en `pendiente|abonado|liquidada` (no `cuenta_perdida`) con
  fecha ≤ día, saldo > 0, sucursal del cliente, plazo actual del cliente. CxC Detallado: notas vivas creadas en el rango,
  status `pendiente|abonado`, saldo actual > 0, sucursal del cliente, filtros vendedor/cliente, `aplicarTope`.
- [ ] **Paso 4:** e2e, unit, lint, tsc limpios; las e2e de Tesorería, Flujo de Efectivo y Flujo diario siguen verdes.
- [ ] **Paso 5:** commit "Reportes fijos: cobranza y cuentas por cobrar".

### Tarea 4: Merma, Promoción y Prospectos

**Files:**
- Modify: `reportes-fijos.repository.ts`, `reportes-fijos.service.ts`, `reportes-fijos.controller.ts`
- Test: `apps/backend/test/reportes-fijos-otros.e2e-spec.ts`

**Interfaces — Produces:**
- `GET /reportes/merma` → `{ desde; hasta; renglones: MermaRenglon[]; totales: { renglones; piezas } | null; tope }`,
  `MermaRenglon = { id; origen: 'app' | 'procesos'; fecha; cliente; vendedor: string | null; sucursalCodigo;
  recibida: string; entregada: string; piezas: number }` (`piezas` = recibidas; textos con `textoLineas`).
- `GET /reportes/promocion` → `{ …; renglones: PromocionRenglon[]; totales: { renglones; piezas } | null; tope }`,
  `PromocionRenglon = { fecha; cliente; vendedor: string | null; sucursalCodigo; producto: string; piezas;
  origen: 'venta' | 'procesos'; folio: string | null }` (`producto` = "Jamaica 500 ml").
- `GET /reportes/prospectos` → `{ …; renglones: ProspectoRenglon[]; totales: { renglones; clientes } | null; tope }`,
  `ProspectoRenglon = { clienteId; nombre; vendedor: string | null; sucursalCodigo; fechaAlta; esCliente: boolean;
  dadoDeBaja: boolean }`.
- Orden de las tres: fecha desc, luego cliente/nombre.

- [ ] **Paso 1: e2e:**
  - Merma: `movimiento_inventario` `merma_cliente` (recibido 3 Jamaica, entregado 3 Horchata) y Procesos `merma` con
    `merma_de = 'cliente'` sin vendedor → 2 renglones, el de Procesos con `vendedor: null`; `merma_trayecto`, consumo y
    Procesos de almacén **no** salen; borrados no salen; `producto=` deja el movimiento que recibió **o** entregó ese
    producto; `vendedor=oficina` solo el de Procesos.
  - Promoción: línea con `cantidad_promocion = 2` de venta viva + Procesos `promocion` 1 → 2 renglones; venta borrada no.
  - Prospectos: prospecto de la app (fila en `sync_operacion` tipo `prospecto` con `entidad_tabla = 'cliente'`) convertido
    → vendedor de la operación, `esCliente: true`; prospecto del portal (`tipo = 'prospecto'`, sin operación) →
    `vendedor: null`; cliente dado de alta directo como cliente en el portal **no** sale; fuera del rango no sale;
    `vendedor=oficina` solo el del portal.
- [ ] **Paso 2:** e2e falla.
- [ ] **Paso 3:** implementar. Prospecto = `cliente` con `created_at` (Tijuana) en el rango que tiene operación
  `prospecto` de la app **o** `tipo = 'prospecto'` hoy **o** `alta_cliente_en` más de 1 minuto después de `created_at`
  (se convirtió después); vendedor = el de la primera operación (como `reporte-clientes-nuevos.repository.ts`).
- [ ] **Paso 4:** e2e, unit, lint, tsc limpios.
- [ ] **Paso 5:** commit "Reportes fijos: merma, promoción y prospectos".

### Tarea 5: Portal — tipos, llamadas y Excel

**Files:**
- Create: `apps/portal/src/lib/reportes-fijos.ts`, `lib/reportes-fijos.test.ts`, `lib/reportes-fijos-excel.ts`,
  `lib/reportes-fijos-excel.test.ts`

**Interfaces — Produces:**
```ts
export type PestanaReporte = 'ventas-general' | 'ventas-producto' | 'ventas-desglosadas' | 'cobranza' |
  'cuentas-por-cobrar' | 'cxc-detallado' | 'merma' | 'promocion' | 'prospectos';
export const PESTANAS: { clave: PestanaReporte; etiqueta: string; filtros: FiltroReporte[] }[];
// etiquetas: "Ventas en General", "Ventas por Producto", "Ventas Desglosadas", "Cobranza", "Cuentas por Cobrar",
// "CxC Detallado", "Merma", "Promoción", "Prospectos". FiltroReporte = 'vendedor' | 'cliente' | 'folio' | 'producto'.
// filtros (spec D2): ventas-*: vendedor, cliente (+ folio en desglosadas); cobranza: vendedor, cliente, folio;
// cuentas-por-cobrar: ninguno; cxc-detallado: vendedor, cliente; merma y promocion: vendedor, cliente, producto;
// prospectos: vendedor.
export interface FiltrosReporte { desde: string; hasta: string; sucursal: string | null; vendedor: string | null;
  clienteId: string | null; folio: string; productoId: string | null }
export function consultaDe(p: PestanaReporte, f: FiltrosReporte, extra?: Record<string, string>): string;
// query string SOLO con los filtros de esa pestaña (no manda folio a Cobranza si no aplica, etc.); folio recortado y vacío = no se manda.
export function leerReporte<T>(p: PestanaReporte, f: FiltrosReporte, extra?: Record<string, string>): Promise<T>;
// GET /reportes/<p>?…; ventas-producto lleva extra.vista.
export function porcentaje(parte: number, total: number): number | null; // entero redondeado; null si total 0
// + los tipos de respuesta de las Tareas 1–4, copiados tal cual.
// + leerNotasDeProducto(objetivo, f), leerCobrosDelDia(fecha, f).
```
`lib/reportes-fijos-excel.ts`: `definicionExcelReporte(p, datos, f, etiquetas): DefinicionExcel` — título = etiqueta de la
pestaña; filtros = Sucursal, Rango ("01/11/2026 a 28/11/2026"), y los que estén puestos (Vendedor, Cliente, Folio,
Producto) con su nombre; mismas columnas que la tabla (pesos en pesos, no centavos; %), renglones de grupo/subtotal/total
como en la pantalla; `nombreArchivo` = `"<Etiqueta> <desde> a <hasta>"`.

- [ ] **Paso 1: pruebas:** `consultaDe` por pestaña (cuentas-por-cobrar no manda vendedor aunque esté puesto; folio vacío
  no viaja; `todas` viaja como `sucursal=todas`); `porcentaje(1037.5*100, 13185*100)` = 8; total 0 → null;
  `definicionExcelReporte` de Ventas en General (grupo por día, subtotal "Total del día", total) y de Cobranza (columnas
  con %).
- [ ] **Paso 2:** fallan. **Paso 3:** implementar. **Paso 4:** pasan; lint y tsc del portal.
- [ ] **Paso 5:** commit "Reportes fijos: portal, llamadas y Excel".

### Tarea 6: Portal — la pantalla, filtros y pestañas de ventas

**Files:**
- Create: `apps/portal/src/components/reportes/pantalla-reportes.tsx` (+ `.test.tsx`), `filtros-reporte.tsx`,
  `tabla-ventas-general.tsx`, `tabla-ventas-producto.tsx`, `tabla-ventas-desglosadas.tsx`, `ventana-nota.tsx`,
  `ventana-notas-producto.tsx`
- Modify: `apps/portal/src/app/(portal)/informacion/reportes/page.tsx` (pasa `sucursal` y `pestana` de `searchParams`)
- Delete: `apps/portal/src/components/reportes/lista-reportes.tsx` (y su prueba si existe)

**Interfaces:** Consumes Tarea 5. `PantallaReportes({ sucursal, pestana }: { sucursal: string | null; pestana: string | null })`.

- [ ] **Paso 1: pruebas** (`pantalla-reportes.test.tsx`, `apiFetch` simulado como en las demás pantallas):
  - sin `reportes.ver` → `EstadoPantalla` sin permiso; con él, las 9 pestañas con sus etiquetas, abre en la de la URL y una
    desconocida cae a "Ventas en General".
  - Ventas en General: consulta al entrar con este mes (del 1 a hoy de Tijuana); pinta días, tamaños, "Total del día" y
    "Total".
  - cambiar a Cuentas por Cobrar con vendedor y folio puestos: no se ven esos filtros y la llamada no los lleva.
  - Ventas por Producto: selector "Todo el rango | Por día" (por omisión rango) vuelve a pedir con `vista=dia`; picar un
    producto abre la ventana con sus notas.
  - Ventas Desglosadas: Pendiente > 0 en ámbar; picar el folio abre `ventana-nota` (líneas de `obtenerVenta`); con
    `tope: 5000` sale el aviso "Son más de 5,000 renglones; acota las fechas." y no la tabla.
  - Excel llama `exportarExcel` con la definición de la pestaña actual (con `excel=1` en las de renglón suelto).
- [ ] **Paso 2:** fallan. **Paso 3:** implementar:
  - `EncabezadoPantalla` "Reportes" + "Los reportes del negocio por rango de fechas. Cada pestaña se descarga en Excel tal
    como se ve."; `Pestanas` controladas; la pestaña se guarda en la URL (`router.replace` con `?pestana=` conservando
    `sucursal`).
  - `filtros-reporte.tsx`: `FiltroFechas` con `children` = los filtros de la pestaña (Vendedor: `select` "Todos",
    "Oficina" y `listarVendedores(sucursal)`; Cliente: `BuscadorCliente` variante `campo` con `listarClientes(sucursal,
    'todos')`; Folio: texto; Producto: `select` con `listarProductos()`), `acciones` = `BotonExcel`. Consulta al entrar,
    al picar Mostrar y al cambiar de pestaña (con el rango y filtros ya puestos).
  - Tablas con `table-fixed` + `colgroup`; total abajo; nombres de producto y folios como botón subrayado punteado.
  - Columna Sucursal solo con "todas" en Desglosadas.
- [ ] **Paso 4:** pasan; lint y tsc. Navegador a 1366 px contra la base local: las 9 pestañas en un renglón, sin scroll
  horizontal de página.
- [ ] **Paso 5:** commit "Reportes fijos: pantalla y pestañas de ventas".

### Tarea 7: Portal — las otras 6 pestañas y documentación

**Files:**
- Create: `components/reportes/tabla-cobranza.tsx`, `ventana-cobros-dia.tsx`, `tabla-cxc.tsx`, `tabla-cxc-detallado.tsx`,
  `tabla-merma.tsx`, `tabla-promocion.tsx`, `tabla-prospectos.tsx`
- Modify: `pantalla-reportes.tsx` (+ pruebas), `CLAUDE.md` (bloque "Reportes y Excel": la pantalla nueva, endpoints,
  fuentes, P1–P8 en una línea cada una, Kilometraje/Clientes nuevos ocultos)

- [ ] **Paso 1: pruebas:** Cobranza con % (`porcentaje`) y picar el día abre los cobros (Hora · Cliente · Folio(s) ·
  Cobró ("Oficina" si null) · Forma de pago · Monto); Cuentas por Cobrar con Vencido en rojo; CxC Detallado con días
  negativos en rojo; Merma (Fecha · Cliente · Vendedor · Merma recibida · Producto que se le dio · Piezas); Promoción;
  Prospectos ("Sí"/"No"); con "todas" la columna Sucursal en las de renglón suelto.
- [ ] **Paso 2:** fallan. **Paso 3:** implementar. **Paso 4:** pasan; lint, tsc; navegador a 1366 px por pestaña.
- [ ] **Paso 5:** commit "Reportes fijos: cobranza, cuentas por cobrar, merma, promoción y prospectos".
