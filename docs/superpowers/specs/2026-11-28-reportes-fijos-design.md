# Reportes (Información → Reportes) — diseño

Fecha: 2026-11-29 (reemplaza la versión del 2026-11-28, que copiaba las 9 pestañas del viejo) · Rama:
`feature/reportes-fijos` · Backend + portal (Roberto). La tablet no cambia. Sin migración.

## Para qué
El tío saca todos sus Excel de *Información → Reportes*. Su documento **"Módulo de Información"** (2026-11-26) dice qué
reportes quiere, qué columnas, qué filtros y cómo se exportan. Esta pieza hace **13 de sus 15 reportes**: los que salen de
datos que el sistema ya guarda. Es solo lectura.

## Fuentes
- Vault `90-Fuentes/Módulo de Información 2026-11-26 (fuente).md` (**manda**). Revisión del viejo en vivo (2026-11-28) solo
  como apoyo.
- Roberto, 2026-11-29: orden 1) estos 13 reportes, 2) Procesos (Kilometraje y Mantenimiento capturables, causa en la merma de
  Procesos; la app es de Mario), 3) Análisis de Cliente. Kilometraje y Mantenimiento se reportan en la pieza 2.
- Word **"Preguntas Reportes"** (2026-11-29): el tío contestó el mismo día (ver *Respuestas del tío*).
- Roberto, 2026-11-29: *Operación → Cuentas por Cobrar* **sale del menú** (oculta, el código se queda) cuando esta pieza
  tenga sus dos reportes de cuentas por cobrar.

## Generales (todos los reportes)
- **G1. Pantalla única** *Información → Reportes* (`/informacion/reportes`, reemplaza la lista actual; Kilometraje y Clientes
  nuevos sueltos se quedan sin enlace hasta la pieza 2). `EncabezadoPantalla` "Reportes" + "La información de todo lo que se
  captura. Cada reporte se descarga en Excel." Los 13 reportes van en **4 grupos** (pestañas) y, dentro, un selector:
  - **Ventas**: Ventas en General · Ventas por Producto · Ventas por Cliente
  - **Cobranza**: Cobranza · Cuentas por Cobrar · Cuentas por Cobrar Detallado · Cuentas Perdidas (reporte 14)
  - **Producto**: Merma · Retiro de Merma · Promociones · Consumo Propio · Producción/Compras
  - **Clientes**: Prospectos · Clientes
  El reporte elegido va en la URL (`?reporte=`); uno desconocido cae a Ventas en General. Cabe a 1366 px.
- **G2. Sucursal**: la del menú lateral; **Todas** = todas las sucursales (el tío: "información de todas las sucursales o
  por sucursal"). Con Todas, las tablas de renglón suelto llevan columna **Sucursal**.
- **G3. Filtros a la vista**, solo los que el tío pide para cada reporte (abajo). Fechas con `FiltroFechas` (Desde/Hasta,
  atajos, **Mostrar**), por omisión **este mes**; `hasta` > hoy de Tijuana = 400; máximo 366 días. Los filtros de lista
  que el tío pide "por default todos seleccionados" (presentación, producto, causa) son **listas de casillas** desplegables
  con todas palomeadas al inicio. Vendedor/usuario y cliente: un solo valor o "Todos". Se consulta al entrar y al picar
  Mostrar.
- **G4. Excel = base de datos**: cada reporte baja **un renglón por registro**, sin renglones de grupo ni subtotales, con la
  columna **Sucursal** siempre y en el **orden de columnas que pide el tío** para cada uno; un renglón Total al final cuando
  el reporte lo tiene. Un solo archivo (sin partes). Única pantalla con Excel (regla de CLAUDE.md).
- **G5. "Usuario"**: lo de la app = el **vendedor**; lo del portal = el **usuario que lo capturó** (en Procesos con
  vendedor, el vendedor; con Oficina, quien capturó). Ventas y cobros del portal sin vendedor = **"Administración"** (el
  tío lo llama así; hoy la pantalla dice "Oficina").
- **G6. Fechas** como "09-nov" en la pantalla (como los ejemplos del tío) y `AAAA-MM-DD` en el Excel.
- **G7.** Tablas sin páginas, total abajo. Tope de seguridad: más de **5,000** renglones en pantalla = aviso "Son más de
  5,000 renglones; acota las fechas." (el Excel sí baja hasta 50,000; más = aviso).
- **G8. Permiso** `reportes.ver` (ya existe) para toda la pantalla y sus endpoints. Todo **vivo** (`deleted_at is null`).
  Piezas regaladas por promoción **no** cuentan como vendidas (pregunta 2). Ventas por la sucursal **de la venta**.

## Los 13 reportes

### Ventas
1. **Ventas en General** — filtros: fechas, **presentación** (tamaño: 355 ml, 500 ml…; casillas, todas). Tabla: Fecha ·
   Presentación · Piezas Vendidas · Monto de la Venta, un renglón por (día, tamaño), Total. **Con Todas: un bloque "TODAS"
   (la suma) y debajo un bloque por cada sucursal** (el tío: "una radiografía rápida… por día"); con una sucursal, solo ese
   bloque. Excel: Fecha · Sucursal · Presentación · Piezas · Monto.
2. **Ventas por Producto** — filtros: fechas, presentación, **producto** (casillas, todas). Tabla agrupada **por día**
   (Fecha · Presentación · Producto · Piezas · Monto; Sucursal si Todas) y al final un bloque **Total** con la suma del rango
   por (presentación, producto) — lo que no se vendió un día no sale ese día (imagen 1 del tío). Excel: Fecha · Sucursal ·
   Presentación · Producto · Piezas · Monto.
3. **Ventas por Cliente** (antes "Desglosadas") — filtros: fechas, **vendedor**, **cliente**, presentación. Un renglón por
   **nota**: Fecha · (Sucursal) · Vendedor · Cliente · Folio de Venta · **una columna de piezas por cada tamaño** con ventas
   en el rango (agrupadas bajo "VENTAS") · Monto de la Venta; Total por columna. Vendedor de una venta de mostrador =
   "Administración". Excel: Fecha · Sucursal · Vendedor · Cliente · Folio · una columna por tamaño · Monto (sin el
   encabezado "VENTAS").
   Ventas en General, por Producto y por Cliente salen de **la misma lectura de líneas** y cuadran entre sí.

### Cobranza
4. **Cobranza** — filtros: fechas (sucursal del menú). Un renglón por **día de pago**: Fecha · Cobranza Total · Contado
   (monto, %) · Crédito (monto, %) · Vendedores (monto, %) · Administración (monto, %) · Efectivo (monto, %) ·
   Transferencia (monto, %), Total (con sus %). Definiciones (documento del tío):
   - **Contado** = abonos `venta_contado` (ventas de contado de la app y del portal, y el abono al vender); **Crédito** =
     cobros de notas (`cobro` de origen `cobro`, de la app o del portal). Contado + Crédito = Total.
   - **Vendedores** = con vendedor (la app, o el portal eligiendo un vendedor); **Administración** = sin vendedor.
   - **Efectivo / Transferencia**: **lo que cobra el vendedor en la app es siempre Efectivo** (el tío eligió C en la pregunta
     3: "vendedor no cobra transferencia ni cheque"); lo del portal va por la forma elegida y el cheque cuenta como
     Transferencia.
   - Nunca la aplicación de saldo a favor (no es dinero nuevo). Las mismas tablas y criterios que Tesorería/Flujo diario
     (una consulta propia; una e2e compara el total del día contra `CobranzaTesoreriaRepository.porDia`).
   - Contado por la sucursal de la venta; crédito por la del cliente. Excel: un renglón por día con Sucursal (ver C2).
5. **Cuentas por Cobrar** — **sin rango: una fecha** ("al cierre de", por omisión hoy) y sucursal. Al día · CxC Total · Sin
   Vencer · % · Vencido · %. Con Todas: un renglón por sucursal y el Total. Lo pendiente **a esa fecha** = notas vivas con
   fecha ≤ la elegida, menos sus abonos vivos con fecha de pago ≤ la elegida, si queda saldo. Vencida si la fecha elegida >
   fecha de venta + días de crédito del cliente. Cliente sin días de crédito = sin vencer. Cuenta perdida no cuenta
   (pregunta 5). Sucursal del cliente. Se calcula con los datos de hoy (un cobro borrado después cambia el pasado).
6. **Cuentas por Cobrar Detallado** — filtros: fecha (al cierre), cliente, casilla **"Solo vencidas"**. Arriba el mismo
   resumen del 5; abajo nota por nota: Fecha Venta · (Sucursal) · Folio · Cliente · Vendedor · Días de Crédito · Saldo x
   Cobrar · Días Vencidos (= fecha elegida − fecha de venta − días de crédito, pregunta 4; positivo en rojo), orden por
   fecha, sucursal, vendedor, cliente; Total. Excel: solo el detalle, con Sucursal.

14. **Cuentas Perdidas** (añadido 2026-11-29; Roberto aprobó, respondiendo al cliente: "¿habrá una manera de ver cuántas
    cuentas perdidas tuvimos en un año?") — filtros: fechas, vendedor (o Administración), cliente. Fecha · (Sucursal) ·
    Folio · Cliente · Vendedor ("Administración" si no tiene) · Monto de la nota · Monto perdido. Son las ventas vivas con
    `status = 'cuenta_perdida'` cuya **fecha de venta** cae en el rango (el sistema no guarda el día en que se marcó
    perdida: una nota al pie lo dice). Monto perdido = monto de la nota − sus abonos vivos (todas las fuentes), nunca
    negativo. Sucursal de la venta; orden por fecha, sucursal, vendedor, cliente. Total: conteo de notas en la columna Folio
    ("12 notas") y la suma de los dos montos. Excel plano con Sucursal y el mismo Total. `GET /reportes/informacion/
    cuentas-perdidas` (`reportes.ver`, mismo tope).

### Producto
7. **Merma** — filtros: fechas, usuario, cliente, **"Merma recibida / Toda"**, **causa** (casillas). Fecha · (Sucursal) ·
   Cliente · Usuario · Merma Recibida · Producto Bueno Cambiado · Cantidad · Causa, un renglón por **registro de merma**;
   Total de cantidad. Entran (pregunta 6): merma **de cliente** (app y Procesos "de este cliente"), **de almacén** (Registro
   de Operación y Procesos "de almacén"; Cliente = "Almacén") y **del vehículo** (app; Cliente = "Vehículo"). "Merma
   recibida" = solo las de cliente. Recibida y Cambiada como texto "Jamaica 500 ml × 3"; sin cambio = "N/A". Causa = el
   motivo de merma; Procesos aún no la pide = "Sin causa" (pieza 2). Cantidad = piezas recibidas.
8. **Retiro de Merma** — filtros: fechas, usuario, producto. Fecha · (Sucursal) · Usuario · Producto Retirado · Cantidad, un
   renglón por producto de cada retiro **autorizado** (el que se desechó); Total.
9. **Promociones** — filtros: fechas, usuario, **Cliente / Prospecto / Todos**, producto, presentación. Fecha · (Sucursal)
   · Usuario/Vendedor · Cliente/Prospecto · Producto · Presentación · Cantidad, un renglón por (nota o proceso, producto):
   piezas regaladas en ventas + Procesos "Promoción"; Total. Prospecto = el cliente sigue siendo prospecto hoy.
10. **Consumo Propio** — selector **Resumido | Detallado**. Resumido: filtros fechas, presentación; Fecha · Presentación ·
    Cantidad. Detallado: filtros fechas, presentación, producto, usuario; Fecha · Usuario · Producto · Presentación ·
    Cantidad. Fuentes: consumo de la app, del Registro de Operación y de Procesos. Total.
11. **Producción/Compras** — filtros: fechas, producto, presentación. Fecha · (Sucursal) · Usuario · Producto · Presentación
    · Cantidad, un renglón por producto de cada Entrada/Compra del Registro de Operación (los envíos no cuentan, como en
    Información de Producción); Total.

### Clientes
12. **Prospectos** — filtros: fechas, vendedor/usuario. Fecha Registro · (Sucursal) · Usuario/Vendedor · Nombre del
    Prospecto · Nombre del Encargado · Teléfono · Comentario General: los capturados en el rango (de la app, con su
    vendedor, o del portal, con quien lo capturó), aunque ya se hayan vuelto clientes.
13. **Clientes** — lo mismo que Prospectos, con: Fecha Registro · (Sucursal) · Usuario · Cliente · Nombre del Encargado ·
    Teléfono · ¿Factura? · Días de Crédito · Domicilio o ubicación (domicilio; si no hay, el enlace de Google Maps de su
    coordenada) · Comentario General: los dados de alta **como clientes** en el rango (la fecha y el usuario de alta de T-51;
    un prospecto convertido cuenta el día que se convirtió).

    **Dado de baja (2026-11-29).** Prospectos y Clientes incluyen a quien se dio de baja después (es historia); su nombre
    sale seguido de " (dado de baja)" en la tabla y en el Excel (`dadoDeBaja` en cada renglón).

## Precisiones (decisiones de Claude tras revisar el diseño; Roberto puede cambiarlas)
- **C1. Prospectos — quién y cuándo.** De la app: vendedor y fecha de la operación `prospecto` de `sync_operacion`
  (`ocurrido_en` en Tijuana, no la hora de subida). Del portal: la base **no guarda quién lo capturó** → Usuario "—" y
  fecha = `cliente.created_at`. (Guardarlo sería una migración: se deja para cuando se pida.) El filtro Usuario solo
  aplica a los de la app.
- **C2. Cobranza.** Contado = abonos `venta_contado`, **incluido el abono al vender** de una venta a crédito (es dinero
  recibido al vender). Efectivo/Transferencia por la forma elegida, sea quien sea el cobrador (las ventas de contado de la
  app siempre son efectivo). **Excel como el del tío**: un renglón por día con la columna Sucursal = la sucursal elegida o
  "Todas" (no un renglón por sucursal).
- **C3. "Usuario" en filtros** (Merma, Retiro, Promociones, Consumo): una lista con vendedores y usuarios del portal; el
  renglón se filtra por la persona que muestra su columna Usuario (G5).
- **C4. Monto de ventas** = suma de líneas vivas (cantidad × precio), en las tres de ventas; así cuadran con cualquier
  filtro de presentación o producto. (En datos reales coincide con `monto_total`.)
- **C5. Tamaño** = `presentacion.volumen` agrupado con `claveTamano` y ordenado con `compararTamano` (ya entiende "1 L",
  "1 Lt", "1 lts"); se muestra el texto del primero; todos los productos del mismo tamaño se suman en Ventas en General.
- **C6. Merma: un renglón por registro** (no por producto): Merma Recibida y Producto Bueno Cambiado como texto con cada
  producto y su cantidad; Cantidad = total recibido. El sistema no guarda qué producto recibido se cambió por cuál, así que
  no se puede partir como el ejemplo del tío (Skyworks en dos renglones) sin inventar la pareja.
- **C7.** Cuentas por Cobrar (pantalla vieja) usa `cuentas_cobrar.ver`; los reportes, `reportes.ver`. Los perfiles los
  configura el cliente; no se migra nada.

## Respuestas del tío (Word "Preguntas Reportes", 2026-11-29)
1 A (kilometraje del chofer, pieza 2) · 2 A (regaladas fuera de "vendidas") · **3 C** (lo de la app es Efectivo) · 4 A (días
vencidos contra la fecha elegida) · 5 A (cuenta perdida no sale; preguntó si habrá manera de ver cuántas cuentas perdidas
hubo en un año) · 6 A (merma de cliente, almacén y vehículo).

## Fuera de alcance (otras piezas)
Kilometraje y Mantenimiento de Vehículos (reportes y captura en Procesos), causa de la merma en Procesos, "7 días de
crédito por omisión" al dar de alta, cambiar "Oficina" por "Administración" en Procesos, el menú de Mantenimiento en la app
(Mario), Análisis de Cliente.

## Pruebas
Unit de las reglas (agrupaciones, bloques por sucursal, columnas por tamaño, porcentajes, saldo y vencimiento al cierre,
textos). e2e por endpoint: vivas vs borradas, sucursal de la venta vs del cliente, filtros (casillas, Administración,
Solo vencidas, Merma recibida), las tres de ventas cuadran, Cobranza = Tesorería, regaladas fuera, cuenta perdida fuera,
retiro pendiente/rechazado fuera, envíos fuera de Producción/Compras, fechas inválidas/futuras/>366, 403 sin
`reportes.ver` y por alcance. Portal: grupos y selector, filtros por reporte, Excel plano con Sucursal, aviso del tope;
navegador a 1366 px.
