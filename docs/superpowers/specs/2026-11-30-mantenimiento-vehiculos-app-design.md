# Mantenimiento Vehículos en la app del vendedor

Fuente: vault `Módulo de Información 2026-11-26 (fuente)` § Mantenimiento de Vehículos. Decisiones de Mario: 2026-11-30.
Solo la app (Mario). El portal (Procesos › Mantenimiento Vehículos y el reporte "Mantenimiento Unidades") es el PR B de
Roberto y no entra aquí; la tabla de este PR es la que ese portal va a leer y escribir.

> [!important] Cambio al integrar (2026-11-30)
> Roberto ya creó `mantenimiento_vehiculo` en su PR #183 (Procesos › Mantenimiento, migración
> `20261204120000_procesos_vehiculos.sql`). Esta rama **usa su tabla** y no agrega migración: comentario **1..300**
> (su check), sin `origen` ni `registrado_en` (la hora va en `created_at`), `nombre` y `capturo_usuario_id` nulos en lo
> de la app. Donde abajo dice 500, `origen` o `registrado_en` de la tabla, manda esta nota.

## Por qué

El cliente quiere un historial **meramente informativo** de cada unidad: un comentario general con fecha, vehículo y
usuario. Por ejemplo, "Le están sonando las balatas" o "$50 parche de la llanta delantera". El gasto, si lo hubo, se
registra aparte en Gastos (doble captura aceptada por el cliente hasta que exista el módulo de administración).

## Decisiones

- **Sin gastos, sin estados.** No hay monto, ni abierto/cerrado, ni tipos o testigos (Mario, 2026-11-30: apegarse al
  documento). La versión amplia quedó en el vault, `Propuestas a futuro` › "Bitácora completa del vehículo".
- **Menú lateral:** entrada nueva **"Mantenimiento Vehículos"** (`ClaveMenu` `'mantenimiento'`, icono SVG nuevo
  `llave`, sin emojis ni glifos), justo debajo de Gastos. Sin jornada de hoy se apaga con la nota "Empieza tu ruta",
  como las demás.
- **Unidad y fecha automáticas:** el vehículo es el de la jornada de hoy y la fecha es su `fecha_operacion`. El usuario
  es el vendedor de la sesión. El vendedor no elige nada de eso.
- **Con el día cerrado se puede seguir comentando** (mi decisión: no es dinero y no toca el corte). Si en algún momento
  la regla de la app pide lo contrario, basta con apagar la captura como en Gastos.
- **No se edita ni se borra** un comentario en la app.

## Pantalla `(jornada)/mantenimiento`

- Marco de menú con título "Mantenimiento Vehículos".
- Tarjeta de la unidad: nombre del vehículo de la jornada (la tablet no tiene las placas: `VehiculoPull` no las manda y no vale la pena ampliarlo para esto).
- Campo **Comentario** (multilínea), obligatorio y de **1 a 500 caracteres** tras recortar espacios. Botón **Grabar**
  apagado mientras esté vacío. Al grabar: se limpia el campo y aparece arriba de la lista.
- Lista **"Comentarios de la unidad"**: los **10 más recientes** de ese vehículo, de cualquier vendedor. Junta los que
  bajaron del servidor con los locales que aún no suben, sin repetir. Cada renglón: fecha, quién lo escribió y el
  comentario. Un comentario local sin subir lleva la marca de "sin subir" que ya usa la app.
- Vacío: "Todavía no hay comentarios de esta unidad."

## Datos

**Supabase**: migración nueva `mantenimiento_vehiculo`:

| Columna | Tipo | Nota |
|---|---|---|
| `id` | uuid pk | = clave de la operación en la app (idempotencia), `gen_random_uuid()` en el portal |
| `sucursal_id` | uuid not null → sucursal | |
| `vehiculo_id` | uuid not null → vehiculo | un vehículo desactivado se acepta (igual que la jornada) |
| `fecha` | date not null | el día al que cuenta (`fecha_operacion` del sobre en la app) |
| `comentario` | text not null | check `char_length(btrim(comentario)) between 1 and 500` |
| `vendedor_id` | uuid null → vendedor | lo llena la app |
| `capturo_usuario_id` | uuid null → usuario | lo llenará el portal |
| `origen` | text not null | `'app'` o `'portal'` |
| `registrado_en` | timestamptz not null | hora en que se capturó |
| `created_at`, `updated_at`, `deleted_at` | timestamptz | como las demás tablas |

- Check: `origen = 'app'` ⇒ `vendedor_id is not null`; `origen = 'portal'` ⇒ `capturo_usuario_id is not null`.
- Índice `(vehiculo_id, fecha desc)` para la lista de la app y el reporte del portal.
- **No** referencia a `jornada`: el servidor solo recibe jornadas cerradas y el comentario puede subir antes.
- RLS y permisos como las demás tablas de operación (el backend escribe con su rol).

**Sincronización (subida)**: tipo de operación nuevo `mantenimiento-vehiculo` (con guion, como `ruta-alta`; cambio aditivo, no sube la versión del
contrato). `datos = { vehiculo_id, comentario }`; sucursal, vendedor y fecha salen del sobre. Despacho nuevo en el
backend (`despacho-mantenimiento-vehiculo.ts`) que valida y proyecta a la tabla. Rechazos: `vehiculo-inexistente`
(reutilizado: el vehículo no es de la sucursal del vendedor o está dado de baja; uno desactivado sí entra, como la jornada),
`datos-invalidos` (comentario vacío o de más de 500) y `mantenimiento-id-ocupado` (nuevo, motivo neutro, como `gasto-id-ocupado`).
Reenviar devuelve `duplicada` por la clave. `registrado_en` = `ocurrido_en` del sobre.

**Sincronización (bajada)**: colección nueva y **opcional en la copia de la tablet** `mantenimientos_vehiculo` en el
pull: los 10 más recientes (sin borrar) de cada vehículo activo de la sucursal del vendedor, con
`{ id, vehiculo_id, fecha, comentario, autor, registrado_en }` (`autor` = nombre del vendedor o del usuario). Sale **completa en cada pull**
(no es incremental: ignora `desde`) y la tablet reemplaza su copia.

**Tablet (SQLite)**: migración local nueva `025-mantenimiento-vehiculo` (o el siguiente número libre al integrar) con
dos tablas: `mantenimiento_vehiculo` (lo capturado en esta tablet, con `sync_estado`) y `mantenimiento_vehiculo_bajado`
(la copia del pull, se borra y se vuelve a llenar). La lista junta las dos sin repetir id. No hace falta reiniciar el cursor; una fuente de subida nueva
(`fuente-mantenimientos.ts`) registrada junto a las demás.

## Fuera de alcance

Portal (captura en Procesos y reporte "Mantenimiento Unidades"), gastos ligados a la unidad, estados abierto/cerrado,
tipos de problema, fotos, avisos por kilometraje.

## Riesgos y coordinación

- **Roberto (PR B)** construye el portal sobre esta tabla. Avisarle en el vault (bitácora) del nombre y las columnas
  antes de que empiece, para que no cree otra.
- Numeración de migraciones (local 025 y la de Supabase): verificar contra `main` y las ramas abiertas al integrar.
