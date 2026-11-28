# Reportes fijos (Información → Reportes) — diseño

Fecha: 2026-11-28 · Rama: `feature/reportes-fijos` · Backend + portal (Roberto). La tablet no cambia.

## Para qué
El tío saca **todos** sus Excel de *Información → Reportes* del sistema viejo y lo que más usa son las **ventas por producto,
por vendedor y por cliente** (vault, *Estado del proyecto*, pieza 4). Esta pieza pone esa pantalla en el portal nuevo: **las
mismas 9 pestañas del viejo**, con sus columnas y filtros, más ordenada y sin sus fallas. Es solo lectura.

## Fuentes
- Revisión del viejo en vivo (2026-11-28, solo lectura, Tijuana, semana del 20 al 27 nov): `/Informacion/Reportes`, controlador
  `Scripts/Areas/Informacion/Controllers/Reportes.js`. Vault: *Sistema viejo del cliente*, *Estadísticas y Reportes*.
- Roberto, 2026-11-28: "que sea nomás Reportes y que estén las pestañas y los filtros, que sean las mismas pestañas"; aprobó la
  maqueta (`scratchpad` de la sesión, no está en el repo) con las 3 mejoras; "quita Kilometraje hasta que ellos lo pidan";
  Kilometraje y Clientes nuevos se **ocultan** (el código se queda).

## Cómo es el viejo (lo que se copia y lo que no)
- Una pantalla, 9 pestañas: Ventas en General · Ventas por Producto · Ventas Desglosadas · Cobranza · Cuentas por Cobrar ·
  Cuentas por Cobrar Detallado · Merma · Promoción · Prospectos. Filtros en un panel lateral **escondido** (Cliente, Vendedor,
  De, Hasta; Folio y Producto en algunas), Buscar y un ícono de Excel. Cada pestaña enseña solo sus filtros.
- **Fallas que no se copian:** "De" vacío por omisión trae **todo el historial** (8,211 renglones, lento); páginas de 20;
  total arriba; "Por producto" no da el total del rango (124 renglones día×producto en una semana); "General" y "Por producto"
  no cuadran entre sí (21,784 vs 21,818 piezas la misma semana); el Excel grande sale **en partes**.

## Decisiones
- **D1. Una pantalla** *Información → Reportes* (`/informacion/reportes`, la dirección que ya existe), `EncabezadoPantalla`
  "Reportes" + "Los reportes del negocio por rango de fechas. Cada pestaña se descarga en Excel tal como se ve." y `Pestanas`
  con las 9, en el orden del viejo, nombres: *Ventas en General · Ventas por Producto · Ventas Desglosadas · Cobranza ·
  Cuentas por Cobrar · CxC Detallado · Merma · Promoción · Prospectos*. La pestaña va en la URL (`?pestana=`); una
  desconocida cae a la primera. Sucursal del menú lateral (con **Todas** se agrega la columna Sucursal donde aplique). Cabe a
  1366 px sin desplazar la página de lado (las 9 pestañas en un renglón).
- **D2. Filtros a la vista**, en una barra arriba de la tabla (no escondidos), **solo los de cada pestaña** (los mismos del
  viejo): fechas en todas; Vendedor y Cliente en las de ventas, Cobranza, CxC Detallado, Merma y Promoción; Folio en
  Desglosadas y Cobranza; Producto en Merma y Promoción; Vendedor en Prospectos. Fechas = `FiltroFechas` (Desde/Hasta, atajos
  Hoy · Ayer · Esta semana · Este mes, **Mostrar**), por omisión **este mes** (nunca vacío), `hasta` > hoy de Tijuana = 400,
  máximo 366 días. Vendedor: lista de vendedores de la sucursal (incluye dados de baja: es historia) + "Oficina" (venta de
  mostrador / cobro sin vendedor) en las pestañas donde existe. Cliente: buscador (como Procesos). Se consulta al entrar y al
  picar Mostrar; los filtros no consultan solos. Cambiar de pestaña conserva fechas, vendedor y cliente y consulta la nueva.
- **D3. Excel** (`BotonExcel` + `lib/excel`, ya existen): cada pestaña baja **lo que se ve** (mismos filtros, mismas columnas,
  con sus totales) en **un solo archivo**. Es el único lugar del portal con Excel (regla de CLAUDE.md).
- **D4. Tablas sin páginas**, total **abajo**, columnas del viejo. Un tope por seguridad en las pestañas de renglón suelto
  (Desglosadas, CxC Detallado, Merma, Promoción, Prospectos): más de **5,000** renglones = aviso "Son más de 5,000 renglones;
  acota las fechas." y no se pinta la tabla (los totales sí). *(Decisión de Claude.)*
- **D5. Permiso** `reportes.ver` (ya existe) para toda la pantalla y sus endpoints. Sin migración.
- **D6. Kilometraje y Clientes nuevos se ocultan**: salen de la pantalla (ya no hay lista de reportes); sus páginas y
  endpoints se quedan (como Tesorería, `oculto`), por si el tío los pide.

## Las pestañas (columnas · fuente)
Todo **vivo** (ventas, líneas, cobros, abonos, movimientos y procesos sin `deleted_at`). Ventas por la **sucursal de la
venta**; cuentas por cobrar por la **sucursal del cliente** (como T-22). Dinero en centavos en la API; piezas enteras.

1. **Ventas en General** — Fecha · Presentación (tamaño) · Piezas · Monto, agrupado **por día** con renglón "Total del día"
   (mejora) y **Total** del rango abajo. Piezas = `cantidad` vendida (sin promoción: esas van en Promoción); Monto = importe de
   la línea. Un renglón por (día, tamaño) con `claveTamano`/`compararTamano`. Filtros vendedor/cliente.
2. **Ventas por Producto** — selector **Todo el rango | Por día** (mejora; por omisión *Todo el rango*). *Todo el rango*:
   Producto · Piezas · Monto, agrupado por tamaño (renglón de tamaño + productos), Total. *Por día*: Fecha · Producto · Piezas ·
   Monto, por día y dentro por tamaño (como el viejo). **Cuadra con Ventas en General** (misma consulta base). Picar un
   producto abre sus notas del rango (las mismas filas de Desglosadas filtradas a esa presentación, con las piezas de ella).
3. **Ventas Desglosadas** — Fecha · Folio · Cliente · Vendedor · Piezas · Total · **Pendiente** (mejora, ámbar si > 0), una
   nota por renglón, de la más reciente a la más vieja; Total abajo (n.º de notas, piezas, total, pendiente). Picar el folio
   abre el detalle de la nota (el de Procesos → Notas, de solo lectura, en una `Ventana`). Filtro Folio = folio exacto (ignora
   fechas, como Notas). Cualquier status de la venta (como T-49).
4. **Cobranza** — Fecha · Cobranza total · Contado · % · Crédito · % · Vendedores · % · Oficina · %, un renglón por **día de
   pago**, Total abajo. Contado = abonos `venta_contado` de ventas vivas; Crédito = cobros vivos de origen `cobro`; **nunca**
   `saldo_favor`; todas las formas de pago. Vendedores = con vendedor; Oficina = sin vendedor (mostrador o cobro de la oficina).
   Es la **misma lectura** que Flujo diario / Tesorería (`cobranza-tesoreria.repository`), no una nueva. Picar el día abre los
   cobros de ese día (Hora · Cliente · Folio(s) · Quién cobró · Forma de pago · Monto). Filtro Folio = solo lo cobrado a esa nota.
5. **Cuentas por Cobrar** — Al día · Total · Sin vencer · % · Vencido · %, un renglón **por cada día del rango** (incluye
   domingos, como el viejo), del más reciente al más viejo: lo que se debía **al cierre de ese día** = notas vivas a crédito con
   fecha ≤ día, menos sus abonos vivos con `fecha_pago` ≤ día; vencida si el día > fecha + días de crédito del cliente (la regla
   de T-22). Cuenta perdida no cuenta. Solo filtro de fechas.
6. **CxC Detallado** — Cliente · Vendedor · Días de crédito · Fecha · Folio · Pendiente · **Días para vencer** (negativo =
   vencida, en rojo): notas **creadas en el rango** que **hoy** tienen saldo (como el viejo: la suma de su Pendiente = la de
   Desglosadas). Total abajo. Filtros vendedor/cliente.
7. **Merma** — Fecha · Cliente · Vendedor · Merma recibida · Producto que se le dio · Piezas (recibidas): la **merma del
   cliente**, un renglón por movimiento: de la tablet (`movimiento_inventario` `merma_cliente`) y de Procesos (merma "de este
   cliente"). Recibida y entregada como texto ("Jamaica 500 ml × 3, …"). No entra merma del vehículo/almacén ni consumo (el
   viejo solo lista la de clientes). Filtro Producto = movimientos que recibieron ese producto. Total de piezas abajo.
8. **Promoción** — Fecha · Cliente · Vendedor · Producto · Piezas: piezas regaladas, un renglón por (nota o proceso,
   presentación): `cantidad_promocion` de líneas vivas de ventas vivas + Procesos `promocion`. Filtro Producto. Total abajo.
9. **Prospectos** — Prospecto / Cliente · Vendedor · Fecha de alta · ¿Ya es cliente?: prospectos capturados en el rango (por
   la app o el portal), con quién lo capturó y si ya se convirtió en cliente. Filtro Vendedor.

## Precisiones (decisiones de Claude tras la revisión del diseño; Roberto puede cambiarlas)
- **P1. Cuentas por Cobrar se calcula con los datos de hoy**, como el viejo (lee sus tablas actuales): si después se borra un
  cobro (T-34) o se edita una venta (T-17), los días pasados cambian. Una nota que **hoy** está en cuenta perdida no cuenta en
  ningún día. El plazo es el **actual** del cliente (`plazo_credito_dias`), la misma regla de vencimiento de T-22 aplicada a
  cada día. Por sucursal del cliente.
- **P2. Prospectos**: un renglón por `cliente` creado en el rango (`created_at` en Tijuana) que nació como prospecto: los de
  la app (`sync_operacion` tipo `prospecto` con `entidad_id` = cliente, como el reporte de Clientes nuevos) y los del portal
  (`tipo` hoy `prospecto` o con `alta_cliente_en`, sin operación de la app). Vendedor = el de la operación de la app;
  sin ella = **"Oficina"**. "¿Ya es cliente?" = `tipo = 'cliente'` ("Sí"/"No"). El filtro Vendedor acepta "Oficina". Sucursal
  del cliente; dados de baja también salen (es historia).
- **P3. Sucursal y "Oficina"** (como Tesorería/Flujo diario): Contado por la sucursal **de la venta**; Crédito por la **del
  cliente** del cobro. "Oficina" en Cobranza = cobro con `vendedor_id` null y abono de contado de una venta sin vendedor
  (mostrador). Merma y Promoción de Procesos por `proceso_oficina.sucursal_id` (vendedor null = "Oficina"); de la tablet por
  `movimiento_inventario.sucursal_id`; Promoción de ventas por la sucursal de la venta.
- **P4. Ventas en General / por Producto**: Monto = importe guardado de la línea viva (lo que suma el total de la nota; la
  promoción no tiene importe), **cualquier status** incluida cuenta perdida (como T-49). Las dos pestañas y la "Piezas" de
  Desglosadas salen de **una misma consulta base** (se reutiliza o se amplía `reporte-ventas.repository` de T-49, no se
  duplica) y una prueba e2e comprueba que cuadran.
- **P5. Cobranza lee las mismas tablas con los mismos criterios** que `cobranza-tesoreria.repository` (contado = abonos
  `venta_contado` vivos de ventas vivas; crédito = `cobro` vivo de origen `cobro`; nunca `saldo_favor`), en una consulta
  propia que además filtra por vendedor, cliente y folio; **no se toca** la de Tesorería (agrupa solo por día, sucursal y
  método). Una e2e compara el total del día contra `CobranzaTesoreriaRepository.porDia`. "Folio(s)" del detalle = los
  folios de las notas que tocó ese cobro (`cobranza_abono` → `venta_nota`); con filtro Folio, el crédito suma solo los
  abonos a esa nota.
- **P6. Merma**: el filtro Producto deja los movimientos que **recibieron o entregaron** ese producto. "Vendedor" de un
  proceso sin vendedor = "Oficina".
- **P7. Tope y Excel**: la pantalla no pinta más de 5,000 renglones (aviso para acotar); el **Excel sí baja todo** hasta
  50,000 (pide al servidor sin el tope de pantalla); más de 50,000 = aviso de acotar las fechas.
- **P8. La `page.tsx` de `/informacion/reportes` se reemplaza** por la de pestañas; `/informacion/reportes/kilometraje` y
  `/clientes-nuevos` se quedan sin enlace (nadie las enlaza; `nav-config.ts` no cambia: "Reportes" ya apunta a la pantalla).
  `components/reportes/lista-reportes.tsx` se borra.

## Fuera de alcance
SIG (eliminado), Análisis Cliente (otra pieza), Kilometraje y Clientes nuevos (ocultos), gráficas, comparar periodos.

## Nube
Sin migración. Backend y portal juntos.

## Pruebas
Reglas puras con unit (agrupación por tamaño/día, totales, porcentajes, deuda al cierre del día, vencimiento). e2e por
endpoint: vivas vs borradas, sucursal de la venta vs del cliente, filtros, Oficina, folio, saldo a favor fuera de Cobranza,
cuenta perdida fuera, fechas inválidas/futuras/>366, tope de 5,000, 403 sin `reportes.ver` y alcance (atado a otra = 403).
Ventas en General y por Producto cuadran. Portal: pestañas, filtros por pestaña, Excel por pestaña, aviso del tope; navegador
a 1366 px.
