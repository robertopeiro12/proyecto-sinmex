# Contrato de sincronización tablet ↔ servidor

**Versión del contrato: `1`** · Implementado en T-07 · Ampliado con folios en T-14
· Ampliado con el tipo `prospecto` y el catálogo de tipos de negocio en T-40
· T-75: la clave del prospecto es el id del cliente
· Última revisión: 2026-10-15

Este documento es la referencia legible del contrato. Las definiciones
normativas están en el código:

| Dónde | Qué |
|---|---|
| `apps/backend/src/modules/sincronizacion/contrato.ts` | **Fuente de verdad** de los tipos |
| `apps/tablet/src/sincronizacion/contrato.ts` | Copia del lado de la tablet (ver *Duplicación* abajo) |
| `apps/backend/test/sincronizacion.e2e-spec.ts` | Lo que de verdad está garantizado |

Contexto de negocio: `20-Arquitectura/Sincronización offline.md` y
`30-Decisiones/ADR-0006 Contrato de sincronización de la tablet.md` en el vault.

---

## 1. En una frase

La tablet trabaja **sin red toda la jornada**. Al alcanzar el WiFi del negocio
hace una pasada de sincronización: **renueva su sesión**, **baja** (`pull`) los
catálogos de su sucursal y las notas por cobrar, y **sube** (`push`) por lotes
la operación capturada. Reenviar un lote nunca duplica nada.

```
┌─────────┐   1. POST /auth/app/refresh   ┌──────────┐
│ Tablet  │ ────────────────────────────► │ Servidor │   corre la ventana
│         │   2. GET  /sync/pull?desde=…  │          │   offline de 72 h
│ SQLite  │ ◄──────────────────────────── │ Postgres │
│         │   3. POST /sync/push          │          │
└─────────┘ ────────────────────────────► └──────────┘
```

El orden **no es negociable**. Ver §7.

---

## 2. Autenticación y alcance

Los dos endpoints van detrás de **`@SoloApp()`** (T-06):

- exigen `Authorization: Bearer <access token>` con claim `tipo: 'vendedor'`;
- **un token del portal no entra**, ni como cookie ni como `Bearer`;
- un vendedor desactivado o dado de baja con un token todavía vivo recibe 401.

**El cliente propone, el servidor dispone** (doctrina de T-09, misma función
`resolverAlcance()`):

| Situación | Respuesta |
|---|---|
| `?sucursal=` ausente o `=todas` | Se usa la del vendedor |
| `?sucursal=` la suya | Se usa la suya |
| `?sucursal=` **otra** | **403** |
| Operación de `push` con `vendedor_id` de otro | **403 para todo el lote**, no se guarda nada |
| Operación de `push` con `cliente_id` de otra sucursal | **Rechazo por operación** (ver §6) |

Los dos últimos casos se tratan distinto a propósito. Escribir en nombre de otro
vendedor es un cliente que no debería estar mandando eso. Un `cliente_id` fuera
de alcance es un **snapshot viejo**: el portal pudo mover o dar de baja al
cliente mientras el vendedor estaba en ruta, y eso no es culpa suya.

Qué alcanza cada dirección:

- **Pull = su sucursal.** Los clientes y sus notas por cobrar son de la
  sucursal, no del vendedor: a un mismo cliente lo pueden visitar varios
  vendedores (premisa registrada en `10-Dominio/Entidades/Cliente.md`), así que
  el que pasa hoy tiene que poder cobrar una nota que vendió otro. En cambio,
  de `vendedores` solo baja **su propia ficha**.
- **Push = él mismo.** Todo lo que sube queda atribuido al vendedor del
  **token**, nunca a lo que diga el cuerpo.

---

## 3. Versionado del contrato

Tablet y servidor **se despliegan por separado** y van a desincronizarse: hay
tablets que pueden pasar semanas sin actualizarse. Por eso cada petición lleva
`contrato` (entero) y cada respuesta lo devuelve.

| Caso | Respuesta |
|---|---|
| `contrato` ausente o no entero | `400` |
| `contrato` > el del servidor | `409` + `codigo: "contrato-incompatible"` · *"Actualiza el servidor"* |
| `contrato` < el mínimo aceptado | `409` + `codigo: "contrato-incompatible"` · *"Actualiza la app"* |

El mensaje dice **cuál de los dos lados se quedó atrás**, porque quien lo va a
leer está en el negocio con una tablet en la mano.

### Regla de evolución

- **Cambio aditivo** — campo opcional nuevo, `tipo` de operación nuevo,
  colección nueva en el `pull` → **no sube la versión**. Los dos lados ignoran
  lo que no conocen. Un `tipo` desconocido se rechaza **por operación**, así que
  una tablet nueva que ya captura ventas puede seguir subiendo su jornada contra
  un servidor viejo.
- **Cambio incompatible** — campo obligatorio nuevo, renombrar, cambiar el
  significado de un valor → sube `CONTRATO_ACTUAL`, y `CONTRATO_MINIMO` solo si
  de verdad rompe.

### Duplicación de los tipos

`apps/tablet/src/sincronizacion/contrato.ts` es una **copia deliberada**: la
tablet no puede importar del backend (Metro empaqueta ese workspace y arrastrar
código de NestJS revienta el bundle). Un paquete compartido lo resolvería, pero
añadiría un cuarto workspace y una capa de build a un monorepo que hoy no la
tiene, por ~150 líneas de tipos. **Si tocas uno, toca el otro y este documento
en el mismo commit** — y si aun así divergen, el `409` lo dice en voz alta en
vez de fallar de forma rara.

---

## 4. Dinero, fechas y zona horaria

### Dinero: centavos enteros en todo el cable

Postgres guarda `numeric(12,2)` y el driver `pg` lo entrega como **cadena**. La
tablet guarda **centavos enteros** (ADR-0004: el corte de caja cuadra contra
efectivo físico). La conversión vive en
`apps/backend/src/modules/sincronizacion/dinero.ts`, trabaja sobre el texto y
tiene pruebas: `Number('10.10') * 100` da `1010.0000000000001`.

### La jornada del vendedor NO es un día UTC

> La operación es de **Tijuana**. A las 18:00 hora de Tijuana, en UTC ya es el
> día siguiente.

Cada operación viaja con **dos** campos temporales, y no son intercambiables:

| Campo | Tipo | Quién lo calcula | Para qué |
|---|---|---|---|
| `fecha_operacion` | `AAAA-MM-DD` | **La tablet**, con su reloj local (`reloj.hoy()`) | El **día de trabajo**: corte del día, y el contador de folios que reinicia diario por vendedor (ADR-0001) |
| `ocurrido_en` | ISO-8601 con zona | La tablet | El instante exacto. Transporte y auditoría |

**El servidor no re-deriva el día de trabajo del instante.** Si lo hiciera con
`date_trunc` en UTC, cada jornada quedaría partida en dos y el corte del día
daría números distintos según la hora a la que se capturó cada operación.

Lo único que el servidor hace con la zona horaria es una **comprobación de
cordura**: rechaza `fecha_operacion` más de **1 día** por delante de hoy en
`America/Tijuana`, para que un reloj de tablet mal puesto no meta operaciones en
el futuro. Un día de margen y no cero, porque una jornada puede cerrarse pasada
la medianoche y la tablet no tiene NTP garantizado en ruta. **No hay límite
hacia atrás**: una tablet que estuvo dos semanas sin WiFi tiene que poder subir
esas dos semanas.

Los cursores del `pull`, en cambio, son **instantes UTC**: eso es transporte, no
negocio, y ahí UTC es exactamente lo correcto.

---

## 5. `GET /sync/pull`

### Petición

```
GET /sync/pull?contrato=1&desde=2026-08-07T14:59:55.000Z&sucursal=TJ
Authorization: Bearer <access token de vendedor>
```

| Parámetro | Oblig. | Qué es |
|---|---|---|
| `contrato` | sí | Versión que habla la tablet |
| `desde` | no | El `cursor` del pull anterior. **Ausente = volcado completo** |
| `sucursal` | no | Código que *propone* el cliente. Manda el servidor (§2) |

Un `desde` ilegible es **400**, no un volcado completo silencioso: tratarlo como
completo escondería un bug del cliente detrás de una sincronización lenta que
nadie relacionaría con nada.

### Respuesta `200`

```jsonc
{
  "contrato": 1,
  "servidor_en": "2026-08-07T21:00:00.000Z",   // reloj del servidor
  "desde": "2026-08-07T14:59:55.000Z",          // eco (null = completo)
  "completo": false,
  "cursor": "2026-08-07T20:59:55.000Z",         // el `desde` del próximo pull
  "vendedor":  { "id": "…", "login": "aperez", "nombre": "Abraham Pérez",
                  "folio_segmento": "AP" },
  "sucursal":  { "id": "…", "codigo": "TJ", "nombre": "Tijuana" },
  "catalogos": {
    "sucursales":     [{ "id": "…", "codigo": "TJ", "nombre": "Tijuana", "activo": 1 }],
    "vendedores":     [{ "id": "…", "login": "…", "nombre": "…", "sucursal_id": "…",
                         "folio_segmento": "AP", "control_inventario": false, "consumo_diario_max": 1, "activo": 1 }],
    "vehiculos":      [{ "id": "…", "nombre": "…", "sucursal_id": "…", "activo": 1 }],
    "productos":      [{ "id": "…", "nombre": "Jamaica", "activo": 1 }],
    "presentaciones": [{ "id": "…", "producto_id": "…", "volumen": "1 L", "activo": 1 }],
    "clientes":       [{ "id": "…", "nombre": "…", "domicilio": "…", "telefono": "…",
                         "encargado": null, "tipo": "cliente", "pct_comision": 3.5,
                         "primera_venta_en": null, "plazo_credito_dias": 7,
                         "lat": 32.5149, "lng": -117.0382, "ubicacion_origen": "manual", "sucursal_id": "…",
                         "saldo_favor_centavos": 0, "foto_subida_en": null, "activo": 1 }],
    "tipos_negocio":  [{ "id": "…", "nombre": "Abarrotes", "activo": 1 }],
    "motivos_visita": [{ "id": "…", "nombre": "Cerrado", "exige_foto": true,
                         "exige_atendio": false, "activo": 1 }],
    "motivos_merma":  [{ "id": "…", "nombre": "Caducado por fecha", "aplica_cliente": true,
                         "aplica_vehiculo": true, "activo": 1 }],
    "campos_egreso":  [{ "id": "…", "nombre": "Gasolina", "tipo": "operacion",
                         "se_usa_en_app": true, "activo": 1 }],
    "precios":        [{ "id": "<clienteId>:<presentacionId>", "cliente_id": "…",
                         "presentacion_id": "…", "precio_centavos": 800,
                         "vigente_desde": "2026-02-01", "activo": 1 }]
  },
  "notas_pendientes": [{ "id": "…", "folio": "TJ260801AP01", "num_nota": "1234",
                          "fecha": "2026-08-01", "cliente_id": "…", "status": "abonado",
                          "monto_total_centavos": 25000, "saldo_centavos": 15000,
                          "abonos": [{ "fecha_pago": "2026-08-03", "monto_centavos": 10000,
                                       "metodo_pago": "efectivo" }],
                          "detalle": { "lineas": [{ "presentacion_id": "…", "etiqueta": "Jamaica 1 L",
                                                    "cantidad": 24, "cantidad_promocion": 2,
                                                    "precio_centavos": 1010 }],
                                       "promociones": [{ "presentacion_id": "…", "etiqueta": "Jamaica 1 L",
                                                         "cantidad": 2, "texto": "Por cada 12, 1 gratis" }],
                                       "vendedor_nombre": "Abraham Pérez", "atendio": "Doña Lupe",
                                       "sucursal_nombre": "Tijuana",
                                       "creada_en": "2026-08-01T18:30:00.000Z" },
                          "activo": 1 }],
  "rutas": [{ "id": "…", "cliente_id": "…", "fecha": "2026-10-12", "orden": 1,
              "origen": "oficina", "recado": null, "activo": 1 }],
  "rutas_dia": [{ "id": "…", "fecha": "2026-10-12", "nombre_ruta": "Ruta Norte",
                  "vehiculo_id": "…", "activo": 1 }],
  "notas_asignadas": [{ "id": "…", "venta_nota_id": "…", "fecha": "2026-10-12", "condicion_venta": "ninguna", "activo": 1 }],
  "promociones": [ /* filas: ver la seccion promociones, abajo */ ],
  "cargas": [ /* filas: ver la seccion cargas, abajo */ ],
  "mantenimientos_vehiculo": [ /* filas: ver la seccion mantenimientos_vehiculo, abajo */ ]
}
```

### `domicilio` puede venir `null` en un prospecto (T-40)

Un **prospecto que dio de alta un vendedor desde la app** no trae domicilio: el
cliente dictó que lo que se captura es la **ubicación** (`lat`/`lng`), no la
dirección — el vendedor está parado enfrente del negocio, al sol, con una
tablet en la mano. En Postgres la columna se relajó y la obligatoriedad se
conserva solo para `tipo = 'cliente'`
(`ck_cliente_domicilio_obligatorio`). Lo mismo con `lista_precio_id`, que no
viaja en el `pull`: el precio es del administrador a propósito.

> [!warning] Es un cambio de significado y aun así NO subió la versión
> El §3 dice que cambiar el significado de un valor sube `CONTRATO_ACTUAL`. Aquí
> se decidió no subirla, y el motivo es que **subirla no protegería a nadie**:
> `CONTRATO_MINIMO` seguiría en 1, así que una tablet vieja se seguiría
> atendiendo y seguiría recibiendo el `null`. Lo único que la protegería es
> subir `CONTRATO_MINIMO`, y eso es dejar sin servicio a tablets en la calle por
> una rotura que **hoy no puede ocurrir**: la app no se ha publicado nunca y las
> dos mitades salen del mismo monorepo. Es el mismo criterio con el que
> `folio_segmento` (T-14) y el folio obligatorio de la venta (T-16) tampoco la
> subieron.
>
> **Al publicar la primera tablet hay que revisarlo.** Donde toca resolverlo de
> verdad es en **T-43** (versión por fila). Y revisar también el `encargado`
> obligatorio del prospecto (T-69, §6), el `num_nota` nulo (2026-10-06, abajo)
> y la cobranza sin folio (T-21, §6): tampoco subieron la versión.

La base local de la tablet relajó la misma columna (migración local
`005-prospecto-campos-opcionales`). Sin eso, el `insert` del snapshot fallaría
y, como se aplica todo en una transacción, **la tablet dejaría de sincronizar
del todo** — y le pasaría a un compañero de sucursal que no dio de alta nada.

### `primera_venta_en` sustituye a `promocion` en el cliente (T-74)

`ClientePull` deja de traer `promocion` (`'ninguna' | '10+1' | '20+1'`) y trae `primera_venta_en`: el instante ISO en que el servidor proyectó la primera nota viva del cliente, o `null` si nunca le han vendido. La tablet lo usa para la promoción de prospecto, que solo aplica en su primera venta (D7, abajo en `promociones`).

- El servidor lo fija al proyectar la primera `venta_nota` viva del cliente, venga de la tablet o del portal, y **toca `updated_at`** del cliente para que el pull incremental lo traiga (D14).
- Quitar `promocion` **no sube `CONTRATO_ACTUAL`** (D17), con la misma justificación que `domicilio`: la app no se ha publicado y las dos mitades salen del mismo repo. Una tablet anterior que espere `promocion` no la recibirá; es el mismo riesgo de arriba, aceptado por el mismo motivo.
- Al publicar la primera tablet hay que revisarlo, junto con `domicilio`.

### `num_nota` puede venir `null` en una nota pendiente (2026-10-06)

El cliente aclaró que el block de papel **solo se usa cuando falla el sistema**:
en una venta normal no hay nota de papel, y lo que identifica la venta es el
**folio**. Desde la migración `20261007120000_venta_num_nota_opcional`,
`venta_nota.num_nota` es nulo cuando no hubo papel, y así baja en
`notas_pendientes`.

Mismo riesgo y mismo remedio que `domicilio`: la base local relajó la columna en
la migración local `009-num-nota-opcional` (también la de `venta`). Una tablet
**sin** la 009 que reciba una nota sin número deja de sincronizar del todo. No
subió la versión, por el mismo motivo que arriba: la app no está publicada. La
única tablet en uso (la de prueba) tiene que actualizarse antes de que se
registre la primera venta sin nota en su sucursal.

### `tipos_negocio`: el catálogo del desplegable de prospectos (T-40)

Colección **nueva** y por tanto aditiva (§3). Baja completa (no por sucursal:
`tipo_negocio` no tiene sucursal) e incremental por `updated_at` como los demás
catálogos, con la baja como `activo: 0`. Es el desplegable *Tipo de negocio* de
la pantalla de prospectos; sin ella la tablet no tendría de dónde sacar la lista
y tendría que dejar que el vendedor escribiera texto libre, que es exactamente
lo que T-12 evitó al resolverlo con un catálogo.

Una tablet vieja la ignora y sigue funcionando: es lo que el §3 pide de un
cambio aditivo.

### `motivos_visita`: el catálogo de la visita sin venta (T-39)

Colección **nueva** y aditiva (§3). Baja completa (no por sucursal: es un catálogo de la empresa, como
`tipos_negocio`) e incremental por **`actualizado_en`** (así se llaman las columnas de tiempo de
`motivo_visita`; un trigger la mueve en cualquier cambio, la baja lógica incluida). La baja viaja como
`activo: 0`: la tablet deja de ofrecer el motivo, y una visita ya guardada con él sube igual (el push lo acepta,
§6). `exige_foto` y `exige_atendio` son booleanos JSON; **los exige la tablet**, el servidor no los revisa.

### `motivos_merma`: el catálogo de la merma (rediseño pieza 4)

Colección **nueva** y aditiva (§3): el catálogo `motivo_merma` del Registro de Operación. Baja completa (no por
sucursal: es un catálogo de la empresa, como `motivos_visita`) e incremental por **`actualizado_en`** (un trigger
la mueve en cualquier cambio, la baja lógica incluida). La baja viaja como `activo: 0`. Bajan todos los motivos,
también los que solo aplican al almacén; `aplica_cliente` y `aplica_vehiculo` son booleanos JSON.

La tablet ofrece en la merma del cliente los motivos con `activo: 1` **y** `aplica_cliente: true`, y en la del
trayecto los que tienen `activo: 1` **y** `aplica_vehiculo: true`, y manda el elegido como `motivo_merma_id`
(§6, `movimiento`). Si la oficina da de baja el motivo o le quita la bandera mientras la tablet está sin red, la
merma ya capturada sube igual: el servidor **no** revisa ni la baja ni las banderas.

### `campos_egreso`: el catálogo de los gastos de la ruta (T-30)

Colección **nueva** y aditiva (§3). Baja completa (no por sucursal: es un catálogo de la empresa, como
`motivos_visita`) e incremental por **`actualizado_en`** (un trigger la mueve en cualquier cambio, la baja lógica
incluida). La baja viaja como `activo: 0`. `tipo` es `produccion`, `operacion` o `financiero` (fijos, D1).

La tablet ofrece en "Registrar gasto" solo los campos con `activo: 1` **y** `se_usa_en_app: true`. Si la oficina
apaga la casilla o da de baja el campo mientras la tablet está sin red, el gasto ya capturado sube igual: el
servidor **no** revisa la casilla (§6, `gasto`), y el siguiente pull quita el campo de la lista.

### `foto_subida_en` del cliente (T-39)

Campo **nuevo** y aditivo en `clientes`: cuándo recibió el servidor la foto del cliente o prospecto, o `null`.
La ficha de la tablet lo compara con su copia en caché y, si no la tiene o es más vieja, la baja de
`GET /sync/foto/cliente/:clienteId` (§6, "Fotos"). Subir una foto toca `cliente.updated_at`, así que el cliente
vuelve a bajar en el pull incremental con el valor nuevo.

### `ubicacion_origen` del cliente (T-72)

Campo **nuevo** y aditivo en `clientes`: de dónde salió la coordenada actual. `"gps"` (la tablet al dar de alta el
prospecto), `"geocodificada"` (el servidor, con Google, a partir del domicilio) o `"manual"` (la oficina en el
portal); `null` cuando no hay coordenada (la base exige nulo si y solo si `lat` es nula). Las coordenadas anteriores
a T-72 bajan como `"manual"`.

Cuando el servidor geocodifica un prospecto después de su alta, le toca `updated_at`: la coordenada y
`"geocodificada"` bajan solas en el siguiente pull incremental. La tablet guarda el campo y todavía no lo muestra.

### La baja viaja como bandera, nunca como ausencia

Es la **política de purga** que quedó abierta en T-04 (ADR-0004).

La tablet aplica el snapshot con **upsert, no con reemplazo**: borrar y
reinsertar revienta la llave foránea cuando el vendedor ya abrió el día — que es
exactamente el momento del refresco de media mañana. Con upsert, una fila que
desapareciera del snapshot se quedaría en la tablet para siempre.

Como el portal **nunca borra físico** (`deleted_at`), dar de baja es un `update`
y el trigger `set_updated_at` la hace aparecer en el pull incremental con
`activo: 0`. La tablet la refleja y deja de ofrecerla, **sin borrar** filas que
su operación local todavía referencie.

`activo` combina `deleted_at is null` con la columna `activo`/`activa` de la
entidad, donde exista.

### El cursor va unos segundos por detrás del reloj del servidor

Una transacción que ya fijó su `updated_at` pero **todavía no había hecho
commit** no es visible en la lectura del pull. Con un cursor exactamente igual a
`now()`, esa fila quedaría para siempre por debajo del corte y no se
descargaría nunca. Con el retraso (5 s) vuelve a caer dentro de la siguiente
ventana. **El solape es inofensivo** porque la tablet aplica upsert.

> T-43 sustituirá esto por una versión por fila.

### Los precios llegan ya resueltos

El portal maneja listas historizadas por sucursal más un override por cliente
(`10-Dominio/Reglas/Lista de precios.md`). El `pull` **resuelve la fórmula** y
manda el precio efectivo por cliente y presentación: la tablet no resuelve
listas en campo.

- `id` es **sintético** (`clienteId:presentacionId`). La fila de origen puede ser
  de `precio` —compartida por todos los clientes de esa lista— y usar su id
  colisionaría en la llave primaria de la tablet.
- La colección de precios es **completa o vacía, nunca parcial**. El precio
  efectivo depende de tres tablas (`precio`, `cliente_precio` y la lista asignada
  al cliente), así que un cursor por fila sobre el resultado del join se
  perdería cambios. Se manda todo si alguna de las tres se movió desde `desde`,
  y nada si ninguna lo hizo.

### Notas pendientes: saldo derivado, abonos y notas cerradas (T-20)

- **`saldo_centavos` es derivado:** `monto_total − Σ abonos vivos`, nunca negativo. La columna
  `cobranza_abono.saldo_pendiente` es una foto del saldo tras cada fila y no se lee como fuente.
- **`abonos`** trae los abonos vivos de la nota (`fecha_pago`, `monto_centavos`, `metodo_pago`),
  por fecha de pago, para mostrar los pagos previos al cobrar.
- Desde T-21, un abono puede venir con `metodo_pago: "saldo_favor"`: la oficina aplicó saldo a favor a
  esa nota (no entró dinero). Una tablet vieja lo guarda como texto y lo muestra tal cual.
- **Con `desde`, bajan también las notas a crédito que dejaron de estar pendientes** (pagadas,
  de cuenta perdida, borradas) con `activo: 0`. Así la tablet deja de ofrecer una nota que liquidó otro
  dispositivo o el portal. Una nota cerrada viaja con `status` `abonado` si tiene abonos y
  `pendiente` si no: una tablet anterior a T-20 guarda esta tabla con un CHECK de esos dos valores
  y, con otro, perdería el pull entero.
- **`saldo_favor_centavos`** de cada cliente es la suma de sus movimientos vivos de saldo a favor.
  Un cobro que deja saldo a favor le toca `updated_at` al cliente, así que vuelve a bajar en el
  pull incremental (y con él, la colección de precios completa: es su regla de siempre).
- Los tres campos son **aditivos**: una tablet vieja los ignora.

### `detalle` de la nota pendiente: para reimprimir (rediseño pieza 7)

Cada nota de `notas_pendientes` trae `detalle`, lo que la tablet necesita para **reimprimir una nota
que no se vendió en ella** (la vendió otro vendedor u otra tablet, o la registró la oficina):

- **`lineas`**: las líneas **vivas** de `venta_nota_detalle` (`deleted_at is null`; una línea que la
  oficina quitó en el portal no viaja), con `presentacion_id`, `etiqueta`, `cantidad`,
  `cantidad_promocion` y `precio_centavos` (el precio **unitario** guardado en la línea, en centavos).
- **`promociones`**: las filas de `venta_nota_promocion` (`presentacion_id`, `etiqueta`, `cantidad` y
  `texto`, la frase congelada al vender). No tienen baja lógica: al editar la nota se borran (D15 de T-74).
- **`etiqueta`** = "Producto volumen" (`Jamaica 1 L`). Sale aunque la presentación o el producto se
  hayan dado de baja después: lo vendido se imprime igual.
- **`vendedor_nombre`** (`null` en una venta de mostrador), **`atendio`** (`venta_nota.atendio_nombre`,
  `null` si no lo trae), **`sucursal_nombre`** (la sucursal de la venta) y **`creada_en`**
  (la hora de la venta en la tablet: el `ocurrido_en` más antiguo de `sync_operacion` para esa nota y su
  vendedor, ISO-8601 en UTC. Si no hay —una nota registrada en la oficina— viaja **solo la fecha** de la
  nota, `venta_nota.fecha` como `YYYY-MM-DD` sin hora: la hora de captura en el portal no es la de la nota,
  y el ticket imprime solo el día, `25 oct 2026`).
- Una nota sin líneas trae listas vacías, nunca `null`. El servidor siempre lo manda; viaja con la nota,
  así que en el pull incremental llega cuando la nota cambia (una edición en el portal mueve su
  `updated_at`).

**Aditivo y opcional** (`CONTRATO_ACTUAL` sigue en 1): una tablet vieja lo ignora. La tablet lo guarda
como texto tal cual en `nota_pendiente.detalle_json` (migración local 024); si el servidor no lo manda,
queda `null` y la reimpresión sale sin renglones.

### `rutas`: la ruta diaria del vendedor (T-37)

Colección **nueva y de nivel superior** (junto a `notas_pendientes`, no dentro de `catalogos`). Aditiva: una
tablet vieja la ignora; la tablet nueva la trata como opcional.

- Solo filas del **vendedor del token** y de `tipo = 'diaria'` (la semanal de T-36 no viaja).
- **Ventana** por el reloj del servidor: desde `current_date - 1` en adelante (`fecha >= current_date - 1`), **sin
  tope**: una ruta futura debe bajar en el pull siguiente a su creación (con tope y el cursor por `updated_at`, una
  ruta asignada a 8+ días nunca entraba al pull incremental). Postgres corre en UTC: el `- 1` es lo que mantiene
  "hoy en Tijuana" dentro de la ventana después de las 17:00 locales. La tablet decide qué día muestra con su
  reloj local.
- Incremental por `updated_at > desde`. Una fila que la oficina quitó viaja con `activo: 0`; sin `desde` bajan
  solo las vivas.
- `origen` dice quién puso al cliente: `oficina` (portal) o `vendedor` (un `ruta-alta` proyectado).
- El orden que el vendedor arrastra en la tablet **no sube** (D4): vive en la tabla local `ruta_orden_local` y
  ningún pull lo pisa.
- **Ruta semanal y diaria** (spec `docs/superpowers/specs/2026-11-10-ruta-semanal-y-diaria-design.md`, §9). Cambios
  **aditivos**, `CONTRATO_ACTUAL` sigue en 1:
  - Cada fila de `rutas` trae **`recado`** (`string | null`, ≤ 200): el recado de la oficina para el vendedor.
  - **`origen` solo baja `oficina` o `vendedor`**: una fila de origen `semanal` (cliente que viene de una ruta
    semanal) baja como `oficina`, para que una tablet sin actualizar no encuentre un valor que no conoce.
  - **`rutas_dia`** (nivel superior): `{ id, fecha, nombre_ruta, vehiculo_id, activo }`, el nombre de la ruta
    semanal que lleva el vendedor ese día y su vehículo (ambos pueden ser `null`).
  - **`notas_asignadas`** (nivel superior): `{ id, venta_nota_id, fecha, condicion_venta, activo }`, las notas por cobrar que la
    oficina le asignó para ese día. `condicion_venta` (`ninguna` | `liquidar` | `abonar`, aditivo) es lo que la
    oficina pide para venderle al cliente: la tablet decide el bloqueo; el servidor no rechaza la venta. Sin `desde`, no baja la de una venta borrada; con `desde`, una asignación
    quitada viaja con `activo: 0` (aunque su venta se haya borrado) para que la tablet la retire. Eliminar la venta en
    el portal (T-17) da de baja sus asignaciones vivas en la misma transacción, así que también viajan con `activo: 0`.
  - `rutas_dia` y `notas_asignadas` tienen la misma ventana que `rutas` (`fecha >= current_date - 1`, sin tope),
    el mismo incremental por `updated_at`, bajas como `activo: 0` y solo traen lo del **vendedor del token**.
  - **Pendiente de Mario:** la copia de los tipos en `apps/tablet/src/sincronizacion/contrato.ts` (`recado`,
    `RutaDiaPull`, `NotaAsignadaPull` con `condicion_venta`, `rutas_dia`, `notas_asignadas`, y la operación `nota-no-cobrada` con `DatosNotaNoCobrada`) la actualiza él; este PR no toca `apps/tablet`.

### `promociones`: las reglas de regalo (T-74)

Colección **nueva y de nivel superior** (junto a `rutas`, no dentro de `catalogos`). Aditiva: una tablet vieja la ignora; la tablet nueva la trata como opcional.

- **Qué baja:** las filas de `promocion` con `sucursal_id` = la sucursal del vendedor: las de `audiencia = 'todos'`, las de `'prospecto'` y las de `'cliente'` creadas en esa sucursal (una de cliente se crea en la sucursal del cliente). El filtro es la columna `sucursal_id` de la promoción, no la cartera de clientes del vendedor.
- **Incremental** por `updated_at > desde`. Sin `desde` bajan solo las vivas.
- **Baja como bandera** (D8): una promoción desactivada o dada de baja viaja con `activo: 0`, nunca como ausencia. La tablet la **conserva** (una venta local puede referenciarla), pero no la aplica.
- **La regla de aplicación vive en la tablet** (`src/datos/promociones-reglas.ts`); el servidor solo la transporta. Lo que decide la tablet:
  - **D5:** la promoción propia "de lo que sea" (`cualquiera`) desplaza a toda general; la propia de un producto desplaza a la general que comparte ese producto, pero no a la general "de lo que sea" (esa solo la desplaza una propia "de lo que sea"); entre las que quedan, se aplican todas. Vale también para la de `prospecto` (bienvenida) con la misma regla.
  - **D6:** el vendedor puede quitar un regalo, nunca agregarlo ni subirlo.
  - **D7:** una promoción de `prospecto` aplica solo mientras el cliente no tenga `primera_venta_en` ni ventas locales.
  - **D16:** el regalo "del mismo" por producto cae en la presentación que más compró; si empata, la primera del catálogo.

Ejemplo de una fila:

```jsonc
{ "id": "…", "audiencia": "cliente", "cliente_id": "…",
  "compra_tipo": "producto", "compra_producto_id": "…", "compra_presentacion_id": null, "compra_cantidad": 10,
  "regalo_tipo": "presentacion", "regalo_producto_id": null, "regalo_presentacion_id": "…", "regalo_cantidad": 1,
  "se_repite": true, "activo": 1 }
```

- `compra_tipo` (`cualquiera` / `producto` / `presentacion`) y `regalo_tipo` (`mismo` / `producto` / `presentacion`) dicen a qué apunta cada lado. El `*_producto_id` o `*_presentacion_id` que no aplica va en `null`. `regalo_tipo = 'mismo'` nunca viene con `compra_tipo = 'cualquiera'`.
- `compra_cantidad` puede ser 0 solo en una promoción de `prospecto` (regalo sin compra, D7).
- `se_repite`: si es `true`, por cada `compra_cantidad` piezas compradas se regala `regalo_cantidad`; si es `false`, una sola vez (D2).

### `cargas`: la carga y las recargas del vendedor (T-27)

Colección **nueva y de nivel superior** (junto a `rutas`). Aditiva: una tablet vieja la ignora y sigue vendiendo como
hoy; la tablet nueva la trata como opcional.

- Producción captura la carga de la mañana y cada recarga en el portal (*Producción › Recarga*, `/cargas`). La tablet
  **no crea cargas**: las recibe y responde (abajo, §6).
- Solo cargas del **vendedor del token**, con `fecha >= current_date - 1` del reloj de Postgres (como `rutas`).
  Incremental por `updated_at > desde`; sin `desde`, solo las vivas. Una carga eliminada en el portal viaja con
  `activo: 0` y la tablet la saca del inventario y del aviso.
- `lineas` viene **completa** cada vez (la tablet reemplaza las suyas). Editar las líneas en el portal sube `version`
  y regresa la carga a `pendiente` (eso mueve `updated_at`, y vuelve a bajar).
- Una carga **aceptada** no se edita ni se elimina (D5): el inventario de la tablet nunca cambia por debajo.
- **Por renglón (rediseño pieza 3, aditivo):** cada línea trae `aceptada` (`true`/`false`; `null` mientras la carga
  está pendiente). `estado` es `aceptada` si se aceptó al menos un renglón (todos o una parte) y `rechazada` si
  ninguno. Una carga respondida **antes** de la pieza 3 trae sus renglones en `null`: en una `aceptada` cuentan como
  aceptados (todo), en una `rechazada` como no aceptados. Solo los renglones aceptados suman al inventario.
- `motivo_rechazo` solo puede venir en una `rechazada`, y solo si se rechazó con la forma vieja (`accion: "rechazar"`);
  la lista vacía rechaza sin motivo.

```jsonc
{ "id": "…", "vendedor_id": "…", "fecha": "2026-10-22", "numero": 2, "estado": "aceptada",
  "motivo_rechazo": null, "version": 1, "respondida_en": "2026-10-22T15:00:00.000Z", "activo": 1,
  "lineas": [{ "presentacion_id": "…", "piezas": 24, "aceptada": true },
             { "presentacion_id": "…", "piezas": 12, "aceptada": false }] }
```

### `mantenimientos_vehiculo`: comentarios recientes de las unidades (Mantenimiento Vehículos)

Los **10 comentarios más recientes** (vivos) de cada vehículo **vivo y activo** de la sucursal del vendedor, de
cualquier autor: `autor` es el "Quién" (el vendedor, o el nombre escrito a mano en Procesos). Orden `fecha desc, registrado_en desc`.

```jsonc
{ "id": "uuid", "vehiculo_id": "uuid", "fecha": "2026-11-30",
  "comentario": "Le suenan las balatas", "autor": "Juan Pérez",
  "registrado_en": "2026-11-30T18:40:00.000Z" }
```

- **Completa en cada pull**: ignora `desde` y no lleva `activo`. La tablet **reemplaza** su copia cuando la
  colección viene; si no viene (servidor anterior), no toca nada.
- Aditiva: `CONTRATO_ACTUAL` sigue en 1. Obligatoria en el servidor, opcional en la copia de la tablet.

### `control_inventario` del vendedor (T-27)

`VendedorPull.control_inventario` es la casilla "Control de inventario en la app" de **su sucursal** (D7, apagada por
defecto). Prendida, la tablet no vende con una carga pendiente de hoy (D3) ni deja una presentación en negativo,
contando piezas vendidas más piezas regaladas (D4). Cambiar la casilla toca `updated_at` de los vendedores de esa
sucursal, así que baja en el pull incremental. Aditivo; un servidor anterior no lo manda y la tablet conserva lo que
tenía.

### `consumo_diario_max` del vendedor (T-27 pieza 2)

`VendedorPull.consumo_diario_max` es el "Consumo propio máximo por día" de **su sucursal** (entero 0–99, 1 por
defecto). La tablet no deja registrar en el día más piezas de consumo propio que ese límite, y con 0 no lo ofrece. El
servidor **no** lo revisa en el push. Cambiarlo en el portal toca `updated_at` de los vendedores de esa sucursal (igual
que `control_inventario`), así que baja en el pull incremental aunque el vendedor no haya cambiado. Aditivo; un
servidor anterior no lo manda y la tablet conserva lo que tenía (1 la primera vez).

---

## 6. `POST /sync/push`

### Petición

```jsonc
{
  "contrato": 1,
  "dispositivo": "tablet-tj-03",        // opcional, solo diagnóstico
  "sucursal": "TJ",                      // opcional; manda el servidor (§2)
  "operaciones": [
    {
      "clave": "9e0b…-4a1f",             // OBLIGATORIA. Ver idempotencia
      "tipo": "jornada",                  // jornada|venta|cobranza|gasto|merma|ruta|prospecto|ruta-alta|visita|movimiento|nota-no-cobrada|corte
      "fecha_operacion": "2026-08-07",   // día de trabajo (§4)
      "ocurrido_en": "2026-08-07T14:03:22.000-07:00",
      "cliente_id": "…",                  // opcional; se valida el alcance
      "vendedor_id": "…",                 // opcional; si no es el del token → 403
      "folio": "TJ260807AP01",           // opcional; T-14. La jornada no lleva
      "datos": { "vehiculo_id": "uuid", "km_inicial": 120345, "km_final": 120589,
                 "abierta_en": "2026-08-07T07:58:10.000-07:00",
                 "cerrada_en": "2026-08-07T18:40:02.000-07:00" }
    }
  ]
}
```

Un lote tiene **dos topes, y manda el primero que se alcance**:

| Tope | Valor | Quién lo aplica |
|---|---|---|
| Operaciones por lote | **500** (`MAX_OPERACIONES_POR_LOTE`) | La tablet trocea; pasarse es `400` |
| Bytes del lote | **1 MB** (`MAX_BYTES_POR_LOTE`) | La tablet trocea; el servidor acepta hasta **5 MB** |

Un lote vacío es `400`. **La tablet trocea sola** (`trocearLotes` en
`src/sincronizacion/lotes.ts`): cierra el lote cuando la siguiente operación lo
haría pasar de 1 MB —sumando el JSON de cada operación en UTF-8— o de 500
operaciones. Una operación que ella sola pase de 1 MB **viaja sola en su lote**,
nunca se descarta.

El tope por cantidad no bastaba: 500 ventas pesan **218–754 kB** según cuántas
líneas traiga cada una, y el parser del servidor venía con el default de 100 kB.
El lote salía con `413` antes de llegar a la aplicación, el cliente lo leía como
"sin red" y reenviaba **exactamente el mismo lote** en cada sincronización, para
siempre y en silencio. Hoy el cliente distingue el `413` (motivo `lote-grande`,
que sí llega a la pantalla del vendedor) y el servidor acepta 5 MB, cinco veces
el tope de la tablet: **un `413` en producción es un bug de troceo, no un límite
de negocio**.

Un `cliente_id` que no sea un **uuid válido** se rechaza por operación, antes de
llegar a la base. No es cosmético: `where id in ('abc')` no devuelve cero filas,
hace que Postgres reviente con `invalid input syntax for type uuid`, y eso
saldría como **500 para todo el lote** — el todo-o-nada que este contrato promete
no hacer.

`datos` lo fija el ticket de cada módulo, y fijarlo es un cambio **aditivo** que
no sube la versión del contrato. Hoy tienen forma fija **`venta`** (T-16),
**`prospecto`** (T-40), **`cobranza`** (T-20), **`jornada`** (T-38),
**`ruta-alta`** (T-37), **`visita`** (T-39), **`gasto`** (T-30/T-31) y
**`movimiento`** (T-27 pieza 2), **`nota-no-cobrada`** y **`corte`** (rediseño pieza 6), los diez abajo; `merma` y `ruta` siguen reservados
sin forma, y el servidor los guarda tal cual.

### `datos` de una venta (T-16)

```jsonc
{
  "clave": "uuid de la venta local",
  "tipo": "venta",
  "fecha_operacion": "2026-09-14",
  "ocurrido_en": "2026-09-14T11:32:05.000-07:00",
  "cliente_id": "uuid",              // obligatorio en venta
  "folio": "TJ260914AP03",           // obligatorio en venta
  "datos": {
    "num_nota": "2346",              // OPCIONAL: null, ausente o en blanco = sin nota; ≤ 30, se recorta; se puede repetir
    "contado_credito": "credito",    // contado | credito
    "factura": "N/A",                // N/A | pendiente; la tablet siempre lo manda
    "comentarios": null,             // null si no hay; ≤ 500
    "lineas": [                      // 1..50, sin presentación repetida
      { "presentacion_id": "uuid", "cantidad": 24, "cantidad_promocion": 2, "precio_centavos": 1350 }
      // enteros ≥ 0; cantidad + cantidad_promocion > 0;
      // precio_centavos siempre presente, > 0 si cantidad > 0 (0 solo en líneas de pura promoción)
    ],
    "firma": { "nombre": "Doña Lupe" }, // T-73, opcional: presente = espera la imagen de la firma
    "atendio": "Doña Lupe",          // pieza 2, opcional: quién atendió; ≤ 80, se recorta; null/en blanco = no dijo
    "abono_centavos": 30000          // pieza 2, opcional: abono al vender, solo a crédito, 0 < abono < total
  }
}
```

- `cliente_id` y `folio` viajan **en el sobre**, no dentro de `datos`, y en una venta son
  **obligatorios**: sin cualquiera de los dos → `datos-invalidos`.
- **Robustez del servidor.** Si faltara `factura` la toma como `N/A`, y si faltara `comentarios`,
  como `null`. El contrato, sin embargo, los exige: la tablet siempre los manda.
- **No hay monto ni status.** El servidor calcula `monto_total = Σ (cantidad × precio_centavos)`
  (las piezas de promoción no suman) y decide el status: contado → `pagada`, crédito →
  `pendiente` (o `abonado` si trae `abono_centavos`, ver abajo), monto 0 → `promocion`. `semana` (ISO-8601) y `mes` salen de `fecha_operacion`
  **tal cual llegó**, nunca de `ocurrido_en`.
- **Vale el precio de la nota firmada.** El servidor guarda el `precio_centavos` que manda la
  tablet y **no lo compara** con su catálogo. Solo comprueba que la presentación se venda
  (`presentacion-inactiva`) y que el cliente tenga **algún** precio vigente para ella cuando la
  línea lleva cantidad (`precio-no-asignado`). Una línea de pura promoción no exige precio de lista: manda `precio_centavos: 0`.
  Esa comprobación cuenta los precios vigentes en `fecha_operacion` **y los asignados después,
  hasta hoy**: el portal da de alta los precios con vigencia desde hoy, así que asignar el precio
  en el portal y volver a sincronizar recupera una venta de un día anterior. La fecha de la venta,
  su `semana`, su `mes` y su folio no cambian.
- Cada venta se aplica en **su propia transacción** junto con su fila del buzón: si se rechaza,
  no queda ni la venta ni la operación (§7).
- **El # de nota es opcional y se puede repetir** (cliente, 2026-10-06). Es el número del
  block de papel, que solo se usa cuando falla el sistema; lo que identifica la venta es el
  `folio`. T-16 lo había hecho obligatorio y T-17 (#95) único por sucursal, con el código
  `num-nota-duplicada`: los dos se quitaron, junto con el código.

#### `regalos` (T-74)

Los regalos de la venta: qué promoción dio cuántas piezas de qué presentación. **Opcional y aditivo**: una tablet anterior no lo manda, y la venta del portal no lo lleva (D9).

```jsonc
"regalos": [                          // opcional; ausente = sin regalos (la tablet lo omite si no hay filas)
  { "promocion_id": "uuid", "presentacion_id": "uuid", "cantidad": 2,
    "texto": "Por cada 10 Jawa 600 ml, 1 gratis" }
]
```

- `promocion_id` y `presentacion_id` son uuid; `cantidad` es entero ≥ 1; `texto` es de 1 a 200 caracteres: la frase de la promoción tal como la vio el vendedor.
- La presentación tiene que estar en `lineas` de la misma venta.
- Por cada presentación, la suma de `cantidad` de sus regalos tiene que ser igual a `cantidad_promocion` de su línea. Si no cuadra, es `datos-invalidos` y el `motivo` nombra el campo.
- Un `promocion_id` desconocido **no** rechaza: la fila se guarda con `promocion_id` nulo y el texto que mandó la tablet.
- El servidor valida la **forma**, no la regla de negocio (D13): las piezas ya se entregaron en la calle, y rechazar la venta no las recupera.
- El texto se congela en la nota (D12): si la oficina edita la promoción después, la nota conserva la frase original.
- Al proyectar la primera nota del cliente, el servidor marca `cliente.primera_venta_en` (D14); ver arriba.

#### `firma` (T-73)

La firma del cliente en la nota. **Opcional y aditivo** (`CONTRATO_ACTUAL` sigue en 1): la tablet de T-73 (016 a 019)
la manda en toda venta (ahí la firma era obligatoria). Desde el rediseño (pieza 2, migración local 020) la tablet ya no
captura la firma dibujada y una venta nueva **no** la manda (el cliente firma a mano la nota impresa); una venta vieja
grabada con firma la sigue mandando y subiendo su imagen. Una tablet anterior a T-73 tampoco la manda, y la venta del
portal no la lleva.

```jsonc
"firma": { "nombre": "Doña Lupe" }    // opcional; ausente o null = la venta no espera firma
```

- **Presencia = la venta espera una imagen.** El servidor guarda `venta_nota.firma_esperada = true` y el nombre; la
  imagen llega aparte por `POST /sync/foto/:clave` con la clave de esta venta (ver "Fotos"). Ausente o `null`:
  `firma_esperada = false` y el portal la muestra como "Sin firma".
- `nombre`: texto que se recorta, de 1 a 80 caracteres; en blanco o `null` es firma sin nombre. Otro tipo o más de 80
  → `datos-invalidos` con motivo `firma.nombre: …`. `firma` que no es objeto → `datos-invalidos` (`firma: …`).
- Editar la venta en el portal no borra la firma ni la vuelve a pedir: el portal avisa que la firma corresponde a la
  versión original.

#### `atendio` y `abono_centavos` (rediseño, pieza 2)

**Opcionales y aditivos** (`CONTRATO_ACTUAL` sigue en 1): una tablet anterior no los manda y la venta entra igual
que antes. La venta del portal no los lleva.

> **Despliegue: backend antes que la app** (migración → backend + portal → APK). Un servidor anterior a la pieza 2
> solo lee las claves que conoce e **ignora `abono_centavos` y `atendio` sin avisar**: la venta "Abonar" entraría
> `pendiente` por el total, la tablet la marcaría sincronizada y el abono que el vendedor recibió no existiría en el
> servidor (la oficina le cobraría de más al cliente).

```jsonc
"atendio": "Doña Lupe",     // opcional; ausente, null o en blanco = null
"abono_centavos": 30000      // opcional; ausente o null = sin abono
```

- `atendio`: el nombre de quien atendió al vendedor en el negocio, distinto de `firma.nombre`. Texto que se recorta,
  de 1 a 80 caracteres; se guarda en `venta_nota.atendio_nombre` y el portal lo muestra en el detalle. Otro tipo o
  más de 80 → `datos-invalidos` con motivo `atendio: …`.
- `abono_centavos`: lo que el cliente pagó al recibir una venta **a crédito**. Entero de centavos, **mayor que 0 y
  menor que el total** de la venta (igual al total es una venta de contado). Con `contado`, en una venta de $0, o
  fuera de rango (0, negativo, decimal, ≥ total, no numérico) → `datos-invalidos` con motivo `abono_centavos: …`.
- Con abono, la venta nace **`abonado`** y el servidor escribe, en la misma transacción, un `cobranza_abono` por el
  monto del abono igual que el cobro automático del contado: `origen = 'venta_contado'`, sin `cobro`,
  `metodo_pago = 'efectivo'`, `fecha_pago = fecha_operacion`, `tipo = 'abono'` y `saldo_pendiente` = total − abono.
  No es un `cobro` aparte porque la tablet no conoce el id de la nota en el servidor.
- En el siguiente `pull` la nota baja en `notas_pendientes` con `status: 'abonado'`, `saldo_centavos` = total −
  abono y el abono en `abonos`.
- **Portal (T-17).** Editar una venta abonada que sigue a crédito **conserva** el abono por su monto y recalcula
  status y saldo; el total nuevo tiene que ser mayor que el abono (si no, 409). Pasarla a contado lo reemplaza por el
  cobro de contado del total. Eliminarla da de baja el abono.

### `tipo: "prospecto"` — el alta de un prospecto (T-40)

Es el **único** tipo que crea una fila de *catálogo* (`cliente` con
`tipo = 'prospecto'`) en vez de una de operación. La proyecta
`cartera-clientes/ClientesService.crearProspecto` (ADR-0009 §2.1).

```jsonc
{
  "clave": "7f2c…-91ab",
  "tipo": "prospecto",
  "fecha_operacion": "2026-09-14",
  "ocurrido_en": "2026-09-14T11:03:22.000-07:00",
  // NO lleva `cliente_id` (lo está creando) ni `folio` (no es una nota firmada)
  "datos": {
    "nombre": "Tacos Aarón",          // nombre del negocio. Obligatorio
    "telefono": "6641112233",          // obligatorio
    "encargado": "Don Aarón",          // obligatorio
    "tipo_negocio_id": "…",            // del catálogo `tipos_negocio`, o null
    "comentarios": "Quiere probar jamaica",  // o null
    "domicilio": "Av. Revolución 1234, Zona Centro",  // T-72: hasta 300; null o ausente si no hay
    "lat": 32.514900, "lng": -117.038200,    // las dos o las dos null
    "foto": null                       // reservado, siempre null por ahora
  }
}
```

> [!info] T-75: la clave es el id del cliente
> La `clave` de un prospecto **es el id** con el que el servidor crea el
> `cliente`. Debe ser uuid (la tablet manda `randomUUID()`); si no lo es,
> `datos-invalidos`. Así una venta capturada sin red contra ese prospecto (que la
> tablet ya registró con ese id) encuentra a su cliente al subir.

> [!note] T-69 volvió obligatorio `encargado` y NO subió la versión
> Pasar un campo de nullable a obligatorio es el mismo tipo de cambio que el §3
> manda versionar, y aun así no se subió, por el mismo motivo que la advertencia
> del §5 (domicilio): subir solo `CONTRATO_ACTUAL` no protege a nadie
> (`CONTRATO_MINIMO` sigue en 1) y subir `CONTRATO_MINIMO` dejaría sin servicio a
> tablets por una rotura que hoy no puede ocurrir, porque la app no se ha
> publicado nunca. Un build viejo que mande `encargado: null` recibe un rechazo
> **por operación** (`datos-invalidos`), no un lote fallido. Revisarlo al
> publicar la primera tablet.

Los campos son los que **dictó el cliente** en agosto de 2026 (ver
`10-Dominio/Entidades/Cliente.md` en el vault). Lo que **no** viaja:

- **`lista_precio_id`, `pct_comision`, `plazo_credito_dias`** (y, hasta T-74, `promocion`): son
  decisiones del administrador. El vendedor no puede dar de alta clientes
  justamente porque el control del precio no es suyo (cambio v2.0).

> [!info] T-72: `domicilio` sí viaja, opcional
> La "Dirección del negocio" que escribió el vendedor, recortada y de hasta 300 caracteres (vacía = `null`). La
> tablet la exige cuando no hay GPS; el servidor solo valida la forma y la guarda en `cliente.domicilio`. Si el alta
> llega **sin** `lat`/`lng` y **con** `domicilio`, el servidor la geocodifica **después del commit** y sin que el push
> espere (un reenvío `duplicada` o un alta rechazada no disparan nada). Una tablet anterior no la manda y no pasa
> nada: `CONTRATO_ACTUAL` sigue en 1.

Seis reglas que se rechazan **por operación**, todas como `datos-invalidos`:

| Qué llega | Por qué se rechaza |
|---|---|
| Un `folio` | `sync_operacion.folio` tiene un `unique` **global**: un folio pegado a un prospecto consumiría un número del espacio de las ventas, y una venta legítima con ese número se rechazaría después como `folio-duplicado` — un fallo que aparece en otra operación, días después |
| Un `cliente_id` | El prospecto **es** el cliente que se está creando |
| Una clave que no es uuid | Es el id del `cliente` que se crea (T-75) |
| Una clave que ya es el id de un `cliente` | La clave es el id del cliente que se crea y ese id está ocupado (T-75). Motivo neutro a propósito ("La clave de este prospecto no es nueva; avisa a la oficina."): no confirma que exista un cliente, que podría ser de otra sucursal |
| Media coordenada | No ubica nada y en el portal se vería como un punto en el meridiano cero: parece un dato bueno |
| Un `domicilio` de más de 300 caracteres, o que no es texto | El motivo empieza por `domicilio:` y dice el tope (T-72) |

**Sin ubicación es un caso normal**, no un error: el vendedor pudo negar el
permiso o no haber señal, y eso no le impide registrar al prospecto.

> [!info] La foto está diferida, y el campo ya viaja
> El cliente la quiere (2026-08-23) *"si esto no se hace lento"*. Falta decidir
> **dónde se guarda el archivo** — el candidato es Supabase Storage, y el alcance
> de Supabase es justo lo que `ADR-0002` dejó abierto. `foto: null` viaja ya para
> que ese ticket no tenga que cambiar el sobre ni la versión del contrato; el
> servidor lo ignora. Ver `10-Dominio/Modulos/T-40 Registro de Prospectos.md`.

> [!success] Con esto se cumple la notificación **Prospectos** (T-56), por dato
> La notificación del portal muestra, los lunes, **qué vendedor registró qué
> prospecto el día anterior**. Al proyectarse, el prospecto queda en `cliente`
> con `tipo = 'prospecto'` y su fila del buzón queda con
> `entidad_tabla = 'cliente'` / `entidad_id`, `vendedor_id` y
> `fecha_operacion`. **Es `sync_operacion.fecha_operacion` y no
> `cliente.created_at`** lo que la notificación tiene que usar: `created_at` es
> cuando el servidor lo *recibió*, y un prospecto capturado el sábado que
> sincroniza el lunes tendría `created_at` del lunes — justo el caso del fin de
> semana que esa notificación describe. T-56 no se construye aquí.

### `datos` de una cobranza (T-20; sin folio desde T-21)

```jsonc
{
  "clave": "uuid del cobro local",
  "tipo": "cobranza",
  "fecha_operacion": "2026-09-14",
  "ocurrido_en": "2026-09-14T12:10:00.000-07:00",
  "cliente_id": "uuid",              // obligatorio en cobranza
  // SIN "folio": la cobranza no lleva folio (T-21). Si llega, se ignora.
  "datos": {
    "venta_nota_id": "uuid",         // la nota que eligió el vendedor (id del pull)
    "monto_centavos": 15000,         // entero, 1..999999999999; puede pasar del saldo
    "metodo_pago": "efectivo",       // efectivo | transferencia | cheque
    "fecha_pago": "2026-09-12"       // AAAA-MM-DD, no posterior a fecha_operacion
  }
}
```

- `cliente_id` viaja **en el sobre** y es **obligatorio**: sin él → `datos-invalidos`.
- **La cobranza no lleva folio** (respuesta del cliente, 2026-10-07: *"Un solo folio"*, *"Porque la
  cobranza no lleva folio"*; solo las ventas se numeran). Si una operación `cobranza` llega **con** `folio`
  —una tablet sin actualizar—, el servidor **lo ignora sin validarlo** y registra el cobro: no se rechaza
  para no perder dinero cobrado, y el folio no se guarda en ningún lado (ni en `cobranza_abono`, ni en
  `saldo_favor_movimiento`, ni en `sync_operacion.folio`, donde ocuparía un número de la serie de ventas).
- **El servidor reparte el pago**, en este orden: la nota elegida hasta su saldo; si sobra, las
  **otras notas pendientes/abonadas del mismo cliente, de la más vieja a la más nueva** (`fecha` y
  luego `folio`); lo que aún sobre queda como **saldo a favor** del cliente. Cada nota que recibe
  dinero gana una fila en `cobranza_abono`; queda `pagada` si su saldo llega a 0 y `abonado` si no.
- **El saldo es derivado**: `monto_total − Σ abonos vivos`, calculado por el servidor al proyectar.
- **Una nota ya pagada, de cuenta perdida o borrada no rechaza el cobro**: su saldo aplicable es 0 y todo el
  monto pasa a las otras notas y al saldo a favor. El dinero sí se cobró.
- El único rechazo del dominio es **`nota-no-encontrada`**: la nota no existe, su cliente no es de
  la sucursal del vendedor, o no es del `cliente_id` del sobre.
- `fecha_pago` es informativa: el corte cuenta el cobro en `fecha_operacion`.
- Cada cobranza se aplica en **su propia transacción** junto con su fila del buzón (§7).

> [!warning] Quitar el folio de la cobranza NO subió la versión (T-21)
> Mismo criterio que el `num_nota` nulo y el `encargado` obligatorio: la app no está publicada y la única
> tablet en uso es la de prueba de Mario. Un build viejo que mande folio en la cobranza no se rompe (se
> ignora); solo gasta un número de su serie local. **Revisarlo al publicar la primera tablet.** Orden de
> despliegue: primero el servidor; después la app nueva, y **antes de instalarla, sincronizar** la tablet
> para subir los cobros pendientes.

### `datos` de una jornada (T-38)

```jsonc
{
  "clave": "uuid de la jornada local",
  "tipo": "jornada",
  "fecha_operacion": "2026-10-10",   // el día de la jornada en la tablet; se guarda tal cual
  "ocurrido_en": "2026-10-10T18:19:55.706Z",   // = cerrada_en
  // SIN "cliente_id" ni "folio": no se refiere a un cliente ni es una nota que nadie firme.
  "datos": {
    "vehiculo_id": "uuid",           // de la sucursal del vendedor, no dado de baja
    "km_inicial": 128450,            // número finito, 0..999999999.9
    "km_final": 128512,              // igual, y no menor que km_inicial
    "abierta_en": "2026-10-10T18:03:53.458Z",    // ISO-8601 CON zona
    "cerrada_en": "2026-10-10T18:19:55.706Z"     // ISO-8601 CON zona
  }
}
```

- Solo viajan jornadas **cerradas** (el buzón es de solo escritura hasta T-43, §7). Cualquier otro campo
  dentro de `datos` se ignora.
- La forma se valida **antes** de abrir la transacción: un campo que falta o con el tipo equivocado es
  `jornada-datos-invalidos` (el `motivo` nombra el campo); `km_final < km_inicial` es `jornada-km-invalido`.
- Dentro de la transacción: un vehículo que no existe, está dado de baja o es de otra sucursal es
  `vehiculo-inexistente` (uno **desactivado** sí entra: el kilometraje se recorrió); una segunda jornada viva
  del mismo vendedor en la misma `fecha_operacion` con **otra** clave es `jornada-duplicada`. La misma clave
  reenviada es `duplicada`, como cualquier operación.
- Se guarda en la tabla `jornada` (`fecha` = `fecha_operacion`, km con una décima) y el buzón apunta a esa fila
  (`entidad_tabla = 'jornada'`).
- Las jornadas que ya estaban en el buzón antes de T-38 **no** se reprocesan (sin backfill).

### `datos` de un alta de ruta (T-37)

```jsonc
{
  "clave": "uuid de la fila local",
  "tipo": "ruta-alta",                 // NO "ruta": ese tipo sigue reservado (la visita de T-39 es "visita")
  "fecha_operacion": "2026-10-12",     // el día de la ruta; se guarda tal cual
  "ocurrido_en": "2026-10-12T16:05:00.000Z",
  // sin "cliente_id" en el sobre (si viene y no coincide con datos, ruta-datos-invalidos) y SIN "folio"
  "datos": { "cliente_id": "uuid" }    // un cliente (no prospecto) de la sucursal del vendedor
}
```

- La forma se valida **antes** de la transacción: sin `cliente_id` uuid en `datos`, con folio en el sobre, o con un
  `cliente_id` en el sobre que no coincide con el de `datos`, es `ruta-datos-invalidos`. Sin `cliente_id` en el
  sobre es lo normal.
- Dentro de la transacción (`RutasDiariasService.agregarAlDia`): un cliente que no existe, está dado de baja, es de
  otra sucursal o es **prospecto** es `cliente-inexistente`. Si ya había una fila viva de ese vendedor, fecha y
  cliente subida con **otra** clave, es `ruta-duplicada` (la tablet la trata como aplicada). La misma clave
  reenviada es `duplicada`, como cualquier operación.
- Se guarda en `ruta` con `fecha = fecha_operacion`, `origen = 'vendedor'`, `tipo = 'diaria'` y `orden = max + 1`
  entre las vivas de ese vendedor y día. El buzón apunta a esa fila (`entidad_tabla = 'ruta'`) y conserva el
  `cliente_id` en su `datos`.

### `datos` de una visita sin venta (T-39)

```jsonc
{
  "clave": "uuid de la fila local",     // ES el id de la visita en el servidor: debe ser uuid
  "tipo": "visita",
  "fecha_operacion": "2026-10-17",      // el día al que cuenta la visita
  "ocurrido_en": "2026-10-17T18:40:00.000Z",
  "cliente_id": "uuid",                 // en el SOBRE: pasa por el alcance del lote. Sin "folio"
  "datos": {
    "motivo_visita_id": "uuid",         // del catálogo motivos_visita (vivo o dado de baja)
    "visitada_en": "2026-10-17T11:40:00-07:00",
    "observaciones": "Cortina abajo",   // opcional, <= 500
    "atendio": null,                    // opcional, <= 120
    "lat": null, "lng": null,           // las dos o ninguna
    "precision_m": null,                // >= 0
    "direccion_texto": "Frente al parque" // <= 300; obligatoria si no hay lat/lng
  }
}
```

- La forma se valida **antes** de la transacción (`prepararVisita`): clave no uuid, folio en el sobre, sin
  `cliente_id`, o `datos` mal formado (incluida la falta de ubicación) es `datos-invalidos` con un motivo que
  nombra el campo. Los textos se recortan y un texto vacío se guarda como `null`.
- Dentro de la transacción (`VisitasService.registrarVisita`): un motivo que no existe es
  `motivo-visita-inexistente`; **uno dado de baja sí se acepta** (el vendedor lo eligió sin red). Un id que ya
  ocupa otra visita es `visita-id-ocupado`, con motivo neutro. La misma clave reenviada es `duplicada`.
- **El servidor no revisa "exige foto" ni "exige nombre"**: lo exige la tablet al guardar.
- Se guarda en `visita` con `id = clave` y `fecha = fecha_operacion`; el buzón apunta a esa fila
  (`entidad_tabla = 'visita'`). Puede haber varias visitas al día por cliente, y se puede visitar a un prospecto.
- **Orden del push**: `jornadas → prospectos → ventas → cobranzas → notas-no-cobradas → visitas → gastos → mantenimientos → movimientos → cortes → rutas`. La visita a un prospecto
  capturado sin red necesita que su alta ya haya entrado en un lote anterior (el alcance se comprueba una vez por
  lote, como la venta de bienvenida de T-75).

### `datos` de una nota no cobrada

El vendedor, sin red, deja un comentario de por qué no cobró una nota que la oficina le asignó (`nota_asignada`).

```jsonc
{
  "clave": "uuid de la fila local",     // ES el id del comentario en el servidor: debe ser uuid
  "tipo": "nota-no-cobrada",
  "fecha_operacion": "2026-11-13",      // el día al que cuenta el comentario
  "ocurrido_en": "2026-11-13T18:40:00.000Z",
  "cliente_id": "uuid",                 // en el SOBRE: pasa por el alcance del lote. Sin "folio"
  "datos": {
    "venta_nota_id": "uuid",            // la nota; tiene que ser del cliente del sobre
    "comentario": "No estaba el encargado", // 1..300 tras recortar
    "registrado_en": "2026-11-13T10:40:00-08:00" // instante ISO-8601 con zona
  }
}
```

- La forma se valida **antes** de la transacción (`prepararNotaNoCobrada`): clave no uuid, folio en el sobre, sin
  `cliente_id`, `datos` que no es objeto, `venta_nota_id` no uuid, `comentario` vacío o de más de 300, o
  `registrado_en` sin zona es `datos-invalidos` con un motivo que nombra el campo.
- Dentro de la transacción (`NotasNoCobradasService.registrar`): una nota que no existe, que es de **otro cliente** que
  el del sobre o de otra sucursal es `nota-no-encontrada`, con el mismo motivo neutro para los tres casos. Una nota
  **borrada después** del comentario sí se acepta. Un id que ya ocupa otro comentario es `nota-no-cobrada-id-ocupado`,
  con motivo neutro; la misma clave reenviada es `duplicada`.
- **El servidor no revisa que la nota siga asignada** a ese vendedor: la oficina pudo pasarla a otro mientras la tablet
  estaba sin red, y el comentario ya se escribió.
- Se guarda en `nota_no_cobrada` con `id = clave` y `fecha = fecha_operacion`; el buzón apunta a esa fila
  (`entidad_tabla = 'nota_no_cobrada'`). Puede haber varios comentarios sobre la misma nota.
- **Orden del push**: `jornadas → prospectos → ventas → cobranzas → notas-no-cobradas → visitas → gastos → movimientos → cortes → rutas`.

### `datos` de un gasto de la ruta (T-30/T-31)

```jsonc
{
  "clave": "uuid de la fila local",     // ES el id del gasto en el servidor: debe ser uuid
  "tipo": "gasto",
  "fecha_operacion": "2026-10-20",      // el día al que cuenta el gasto (Tesorería y el corte)
  "ocurrido_en": "2026-10-20T18:40:00.000Z",
  // sin "cliente_id" y sin "folio": un gasto no es de un cliente ni es una nota
  "datos": {
    "campo_egreso_id": "uuid",          // del catálogo campos_egreso (vivo o dado de baja)
    "monto_centavos": 25050,            // entero, 1..999 999 999 999
    "registrado_en": "2026-10-20T11:40:00-07:00",
    "comentario": "Ticket de la gasolinera" // opcional, <= 200
  }
}
```

- La forma se valida **antes** de la transacción (`prepararGasto`): clave no uuid, folio o `cliente_id` en el
  sobre, o `datos` mal formado es `datos-invalidos` con un motivo que nombra el campo. El comentario se recorta y uno
  vacío se guarda como `null`.
- Dentro de la transacción (`GastosService.registrarGasto`, `modules/compras-egresos/`): un campo que no existe es
  `campo-egreso-inexistente`; **uno dado de baja sí se acepta**, y el servidor **no** revisa "se usa en la app". Un
  id que ya ocupa otro gasto es `gasto-id-ocupado`, con motivo neutro. La misma clave reenviada es `duplicada`.
- Se guarda en `gasto` con `id = clave`, `fecha = fecha_operacion` (nunca re-derivada de `registrado_en`),
  `metodo = 'efectivo_cobranza_dia'`, `origen = 'app'`, `quien` = el nombre del vendedor y una copia del nombre y
  el tipo del campo. El buzón apunta a esa fila (`entidad_tabla = 'gasto'`).
- Tesorería **lee** la tabla `gasto` (no copia nada) y resta el gasto de la cuenta de efectivo de la sucursal.
- **Orden del push**: `jornadas → prospectos → ventas → cobranzas → notas-no-cobradas → visitas → gastos → movimientos → cortes → rutas`.
- Las operaciones `gasto` que llegaron antes de T-30/T-31 (ninguna tablet las mandaba) se quedan en el buzón sin
  proyectar y sin relleno.

### `datos` de un comentario de mantenimiento de vehículo (Mantenimiento Vehículos)

```jsonc
{
  "clave": "uuid de la fila local",     // ES el id en mantenimiento_vehiculo: debe ser uuid
  "tipo": "mantenimiento-vehiculo",
  "fecha_operacion": "2026-11-30",      // el día al que cuenta
  "ocurrido_en": "2026-11-30T18:40:00.000Z", // se guarda como registrado_en
  // sin "cliente_id" y sin "folio"
  "datos": {
    "vehiculo_id": "uuid",              // el vehículo de la jornada
    "comentario": "Le suenan las balatas" // se recorta; 1..300 caracteres
  }
}
```

- Meramente informativo: sin monto ni estados. Sucursal y vendedor salen del token.
- La forma se valida antes de la transacción (`prepararMantenimientoVehiculo`): clave no uuid, folio o `cliente_id`
  en el sobre, `vehiculo_id` no uuid o comentario vacío / de más de 300 es `datos-invalidos`.
- Dentro de la transacción (`MantenimientosVehiculoService.registrar`, `modules/rutas/`): un vehículo de otra
  sucursal o dado de baja es `vehiculo-inexistente` (**uno desactivado sí entra**, como la jornada); un id que ya
  ocupa otro registro es `mantenimiento-id-ocupado`, motivo neutro. La misma clave reenviada es `duplicada`.
- Se guarda en `mantenimiento_vehiculo` (la tabla de Procesos, PR #183) con `id = clave`, `fecha = fecha_operacion`,
  `vendedor_id` del token, `nombre` y `capturo_usuario_id` nulos y `created_at = ocurrido_en`. El buzón
  apunta a esa fila (`entidad_tabla = 'mantenimiento_vehiculo'`).
- **Orden del push**: `… → gastos → mantenimientos → movimientos → …`.

### `datos` de un movimiento de inventario (T-27 pieza 2)

```jsonc
{
  "clave": "uuid de la fila local",     // ES el id del movimiento en el servidor: debe ser uuid
  "tipo": "movimiento",
  "fecha_operacion": "2026-10-23",      // el día al que cuenta (el corte de inventario)
  "ocurrido_en": "2026-10-23T18:40:00.000Z",
  "cliente_id": "uuid",                 // SOLO en merma_cliente y cambio; pasa por el alcance del lote. Sin "folio"
  "datos": {
    "tipo": "merma_cliente",            // merma_cliente | merma_trayecto | consumo | cambio
    "motivo_merma_id": "uuid",          // opcional; SOLO en merma_cliente y merma_trayecto (rediseño pieza 4)
    "comentario": null,                 // opcional, <= 300
    "registrado_en": "2026-10-23T11:40:00-07:00",
    "lineas": [
      { "presentacion_id": "uuid", "sentido": "recibido", "piezas": 3 },  // lo dañado que devolvió
      { "presentacion_id": "uuid", "sentido": "entregado", "piezas": 2 }  // la reposición
    ]
  }
}
```

- La forma se valida **antes** de la transacción (`prepararMovimiento` + `normalizarDatosMovimiento`): clave no uuid,
  folio en el sobre, `cliente_id` presente en `merma_trayecto`/`consumo` o ausente en `merma_cliente`/`cambio`, o `datos` mal
  formado es `datos-invalidos` con un motivo que nombra el campo. Una `merma_cliente` lleva al menos una línea
  `recibido`; `merma_trayecto` y `consumo`, solo líneas `entregado` (al menos una); un **`cambio`** (rediseño pieza 4:
  lo `recibido` regresa al inventario del vendedor, lo `entregado` sale; no se cobra diferencia) lleva al menos una
  línea `recibido` **y** al menos una `entregado`. Piezas enteras 1–99 999; una
  presentación una sola vez por sentido; de 1 a 200 líneas; el comentario se recorta y uno vacío es `null`.
- **`motivo_merma_id`** (rediseño pieza 4, aditivo): uuid del catálogo `motivo_merma`, **opcional para el servidor**
  (una tablet vieja manda la merma sin él y entra con `null`; la app nueva lo exige). Solo en `merma_cliente` y
  `merma_trayecto`: en `cambio` o `consumo`, o si no es uuid, es `datos-invalidos` (`motivo_merma_id: …`).
- Dentro de la transacción (`MovimientosService.registrarMovimiento`, `modules/inventario/`): una presentación que
  nunca existió es `datos-invalidos` (una dada de baja **sí** se acepta); un motivo de merma que nunca existió es
  `motivo-merma-inexistente` (uno dado de baja **sí** se acepta y el servidor no mira `aplica_cliente`/`aplica_vehiculo`); un id que ya ocupa otro movimiento es
  `movimiento-id-ocupado`, con motivo neutro. La misma clave reenviada es `duplicada`.
- **El servidor no revisa el límite de consumo ni la existencia**: las piezas ya salieron; lo exige la tablet.
- En el corte de mercancía, Inventario por vendedor y la existencia de la venta del portal, un `cambio` **suma** lo
  `recibido` y **resta** lo `entregado` de las piezas teóricas por regresar; no es merma (no entra a la merma teórica).
- Se guarda en `movimiento_inventario` con `id = clave`, `fecha = fecha_operacion` y la sucursal del token, y sus
  líneas en `movimiento_inventario_linea`. El buzón apunta a esa fila (`entidad_tabla = 'movimiento_inventario'`).
- **Orden del push**: `jornadas → prospectos → ventas → cobranzas → notas-no-cobradas → visitas → gastos → movimientos → cortes → rutas`. Una
  merma a un prospecto cuya alta viaja en el mismo lote cae `cliente-fuera-de-alcance` (como la visita) y entra en el
  lote siguiente con la misma clave.

### `datos` de un corte del vendedor (rediseño pieza 6)

El corte que el vendedor hace en la tablet al cerrar el día (spec del rediseño §13): por apartado, lo que decía el
sistema de la tablet y lo que él capturó. **Es informativo**: no mueve saldos, existencias ni el corte de mercancía de
la oficina (`corte_mercancia`).

```jsonc
{
  "clave": "uuid de la fila local",     // ES el id del corte en el servidor: debe ser uuid
  "tipo": "corte",
  "fecha_operacion": "2026-11-25",      // el día de la jornada que cerró
  "ocurrido_en": "2026-11-26T01:30:00.000Z",
  // sin "cliente_id" ni "folio"
  "datos": {
    "efectivo": { "esperado_centavos": 432500, "traido_centavos": 430000 },
    "notas": [
      { "folio": "TJ261125AP01", "traida": true, "saldo_centavos": 30000 }
    ],
    "inventario": [
      { "presentacion_id": "uuid", "sistema": 8, "contado": 7 }
    ],
    "merma": { "sistema": 5, "contado": 5 },
    "enviado_en": "2026-11-25T17:30:00-08:00"
  }
}
```

- `efectivo.esperado_centavos` es lo que debe traer según la tablet (contado + abonos al vender + cobros en efectivo −
  gastos) y **puede ser negativo**; `traido_centavos`, entero ≥ 0. `notas` (0–500) son las del apartado, con `traida`
  = palomeada y el saldo que tenían; `inventario` (0–200) una entrada por presentación (uuid, **sin repetir**) con las
  buenas del sistema y las contadas; `merma` es un solo total. Todo entero ≥ 0 salvo el esperado. **No se revisa que el
  folio ni la presentación existan.**
- La tablet manda **0** en lo que quedó sin capturar (efectivo, una presentación sin contar, la merma) y una presentación
  contada que el sistema no traía va con `sistema: 0`.
- La forma se valida **antes** de la transacción (`prepararCorte` + `normalizarDatosCorte`): clave no uuid, folio o
  `cliente_id` en el sobre, o `datos` mal formado es `datos-invalidos` con un motivo que nombra el campo
  (`inventario[0].contado: …`). Un corte enviado ya no cambia en la tablet: un rechazo de forma es para siempre.
- Dentro de la transacción (`CortesVendedorService.registrarCorte`, `modules/rutas/`): **uno vivo por vendedor y día**.
  Otro corte de ese día con **otra** clave es `corte-duplicado` (la tablet lo deja en `error`, como `jornada-duplicada`);
  la misma clave reenviada es `duplicada`. Un id que ya ocupa otro registro es `datos-invalidos` con motivo neutro
  (`clave: …`), como el `id-ocupado` del prospecto.
- Se guarda en `corte_vendedor` con `id = clave`, `fecha = fecha_operacion`, la sucursal del token y tres `jsonb` en el
  formato de arriba: `efectivo`, `notas` e `inventario` = `{ "renglones": [...], "merma": {...} }`. El buzón apunta a
  esa fila (`entidad_tabla = 'corte_vendedor'`).
- **Orden del push**: `jornadas → prospectos → ventas → cobranzas → notas-no-cobradas → visitas → gastos → movimientos → cortes → rutas`.
- Un servidor anterior a la pieza 6 lo rechaza `tipo-desconocido` y la tablet lo reintenta en la siguiente
  sincronización; una tablet que no conoce el tipo simplemente no lo manda. `CONTRATO_ACTUAL` sigue en 1.

### Fotos: subida y descarga (canal aparte del lote; T-40, T-39, T-30, T-73)

La foto **no** viaja dentro de la operación: va por su propio request, sin `contrato` ni `resultados[]`, solo
códigos HTTP. Así una imagen pesada o cortada nunca rechaza la operación a la que pertenece.

- **`POST /sync/foto/:clave`** (`@SoloApp`, cuerpo = el JPEG crudo, máx. 2 MB). La `clave` es la de una operación
  `prospecto`, `visita`, `gasto` **o** `venta` (la firma del cliente, T-73) del vendedor del token. 404 si nadie tiene
  esa clave (o la operación se rechazó: no dejó fila) o si la fila ya no existe (una venta eliminada en el portal);
  403 si es de otro vendedor; 409 si es de otro tipo, aún no está proyectada o es una venta que no espera firma
  ("Esa venta no espera firma."); 413 si pesa de más; 415 si no es un JPEG completo. Responde
  `200 { clave, subida_en }` también la primera vez. La tablet trata el **404 de la firma de una venta** como definitivo (la venta ya se aceptó, así que solo puede haberse eliminado en el portal) y deja de reintentarla; para las demás fotos un 404 sigue siendo temporal.
- **Nombre del archivo (T-78):** `cliente-<cliente.id>.jpg`, `visita-<visita.id>.jpg`, `gasto-<gasto.id>.jpg` (T-30) y
  `venta-<venta_nota.id>-firma.jpg` (T-73), nunca la clave. Reenviar escribe el mismo nombre: un solo archivo. Los
  archivos de antes (`<clave>.jpg`) no se migran; el servidor siempre lee por `foto_archivo` / `firma_archivo`.
- La foto del prospecto se anota en `cliente.foto_archivo/foto_subida_en`; la de la visita, en
  `visita.foto_archivo/foto_subida_en`; la del gasto (el ticket, opcional), en
  `gasto.foto_archivo/foto_subida_en`; la firma de la venta, en `venta_nota.firma_archivo/firma_subida_en` (solo si `firma_esperada`).
- **`GET /sync/foto/cliente/:clienteId`** (`@SoloApp`): el JPEG de la foto del cliente o prospecto si es de la
  sucursal del vendedor y está vivo; **404** si no tiene foto o no está en su alcance (no 403: no confirma que
  exista). La tablet lo pide cuando `foto_subida_en` (§5) es más nuevo que su copia. Las fotos de visitas y de gastos **no**
  bajan a la tablet; la del gasto la ve el portal en `GET /gastos/:id/foto`. La firma de la venta tampoco baja; el portal la ve en `GET /ventas/:id/firma`.

### Respuesta a una carga: `POST /sync/cargas/:id/respuesta` (T-27)

Canal aparte del lote, como las fotos: sin `contrato` ni `resultados[]`, solo códigos HTTP. `@SoloApp`, con el mismo
`Authorization: Bearer` de siempre; **no renueva la sesión** por su cuenta (un `401` lo resuelve la tablet
sincronizando y reintentando una vez).

Forma nueva (rediseño pieza 3): la lista de presentaciones aceptadas. Un renglón se acepta o no completo; lo no
aceptado es **definitivo** y llega, si hace falta, en una recarga nueva.

```jsonc
{ "version": 1, "aceptadas": ["<presentacion_id>", "<presentacion_id>"] } // todas o una parte: aceptada
{ "version": 1, "aceptadas": [] }                                        // ninguna: rechazada, sin motivo
```

Forma vieja (tablets sin actualizar), sigue funcionando:

```jsonc
{ "version": 1, "accion": "aceptar" }                              // todos los renglones; sin motivo
{ "version": 1, "accion": "rechazar", "motivo": "Faltan 2 cajas" } // ningún renglón; 1..300, se recorta
```

- **200** con la carga (`CargaPull`) ya respondida, con `aceptada` en cada renglón. La **misma** respuesta otra vez
  (reintento de red, doble toque; la misma lista en cualquier orden) es 200 sin reescribir nada.
- **400** si la forma no vale: una presentación de la lista que no es de la carga o que viene dos veces, la lista con
  `accion` o con `motivo`, sin lista ni `accion`, `aceptar` con motivo, `rechazar` sin motivo o de más de 300.
- **404** si la carga es de otro vendedor, no existe o se eliminó (no confirma que exista). La tablet sincroniza.
- **409** `{ message, carga }` si la `version` ya no coincide (el portal la editó; se revisa **antes** que la lista,
  que puede traer un renglón que ya no está) o ya tiene otra respuesta (otra lista, otro estado). La tablet aplica la
  carga del cuerpo, sincroniza y pide revisarla de nuevo: **nunca acepta lo que no vio**.

Sin red no se puede aceptar (D6): la carga ocurre en la planta, con WiFi y con el almacenista enfrente.

### Respuesta `200` — parcial y honesta

```jsonc
{
  "contrato": 1,
  "recibido_en": "2026-08-07T21:00:01.000Z",
  "resumen": { "recibidas": 50, "aplicadas": 47, "duplicadas": 0, "rechazadas": 3 },
  "resultados": [
    { "clave": "…", "tipo": "jornada", "estado": "aplicada",  "id_servidor": "uuid" },
    { "clave": "…", "tipo": "venta",   "estado": "duplicada", "id_servidor": "uuid" },
    { "clave": "…", "tipo": "venta",   "estado": "rechazada",
      "codigo": "cliente-fuera-de-alcance", "motivo": "El cliente … no es de tu sucursal." }
  ]
}
```

- **`200` aunque haya rechazos.** El estado HTTP habla del lote (*lo recibí y lo
  procesé*); el detalle por operación va en el cuerpo. Un `4xx` obligaría a la
  tablet a adivinar si reintenta el lote entero, que es como se duplican
  operaciones.
- **`resultados` va en el orden del lote**, posición a posición.
- Nada de todo-o-nada silencioso ni de éxito falso: si 3 de 50 fallan, entran
  las 47 y la respuesta nombra las 3 con su motivo.

### Códigos de rechazo

Son un enum cerrado a propósito: la tablet tiene que poder decidir **sin leer
texto en español** si reintenta o si avisa al vendedor.

| `codigo` | Qué pasó |
|---|---|
| `tipo-desconocido` | El servidor no conoce ese `tipo` (la tablet es más nueva) |
| `clave-invalida` | `clave` ausente, vacía o de más de 100 caracteres |
| `clave-repetida-en-el-lote` | Dos operaciones del mismo envío traen la misma clave |
| `fecha-invalida` | `fecha_operacion` no es `AAAA-MM-DD` |
| `fecha-futura` | `fecha_operacion` más de 1 día por delante (§4) |
| `momento-invalido` | `ocurrido_en` no es ISO-8601 |
| `datos-invalidos` | `datos` no cumple la forma de su tipo (o la operación entera no es un objeto). En una venta, el `motivo` nombra el campo (`lineas[2].cantidad: …`). Es un bug de la tablet |
| `cliente-fuera-de-alcance` | El `cliente_id` no existe, no es de su sucursal, o no es un uuid válido |
| `folio-invalido` | El `folio` no tiene el formato de ADR-0001, o contradice a su propia operación (dice otra sucursal, otra fecha u otro vendedor) |
| `folio-duplicado` | **Colisión de folios**: otra operación ya subió ese folio |
| `presentacion-inactiva` | Una línea de venta nombra una presentación que no existe, está dada de baja o cuyo producto está inactivo. Se reintenta en la siguiente sincronización (T-16) |
| `precio-no-asignado` | Una línea con cantidad > 0 y el cliente no tiene **ningún** precio para esa presentación vigente a `fecha_operacion` ni asignado después, hasta hoy. Comprueba existencia, nunca valor. Se recupera cuando el portal asigna el precio y la tablet vuelve a sincronizar (T-16) |
| `tipo-negocio-inexistente` | El `tipo_negocio_id` de un alta de `prospecto` no existe o está dado de baja (T-40). **No es un bug de la tablet**: su catálogo se quedó viejo. Entra solo en la siguiente sincronización **después de que la oficina reactive el tipo de negocio** (la tablet reenvía el mismo id); mientras tanto el alta y su venta quedan en `error`, y el vendedor no debe volver a capturar al prospecto |
| `nota-no-encontrada` | La nota que se cobra no existe, su cliente no es de la sucursal del vendedor, o no es del `cliente_id` del sobre. Una nota que ya está pagada, de cuenta perdida, de promoción o borrada **no** cae aquí: el cobro se acepta y va a otras notas o a saldo a favor. La tablet la reenvía en cada sincronización (T-20). En `nota-no-cobrada` significa que la nota comentada no existe, no es del `cliente_id` del sobre o no es de la sucursal del vendedor: la tablet deja la fila en `error` y **no** la reintenta (la cobranza sí se reenvía) |
| `jornada-datos-invalidos` | `datos` de una jornada no tiene la forma del §6 (falta un campo, un km fuera de 0..999999999.9, un instante sin zona). El `motivo` nombra el campo. Bug de la tablet (T-38) |
| `jornada-km-invalido` | `km_final` menor que `km_inicial`: el odómetro no retrocede (T-38) |
| `vehiculo-inexistente` | El vehículo de la jornada no existe, está dado de baja o es de otra sucursal que la del vendedor. Uno desactivado sí entra. Se reintenta en la siguiente sincronización (T-38) |
| `jornada-duplicada` | Ya hay una jornada viva de ese vendedor en esa fecha subida con **otra** clave. La misma clave es `duplicada`, no esto (T-38) |
| `ruta-datos-invalidos` | `datos.cliente_id` de un `ruta-alta` falta o no es uuid, el sobre trae folio, o el `cliente_id` del sobre no coincide con el de `datos`. Bug de la tablet (T-37) |
| `cliente-inexistente` | El cliente de un `ruta-alta` no existe, está dado de baja, es de otra sucursal o es prospecto. Se reintenta; el vendedor puede quitar la fila (T-37) |
| `ruta-duplicada` | Ya había una fila viva de ese vendedor, fecha y cliente con **otra** clave. **La tablet la trata como aplicada** (T-37) |
| `motivo-visita-inexistente` | El `motivo_visita_id` de una visita no existe. Uno dado de baja **sí** se acepta. Se reintenta (T-39) |
| `visita-id-ocupado` | El id (la clave) de la visita ya lo ocupa otro registro. Motivo neutro; avisar a la oficina (T-39) |
| `nota-no-cobrada-id-ocupado` | El id (la clave) del comentario de nota no cobrada ya lo ocupa otro registro. Motivo neutro; avisar a la oficina |
| `campo-egreso-inexistente` | El `campo_egreso_id` de un gasto no existe. Uno dado de baja **sí** se acepta y "se usa en la app" no se revisa. Se reintenta (T-30/T-31) |
| `gasto-id-ocupado` | El id (la clave) del gasto ya lo ocupa otro registro. Motivo neutro; avisar a la oficina (T-30/T-31) |
| `mantenimiento-id-ocupado` | El id (la clave) del comentario de mantenimiento ya lo ocupa otro registro. Motivo neutro |
| `movimiento-id-ocupado` | El id (la clave) del movimiento de inventario ya lo ocupa otro registro. Motivo neutro; avisar a la oficina (T-27 pieza 2) |
| `motivo-merma-inexistente` | El `motivo_merma_id` de un movimiento no existe. Uno dado de baja **sí** se acepta y las banderas `aplica_*` no se revisan. Se reintenta (rediseño pieza 4) |
| `corte-duplicado` | Ya hay un corte vivo de ese vendedor ese día, subido con **otra** clave (la misma clave es `duplicada`). Se queda en `error`; avisar a la oficina (rediseño pieza 6) |

`clave-repetida-en-el-lote` no se resuelve como `duplicada`: un duplicado dentro
de un mismo envío no es un reintento, es un bug del cliente, y llamarlo
duplicada lo escondería.

---

## 7. Idempotencia

> **Reenviar el mismo lote no duplica operaciones.**
> La WiFi del negocio se cae a media subida y la tablet reintenta. Cobrar dos
> veces sería el peor fallo posible de este sistema.

### La clave

`clave` es el **`id` local de la fila en SQLite**: un uuid v4 generado en la
tablet **al capturar** la operación. No cambia nunca — ni entre reintentos, ni
entre versiones de la app. Para un `prospecto`, además, la clave
pasa a ser el `id` del `cliente` creado (T-75).

La regla vive en un `unique (vendedor_id, clave_idempotencia)` de la tabla
`sync_operacion`, **no** en una comprobación del servicio: entre el `SELECT` y el
`INSERT` de esa comprobación cabe el segundo reintento del mismo lote, que es
exactamente lo que hay que evitar.

El unique es **por vendedor**: dos tablets no comparten espacio de nombres, así
que una no puede bloquear las operaciones de otra.

### Qué devuelve un reenvío

`estado: "duplicada"` y **el mismo `id_servidor`** que devolvió el primer envío.
La tablet lo trata como éxito: si lo tratara como error, reintentaría esa
operación para siempre.

### Una operación rechazada NO deja fila

Y por tanto **no consume su clave**. Si la consumiera, esa fila local quedaría
rechazada para siempre y el vendedor no podría reenviar una versión corregida.
El rechazo se recalcula en cada intento: es determinista y no necesita memoria.

### Una transacción por operación (T-16, ADR-0009)

Cuando un `tipo` tiene un módulo de dominio que lo proyecta (hoy `venta`,
`cobranza`, `prospecto`, `jornada`, `ruta-alta`, `visita`, `gasto`, `movimiento`, `nota-no-cobrada` y `corte`), cada operación del lote se aplica **en su
propia transacción**:

1. `INSERT` en `sync_operacion` con `on conflict (vendedor_id, clave_idempotencia) do nothing`.
   Si no insertó, es `duplicada` y **no se vuelve a proyectar**.
2. El módulo dueño escribe sus tablas y el buzón anota `entidad_tabla` / `entidad_id`:
   - `VentasService.registrarVenta` → `venta_nota` + `venta_nota_detalle` (y, si es de contado
     con monto > 0, su fila `cobranza_abono` de origen `venta_contado`); la entidad es la
     `venta_nota`.
   - `CobranzasService.registrarCobranza` → bloquea `for update`, en orden de `id`, las notas
     cobrables del cliente y la elegida; reparte; escribe el pago en `cobro` (T-34) y, colgadas de él
     con `cobro_id`, una fila `cobranza_abono` por nota que recibe dinero, su `status` y, si sobra, un
     `saldo_favor_movimiento`. La entidad es el `cobro` (antes de T-34 era la primera fila
     `cobranza_abono` o el movimiento). El contrato con la tablet no cambia.
   - `JornadasService.cerrarJornada` (T-38) → comprueba que el vehículo sea de la sucursal del vendedor y no
     esté dado de baja, e inserta en `jornada` con `on conflict (vendedor_id, fecha) where deleted_at is null
     do nothing`; si no insertó, `jornada-duplicada`. La entidad es la fila de `jornada`.
   - `RutasDiariasService.agregarAlDia` (T-37) → comprueba el cliente (vivo, de la sucursal, `tipo = 'cliente'`),
     bloquea la fila del vendedor (`for no key update`, para serializar con el portal), calcula el orden siguiente
     e inserta en `ruta` con `on conflict (vendedor_id, fecha, cliente_id) where deleted_at is null and tipo =
     'diaria' do nothing`; si no insertó, `ruta-duplicada`. La entidad es la fila de `ruta`.
   - `VisitasService.registrarVisita` (T-39) → comprueba que el motivo exista (**aunque esté dado de baja**) e
     inserta en `visita` con `id = clave` y `on conflict (id) do nothing`; si no insertó, `visita-id-ocupado`.
     La entidad es la fila de `visita`.
   - `NotasNoCobradasService.registrar` → lee la nota (**aunque esté borrada**) y comprueba que sea del cliente y la
     sucursal del sobre (si no, `nota-no-encontrada`); inserta en `nota_no_cobrada` con `id = clave` y
     `on conflict (id) do nothing`; si no insertó, `nota-no-cobrada-id-ocupado`. **No consulta `nota_asignada`.**
     La entidad es la fila de `nota_no_cobrada`.
   - `GastosService.registrarGasto` (T-30/T-31) → comprueba que el campo exista (**aunque esté dado de baja**),
     copia su nombre y su tipo e inserta en `gasto` con `id = clave` y `on conflict (id) do nothing`; si no
     insertó, `gasto-id-ocupado`. La entidad es la fila de `gasto`.
   - `MovimientosService.registrarMovimiento` (T-27 pieza 2) → comprueba que existan las presentaciones (**aunque
     estén dadas de baja**) y, si viene, el motivo de merma (**aunque esté dado de baja**; si no, `motivo-merma-inexistente`), inserta en `movimiento_inventario` con `id = clave` y `on conflict (id) do nothing` (si no
     insertó, `movimiento-id-ocupado`) y luego sus líneas. La entidad es la fila de `movimiento_inventario`.
   - `CortesVendedorService.registrarCorte` (rediseño pieza 6) → inserta en `corte_vendedor` con `id = clave` y
     `on conflict do nothing` (sin árbitro: el único vivo por vendedor y día o el id); si no insertó y el vendedor ya
     tiene un corte vivo ese día, `corte-duplicado`; si no, `datos-invalidos` neutro. La entidad es la fila de
     `corte_vendedor`.
3. `commit` → `aplicada`. Si el dominio rechaza (`presentacion-inactiva`,
   `precio-no-asignado`, `nota-no-encontrada`, `vehiculo-inexistente`, `jornada-duplicada`, `cliente-inexistente`, `ruta-duplicada`, `motivo-visita-inexistente`, `visita-id-ocupado`, `campo-egreso-inexistente`, `gasto-id-ocupado`, `mantenimiento-id-ocupado`, `movimiento-id-ocupado`, `motivo-merma-inexistente`, `nota-no-cobrada-id-ocupado`, `corte-duplicado`),
   `rollback`: no queda **ni** la fila de negocio **ni** la del buzón.

Los tipos reservados sin módulo (`merma`, `ruta`) se guardan en el buzón y
quedan `aplicada` con `entidad_id` nulo, como hasta ahora.
Las operaciones se aplican **en el orden del lote**, y un error inesperado a mitad
de lote deja comprometidas las anteriores (cada una tuvo su `commit`): el reintento
de la tablet las recibe como `duplicada`.

Si Postgres elige víctima de un deadlock (`40P01`) o de una serialización (`40001`)
a la transacción de una operación, `push` la reintenta desde el principio hasta
**3 intentos en total** (`reintentarAnteConflicto`, `apps/backend/src/modules/sincronizacion/reintento.ts`,
con `esConflictoDeConcurrencia` en `database/errores-postgres.ts`); el perdedor de dos
reintentos simultáneos del mismo lote ya ve la fila confirmada y cae en
`on conflict do nothing` → `duplicada`.

> [!danger] La colisión de folio se clasifica DESPUÉS del rollback
> Un `unique_violation` aborta la transacción entera de Postgres: cualquier consulta
> posterior con esa misma transacción falla. Por eso el desempate (¿ya existe esa
> `clave` para el vendedor? → `duplicada`; si no → `folio-duplicado`) corre **fuera**
> de la transacción, con la conexión normal.

### Cómo convive con el folio (T-14, implementado)

> [!warning] Esto corrige lo que T-07 había escrito aquí
> T-07 anticipó que *"el folio se emitirá **al proyectar**… lo pone el
> **servidor**"*. **Es incorrecto y ADR-0001 manda.** Ese ADR **descarta
> explícitamente** generar el folio en el servidor (su opción 3): la tablet
> opera sin red toda la jornada y el folio se escribe en la **nota física que el
> cliente firma**, en campo — no puede esperar a la sincronización.
>
> T-07 acertó en la **capa** y erró en el **emisor**. Ver el ADR-0007 del vault.

**El folio lo emite la tablet, offline.** Viaja en el push como campo
**opcional** (`folio`), y el servidor no lo emite: lo **valida** y lo defiende.

1. `sync_operacion` sigue siendo el buzón de entrada, con su clave del cliente.
2. La tablet emite el folio al **capturar** la operación, con su contador local
   por vendedor + sucursal + día (`apps/tablet/src/datos/repositorios/folios.ts`).
3. El servidor lo comprueba en dos capas, y las dos hacen falta:
   - **Coherencia** — el folio repite la sucursal, el día y el vendedor, datos
     que el servidor ya conoce por su cuenta. Si no coinciden → `folio-invalido`.
   - **Colisión** — un `unique` **global** sobre `sync_operacion.folio`. Si otra
     operación ya lo usó → `folio-duplicado`, rechazo **por operación**.
4. Al proyectar, el folio se **copia** a `venta_nota.folio` (que ya nació
   `unique` en T-05). **No se re-emite.** Implementado en T-16 para `venta`. La
   `cobranza` **no lleva folio** desde T-21 (§6). Un reenvío no vuelve a proyectar y
   devuelve el mismo `id_servidor`, y el buzón guarda en `entidad_tabla` /
   `entidad_id` a qué fila de negocio se convirtió la operación.

Lo que T-07 dejó bien y sigue en pie: la clave y el folio viven en **capas
distintas**. La clave identifica el *transporte* y no cambia entre reintentos;
el folio identifica el *hecho de negocio* y solo se emite una vez.

> [!danger] Ojo al desempatar el `23505`
> Un reenvío legítimo trae la **misma clave Y el mismo folio**, así que choca
> contra los dos uniques. Se mira **primero la clave**: si esa fila ya existe es
> `duplicada`, no colisión. Traducir cualquier `23505` a `folio-duplicado`
> dejaría los reintentos normales (la WiFi que se cae a media subida) marcados
> en error y la tablet los repetiría para siempre.

### El segmento de vendedor lo asigna el servidor

El 5º segmento del folio son las **iniciales del vendedor**, y el `pull` las
manda en `vendedor.folio_segmento`. **La tablet no las deriva de `nombre`**
aunque podría: dos vendedores con las mismas iniciales producirían el mismo
folio, y la tablet **no puede detectarlo** porque de `vendedores` solo baja **su
propia ficha** — no ve a sus compañeros. Solo el servidor tiene la visibilidad
global.

> [!success] Implementado — enmienda de ADR-0007 (T-62, 2026-09-12)
> Cómo desambiguar iniciales repetidas lo confirmó el cliente: el alta se
> **rechaza** (no se cede a la siguiente combinación) si las iniciales ya
> están tomadas por otro vendedor de la misma sucursal. La colisión se
> evalúa **por sucursal**, no globalmente. Ver `ADR-0007` (enmienda
> 2026-09-12) y `10-Dominio/Entidades/Vendedor.md` en el vault.

Es un campo **aditivo**: no sube la versión del contrato. Un servidor que no lo
mande deja a la tablet sin poder foliar, pero no rompe nada de lo que ya
funcionaba — y la tablet lo dice en voz alta en vez de inventarse las iniciales.
**T-16 lo hizo obligatorio para `venta` sin subir `CONTRATO_ACTUAL`:** una venta
sin folio es `datos-invalidos` **por operación**, y una tablet vieja —que no
captura ventas— no se entera del cambio.

### Limitación conocida: el buzón es de solo escritura

Una operación se guarda una vez y un reenvío no la modifica. Eso es lo que hace
segura la idempotencia, pero significa que **no hay forma de actualizar una
operación ya recibida**. Consecuencias hoy:

- La tablet solo sube **jornadas cerradas**: subirlas al abrirlas congelaría el
  kilometraje inicial y el final no llegaría nunca.
- La sincronización intermedia de las 11:00/14:00 (**T-44**) va a querer subir
  la jornada abierta, y eso necesita que el contrato admita actualizar una
  operación — que es justo lo que **T-43** tiene que resolver: una versión por
  operación, no solo una clave.

---

## 8. Renovar la sesión es el primer paso

**No es un detalle de implementación.** Desde T-06 la tablet solo opera **72 h
sin hablar con el servidor** (ADR-0005), y ese contador se reinicia con cada
contacto exitoso. El motor llama a `gestor.renovar()` (`POST /auth/app/refresh`)
**antes** del pull y del push.

Si sincronizara sin renovar, el vendedor podría descargar su día perfectamente y
aun así quedarse fuera de su app al día siguiente, sin ninguna pista de por qué.
Ese mismo refresh es además **el único camino** por el que una baja hecha en el
portal llega a la tablet: si el servidor lo rechaza, la app borra sus
credenciales locales.

El **pull va antes que el push**: si la conexión se corta a la mitad, es
preferible haber refrescado los catálogos (el vendedor puede seguir trabajando)
que haber subido el día y quedarse con datos viejos. Y lo que no subió no se
pierde: sigue en la cola, y reenviarlo no duplica nada.

### Cuándo se dispara

| Momento | Quién |
|---|---|
| Tras un login **en línea** | Automático. No se espera su resultado: si el pull no sale, el vendedor entra igual y trabaja con lo que ya tiene |
| Botón *"Sincronizar ahora"* de la jornada | El vendedor |
| 11:00 / 14:00 hora de Tijuana | **T-44**, todavía no |

Un login **sin red** (re-autenticación local) no dispara nada: no hay con quién
sincronizar.

---

## 9. Qué NO está en este contrato

| Tema | Ticket |
|---|---|
| Resolución de conflictos (portal y tablet tocan lo mismo) | **T-43** |
| Subir el orden en que el vendedor arrastró su ruta (hoy se queda en la tablet, D4) | Futuro, aditivo |
| Sincronización automática 11:00/14:00 | **T-44** |
| Forma de `datos` de la merma: ya es la operación `movimiento` (§6, T-27 pieza 2); el tipo `merma` sigue reservado sin proyección, igual que `ruta` | Hecho (T-27 pieza 2) |
| Proyección del tipo `merma` reservado (las de `venta`, `cobranza`, `jornada`, `ruta-alta`, `visita`, `gasto` y `movimiento` ya existen, §7) | Ninguna prevista |
| Reporte de Kilometraje del portal (lee `jornada`) y reproceso de las jornadas que llegaron antes de T-38 | Portal (siguiente paso de T-38) |
| Eliminar una cobranza con autorización (el saldo a favor y la cobranza desde el portal ya están: T-21) | **T-34** |
| Permisos granulares en estos endpoints | **T-8** |
| Cambios físicos y merma de almacén (fuera de T-27: serían otro `tipo` de `movimiento`, aditivo); el corte de inventario | Los dos primeros, futuro; el corte, **T-27** pieza 3 |

El envelope está diseñado para que todo eso **quepa encima sin romper la
versión 1**: los `tipo` nuevos y los campos nuevos dentro de `datos` son
cambios aditivos.
