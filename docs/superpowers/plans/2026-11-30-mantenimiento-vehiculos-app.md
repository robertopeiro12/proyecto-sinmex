# Mantenimiento Vehículos (app) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** El vendedor anota, sin red, un comentario general sobre el vehículo de su jornada; sube por la sincronización a
la tabla `mantenimiento_vehiculo` y la tablet ve los 10 más recientes de la unidad.

**Architecture:** Mismo camino que el gasto de ruta (T-30): tabla de Supabase + operación de push con su despacho y
servicio de proyección en el backend; tabla local con `sync_estado` y una fuente de push en la tablet. Una colección
nueva del pull, completa en cada pull, trae los recientes de los vehículos de la sucursal a una tabla local aparte.

**Tech Stack:** Postgres (Supabase migrations), NestJS + Kysely, Jest (backend unit + e2e con Postgres local), Expo /
React Native + SQLite, Jest (`testEnvironment: node`, solo `*.spec.ts`).

**Spec:** `docs/superpowers/specs/2026-11-30-mantenimiento-vehiculos-app-design.md`

## Global Constraints

- Comentario: obligatorio, `btrim` de **1 a 500** caracteres (base, backend y tablet con el mismo número).
- Tipo de operación: **`mantenimiento-vehiculo`**. Colección del pull: **`mantenimientos_vehiculo`** (top-level, opcional en la tablet).
- `CONTRATO_ACTUAL` sigue en 1 (todo es aditivo). Tipos duplicados backend ↔ tablet ↔ `docs/contrato-sincronizacion.md` en el mismo commit.
- `vendedor_id` y `sucursal_id` salen del token, nunca del cuerpo; `fecha` = `fecha_operacion` del sobre (nunca de UTC); `registrado_en` = `ocurrido_en`.
- Menú: entrada **"Mantenimiento Vehículos"**, clave `'mantenimiento'`, destino `'/(jornada)/mantenimiento'`, justo después de Gastos. Icono SVG nuevo `llave` (nada de emojis ni glifos: `sin-glifos.spec.ts`).
- Se puede comentar con el día cerrado; sin jornada de hoy, no.
- Textos visibles en español, como el resto de la app.
- Migración de Supabase: `20261204150000_mantenimiento_vehiculo.sql` (verificar que nadie haya tomado ese timestamp en `main` ni en ramas abiertas antes del PR). Local de la tablet: **025**.
- No tocar el clon `proyecto-sinmex` (demo). Trabajar en este worktree.

## Review Focus

1. **Comentario de solo espacios o de 501 caracteres** → la tablet no deja grabar y el servidor rechaza `datos-invalidos`; uno de exactamente 500 entra. (Task 2 y Task 5.)
2. **Vehículo de otra sucursal o dado de baja** (la jornada vieja apunta a un vehículo que la oficina borró) → `vehiculo-inexistente`; uno **desactivado** sí entra. (Task 2, e2e.)
3. **Reenvío del mismo comentario** (se cortó la red tras subir) → `duplicada`, una sola fila. Otra clave con un id ya usado → `mantenimiento-id-ocupado`. (Task 2, e2e.)
4. **Comentario propio que ya subió y vuelve en el pull** → la lista lo muestra una sola vez. (Task 4.)
5. **Pull de un servidor viejo sin la colección** → la copia local no se borra (`undefined` = no tocar), y la pantalla sigue mostrando lo propio. (Task 4.)

---

### Task 1: Tabla `mantenimiento_vehiculo` en Supabase

**Files:**
- Create: `supabase/migrations/20261204150000_mantenimiento_vehiculo.sql`
- Modify: `apps/backend/src/database/schema.d.ts` (generado)

**Interfaces:**
- Produces: tabla `mantenimiento_vehiculo` con las columnas del spec; tipo Kysely `MantenimientoVehiculo` en `schema.d.ts`.

- [ ] **Step 1: Escribir la migración.** Columnas, checks e índice exactamente como el spec (§ Datos):
  `ck_mantenimiento_vehiculo_comentario` (`char_length(btrim(comentario)) between 1 and 500`),
  `ck_mantenimiento_vehiculo_origen` (`origen in ('app','portal')`),
  `ck_mantenimiento_vehiculo_actor` (`(origen = 'app' and vendedor_id is not null) or (origen = 'portal' and capturo_usuario_id is not null)`),
  índice `idx_mantenimiento_vehiculo_vehiculo_fecha on (vehiculo_id, fecha desc) where deleted_at is null`,
  trigger de `updated_at` con la función que usan las tablas de operación (copiar el de `20261020120000_gastos_ruta.sql` o `20261126120000_procesos.sql`), RLS habilitada como esas tablas. Comentario de cabecera con el pre-flight: "tabla nueva, nada que contar".
- [ ] **Step 2: Aplicar en local.** Run: `npm run supabase -- migration up --local` → Expected: aplica `20261204150000`.
- [ ] **Step 3: Regenerar tipos.** Run: `set -a; . ../proyecto-sinmex/.env.test; set +a; npm run db:types --workspace=apps/backend` → Expected: `git diff` de `schema.d.ts` solo agrega `MantenimientoVehiculo` y su entrada en `DB`.
- [ ] **Step 4: Commit** `feat(db): tabla mantenimiento_vehiculo`.

### Task 2: Push `mantenimiento-vehiculo` en el backend

**Files:**
- Create: `apps/backend/src/modules/rutas/datos-mantenimiento-vehiculo.ts` (+ `.spec.ts`)
- Create: `apps/backend/src/modules/rutas/mantenimiento-rechazado.ts`
- Create: `apps/backend/src/modules/rutas/mantenimientos-vehiculo.repository.ts`
- Create: `apps/backend/src/modules/rutas/mantenimientos-vehiculo.service.ts` (+ `.spec.ts`)
- Create: `apps/backend/src/modules/sincronizacion/despacho-mantenimiento-vehiculo.ts` (+ `.spec.ts`)
- Modify: `apps/backend/src/modules/rutas/rutas.module.ts` (providers + exports)
- Modify: `apps/backend/src/modules/sincronizacion/contrato.ts` (`TIPOS_OPERACION`, `CODIGOS_RECHAZO`, `DatosMantenimientoVehiculo`)
- Modify: `apps/backend/src/modules/sincronizacion/despacho.ts` (`Proyeccion`, `prepararProyeccion`)
- Modify: `apps/backend/src/modules/sincronizacion/sincronizacion.service.ts` (`proyectar`, catch de `aplicar`)
- Test: `apps/backend/test/mantenimiento-vehiculo.e2e-spec.ts`

**Interfaces:**
- Produces (contrato): `'mantenimiento-vehiculo'` en `TIPOS_OPERACION`; `'mantenimiento-id-ocupado'` en `CODIGOS_RECHAZO`; `interface DatosMantenimientoVehiculo { vehiculo_id: string; comentario: string }`.
- Produces: `MAX_COMENTARIO_MANTENIMIENTO = 500`; `normalizarDatosMantenimiento(datos: unknown): { ok: true; valor: MantenimientoNormalizado } | { ok: false; motivo: string }` con `MantenimientoNormalizado = { vehiculoId: string; comentario: string }` (comentario ya recortado).
- Produces: `type RazonRechazoMantenimiento = 'vehiculo-inexistente' | 'mantenimiento-id-ocupado'`; `class MantenimientoRechazado extends Error { razon }` (forma de `GastoRechazado`).
- Produces: `prepararMantenimientoVehiculo(op: OperacionNormalizada): { ok: true; mantenimiento: MantenimientoNormalizado } | ({ ok: false } & Rechazo)`; `CODIGO_POR_RAZON_MANTENIMIENTO: Record<RazonRechazoMantenimiento, CodigoRechazo>`.
- Produces: `MantenimientosVehiculoService.registrar(m: MantenimientoNormalizado, ctx: { id: string; sucursalId: string; vendedorId: string; fechaOperacion: string; registradoEn: string }, trx: Transaction<DB>): Promise<{ tabla: 'mantenimiento_vehiculo'; id: string }>`.
- Produces (repo): `vehiculoDeLaSucursal(vehiculoId, sucursalId, trx): Promise<boolean>` (mismo filtro que `jornadas.repository.ts:33`: `sucursal_id` y `deleted_at is null`, sin mirar `activo`); `insertar(fila, trx): Promise<string | null>` con `onConflict(id).doNothing()` como `gastos.repository.ts:103`.

- [ ] **Step 1: Pruebas que fallan.**
  - `datos-mantenimiento-vehiculo.spec.ts`: `'   balatas  '` → ok con `'balatas'`; `'   '` → no ok; `'x'.repeat(500)` ok; `'x'.repeat(501)` no ok; `vehiculo_id` no uuid → no ok; `comentario` no string → no ok.
  - `despacho-mantenimiento-vehiculo.spec.ts` (estilo `despacho-gasto.spec.ts`): folio ≠ null, `clienteId` ≠ null o clave no uuid → `datos-invalidos`; datos válidos → ok; cada valor de `CODIGO_POR_RAZON_MANTENIMIENTO` está en `CODIGOS_RECHAZO`.
  - `mantenimientos-vehiculo.service.spec.ts` (repo falso): vehículo ajeno → lanza `MantenimientoRechazado` `vehiculo-inexistente`; `insertar` devuelve `null` → `mantenimiento-id-ocupado`; ok → inserta `origen: 'app'`, `fecha = fechaOperacion`, `registrado_en = registradoEn`, `vendedor_id`, `sucursal_id`.
- [ ] **Step 2:** Run `npm test --workspace=apps/backend -- mantenimiento` → FAIL (módulos no existen).
- [ ] **Step 3: Implementar** los archivos nuevos con las firmas de arriba, registrar el servicio y el repo en `RutasModule` (providers y exports), agregar el `case 'mantenimiento-vehiculo'` en `prepararProyeccion`, la rama en `proyectar` (`ctx.registradoEn = op.ocurridoEn`) y la de `MantenimientoRechazado` en el catch de `aplicar` (igual que `GastoRechazado`).
- [ ] **Step 4:** Run `npm test --workspace=apps/backend -- mantenimiento` → PASS; `npm run lint --workspace=apps/backend` → sin errores.
- [ ] **Step 5: e2e** `test/mantenimiento-vehiculo.e2e-spec.ts` (setup como `gasto.e2e-spec.ts`; vehículo con `db.insertInto('vehiculo')` como `rutas-diarias.e2e-spec.ts:133`; fechas 2018 y `SUFIJO` único; sucursal TJ). Casos:
  - válido → `aplicada` y una fila con `origen 'app'`, comentario recortado, `fecha` = `fecha_operacion`.
  - misma operación otra vez → `duplicada`, sigue una fila.
  - otra clave con el `id` de una fila existente insertada a mano → `rechazada` `mantenimiento-id-ocupado`.
  - vehículo de otra sucursal → `vehiculo-inexistente`; vehículo con `deleted_at` → `vehiculo-inexistente`; vehículo `activo = false` → `aplicada`.
  - comentario de 501 o de espacios → `datos-invalidos`, sin fila.
  Run: `set -a; . ../proyecto-sinmex/.env.test; set +a; npm run test:e2e --workspace=apps/backend -- mantenimiento-vehiculo` → PASS.
- [ ] **Step 6: Commit** `feat(backend): push de mantenimiento-vehiculo`.

### Task 3: Colección `mantenimientos_vehiculo` en el pull + contrato documentado

**Files:**
- Modify: `apps/backend/src/modules/sincronizacion/contrato.ts` (`MantenimientoVehiculoPull`, `RespuestaPull`)
- Modify: `apps/backend/src/modules/sincronizacion/sincronizacion.repository.ts`
- Modify: `apps/backend/src/modules/sincronizacion/sincronizacion.service.ts` (`pull`)
- Modify: `docs/contrato-sincronizacion.md` (§5 ejemplo y sección nueva tras `cargas`; §6 sección "datos de un mantenimiento de vehículo" tras el gasto; códigos de rechazo)
- Test: `apps/backend/test/mantenimiento-vehiculo.e2e-spec.ts` (mismo archivo de Task 2)

**Interfaces:**
- Produces: `interface MantenimientoVehiculoPull { id: string; vehiculo_id: string; fecha: string; comentario: string; autor: string; registrado_en: string }` (sin `activo`: la colección es completa).
- Produces: `RespuestaPull.mantenimientos_vehiculo: MantenimientoVehiculoPull[]` (obligatoria en el servidor; doc comment: aditiva, completa en cada pull, ignora `desde`).
- Produces (repo): `mantenimientosRecientes(sucursalId: string): Promise<MantenimientoVehiculoPull[]>`.

- [ ] **Step 1: e2e que falla:** con 12 comentarios vivos de un vehículo de TJ, 1 borrado y 1 de un vehículo de MX, `GET /sync/pull` (con y sin `desde`) trae exactamente los 10 más recientes del vehículo de TJ (orden `fecha desc, registrado_en desc`), sin el borrado ni el de MX, con `autor` = nombre del vendedor; uno capturado con `origen 'portal'` lleva el nombre del usuario.
- [ ] **Step 2:** Run el e2e → FAIL (`mantenimientos_vehiculo` undefined).
- [ ] **Step 3: Implementar** `mantenimientosRecientes`: `row_number() over (partition by vehiculo_id order by fecha desc, registrado_en desc) <= 10` sobre filas vivas cuyo vehículo es de `sucursalId` y vive (`deleted_at is null`, `activo`); `autor = coalesce(vendedor.nombre, usuario.nombre)`; `fecha` como `AAAA-MM-DD` y `registrado_en` ISO. Sumarla al `Promise.all` de `pull` y a la respuesta. Documentar en `docs/contrato-sincronizacion.md`.
- [ ] **Step 4:** Run el e2e completo del archivo y `npm test --workspace=apps/backend` → PASS.
- [ ] **Step 5: Commit** `feat(backend): pull de mantenimientos recientes por vehículo`.

### Task 4: Datos locales y sincronización en la tablet

**Files:**
- Create: `apps/tablet/src/datos/migraciones/025-mantenimiento-vehiculo.ts` (+ `.spec.ts`); Modify: `migraciones/index.ts`
- Create: `apps/tablet/src/datos/repositorios/mantenimientos.ts` (+ `.spec.ts`)
- Modify: `apps/tablet/src/datos/repositorios/catalogos.ts` (`SnapshotCatalogos.mantenimientos?`, `guardarSnapshot`)
- Modify: `apps/tablet/src/datos/inicializar.ts` (`CapaDatos.mantenimientos`), `src/datos/index.ts` (re-export), `src/datos/tipos.ts`
- Modify: `apps/tablet/src/sincronizacion/contrato.ts` (copia: tipo, `DatosMantenimientoVehiculo`, `MantenimientoVehiculoPull`, `RespuestaPull.mantenimientos_vehiculo?`, código `mantenimiento-id-ocupado`)
- Modify: `apps/tablet/src/sincronizacion/motor.ts` (`aSnapshot`)
- Create: `apps/tablet/src/sincronizacion/fuente-mantenimientos.ts` (+ `.spec.ts`)
- Modify: `apps/tablet/src/sincronizacion/fuentes.ts` (+ `fuentes.spec.ts`), `src/sincronizacion/pendientes.ts`

**Interfaces:**
- Consumes: contrato de Tasks 2–3.
- Produces (migración 025, `export const mantenimientoVehiculo: Migracion = { version: 25, nombre: 'mantenimiento-vehiculo', sql }`): `mantenimiento_vehiculo(id pk, vendedor_id, vehiculo_id, fecha, comentario, registrado_en, sync_estado` con el check de `015-gastos.ts`, `sync_error, sincronizado_en)` + índice `where sync_estado <> 'sincronizado'`; `mantenimiento_vehiculo_bajado(id pk, vehiculo_id, fecha, comentario, autor, registrado_en)`. Sin tocar el cursor.
- Produces (tipos): `interface ComentarioVehiculo { id: string; vehiculoId: string; fecha: string; comentario: string; autor: string; registradoEn: string; syncEstado: SyncEstado | null }` (`null` = bajado del servidor).
- Produces (repo): `crearRepositorioMantenimientos(deps: DepsRepositorio, { catalogos, jornadas }: { catalogos: RepositorioCatalogos; jornadas: RepositorioJornadas })` con:
  - `registrar({ vendedorId, comentario }): ComentarioVehiculo` — exige `jornadas.deHoy(vendedorId)` (sin jornada lanza `ErrorMantenimiento` "Empieza tu ruta para anotar un comentario."), **no** exige jornada abierta; toma `vehiculo_id` de la jornada; recorta y valida 1..500 (`ErrorMantenimiento`); `fecha = reloj.hoy()`, `registrado_en = reloj` ISO, `sync_estado 'pendiente'`; publica cambio de catálogo.
  - `recientesDeVehiculo(vehiculoId: string, limite = 10): ComentarioVehiculo[]` — une bajados y propios (los propios con su `autor` = nombre del vendedor local), **sin repetir id** (gana el propio si aún no está `sincronizado`, si no el bajado), orden `fecha desc, registradoEn desc`.
  - `pendientesDeSincronizar()`, `marcarSincronizada(id)`, `marcarError(id, motivo)` como `gastos.ts`.
  - `reemplazarBajados(filas: MantenimientoVehiculoPull[]): void` (lo llama `guardarSnapshot` dentro de su transacción: borra y vuelve a llenar).
- Produces: `fuenteMantenimientos(repo): FuenteOperaciones` con `tipo: 'mantenimiento-vehiculo'`, `datos: { vehiculo_id, comentario }`, `ocurrido_en = registrado_en`. Orden del push: `… → gastos → mantenimientos → movimientos → …`.

- [ ] **Step 1: Pruebas que fallan** (con `depsDePrueba()` y `snapshotDePrueba()`):
  - `025-mantenimiento-vehiculo.spec.ts`: crea ambas tablas; el check de `sync_estado` rechaza un valor inventado.
  - `mantenimientos.spec.ts`: sin jornada de hoy → `ErrorMantenimiento`; con jornada **cerrada** → graba; `'  balatas '` se guarda `'balatas'`; 501 → error; toma el vehículo de la jornada; `recientesDeVehiculo` con 8 bajados + 4 propios devuelve 10 en orden; un propio `sincronizado` que también vino bajado sale una vez; otro vehículo no se mezcla.
  - `catalogos.spec.ts`: snapshot con `mantenimientos: []` vacía la tabla bajada; snapshot sin `mantenimientos` (servidor viejo) no la toca.
  - `fuente-mantenimientos.spec.ts`: arma la operación con la clave = id, `fecha_operacion` = fecha y los `datos` exactos.
  - `fuentes.spec.ts`: el orden nuevo.
- [ ] **Step 2:** Run `npm test --workspace=apps/tablet` → FAIL en los nuevos.
- [ ] **Step 3: Implementar** migración, repo, snapshot (`aSnapshot`: `mantenimientos: respuesta.mantenimientos_vehiculo`), contrato copia, fuente, `fuentesDelPush`, `FuentesConPendientes`/`contarPendientesDeSubir`, wiring en `inicializarCapaDatos`.
- [ ] **Step 4:** Run `npm test --workspace=apps/tablet` y `npm run typecheck --workspace=apps/tablet` → PASS.
- [ ] **Step 5: Commit** `feat(tablet): datos y sincronización de mantenimiento de vehículos`.

### Task 5: Pantalla y menú "Mantenimiento Vehículos"

**Files:**
- Create: `apps/tablet/src/estado/mantenimiento.ts` (+ `.spec.ts`)
- Create: `apps/tablet/app/(jornada)/mantenimiento/index.tsx`
- Modify: `apps/tablet/src/estado/ruta-del-dia.ts` (+ `ruta-del-dia.spec.ts`): `ClaveMenu`, `entradasMenu`
- Modify: `apps/tablet/src/ui/iconos.ts` (+ `iconos.spec.ts` si enumera nombres): icono `llave`

**Interfaces:**
- Consumes: `datos.mantenimientos` (Task 4), `useJawa()`, `useSesion().ultimaSincronizacion`, `Pastilla`, `MarcoMenu`, `Pantalla`, `Campo`.
- Produces: `MAX_COMENTARIO = 500`; `validarComentario(texto: string): { ok: true; comentario: string } | { ok: false; motivo: string | null }` (`motivo` null si está vacío, "Máximo 500 caracteres." si se pasa); `puedeGrabarComentario({ valido, hayJornada, guardando }): boolean`; `pastillaComentario(c: ComentarioVehiculo): { texto: string; estado: EstadoPastilla } | null` (null si vino del servidor; pendiente/enviando "por subir", sincronizado "subido", error "rechazado").

- [ ] **Step 1: Pruebas que fallan.**
  - `mantenimiento.spec.ts`: vacío/espacios → no válido sin motivo; 500 válido; 501 con "Máximo 500 caracteres."; `puedeGrabarComentario` falso sin jornada o guardando; las tres pastillas y `null` para bajado.
  - `ruta-del-dia.spec.ts`: la lista de títulos y destinos del menú incluye `'Mantenimiento Vehículos'` → `'/(jornada)/mantenimiento'` justo después de Gastos; con `diaCerrado` **no** se deshabilita; con `sinJornada` se deshabilita con `NOTA_SIN_JORNADA`.
- [ ] **Step 2:** Run `npm test --workspace=apps/tablet -- mantenimiento ruta-del-dia` → FAIL.
- [ ] **Step 3: Implementar.**
  - Icono `llave` (24×24, trazo de llave inglesa, estilo de `TRAZOS`).
  - Entrada del menú: `entrada('mantenimiento', 'Mantenimiento Vehículos', 'llave', '/(jornada)/mantenimiento', {})`.
  - Pantalla `MarcoMenu clave="mantenimiento" titulo="Mantenimiento Vehículos"`: tarjeta con el nombre del vehículo de la jornada (`catalogos.listarVehiculos(sucursalId).find(...)`, como `marco-menu.tsx:73`); `Campo` multilínea "Comentario" con contador "N/500"; botón "Grabar" (guardia de doble toque); al grabar limpia el campo; sección "Comentarios de la unidad" con `recientesDeVehiculo`, cada renglón fecha · autor, el comentario y la pastilla; vacío "Todavía no hay comentarios de esta unidad."; la lista se recalcula con `versionCatalogos` y `ultimaSincronizacion`.
- [ ] **Step 4:** Run `npm test --workspace=apps/tablet` (incluye `sin-glifos.spec.ts`), `npm run typecheck --workspace=apps/tablet` y `npm run export --workspace=apps/tablet` → PASS.
- [ ] **Step 5: Prueba en emulador** (Pixel_4a, Metro 8082, backend local apuntando a Postgres local): empezar ruta, grabar un comentario sin red (sale "por subir"), sincronizar (sale "subido" y la fila existe en `mantenimiento_vehiculo`), cerrar el día y grabar otro. Captura de pantalla para el PR.
- [ ] **Step 6: Commit** `feat(tablet): pantalla Mantenimiento Vehículos`.

### Task 6: Documentación y PR

**Files:**
- Modify: `CLAUDE.md` (bloque nuevo "Mantenimiento Vehículos (app)" tras el de Gastos: tabla, operación, pull, migración local 025, nube = protocolo de push con pre-flight "nada que contar", **backend antes que la APK**, la tabla es la que usará el PR B del portal).

- [ ] **Step 1:** Escribir el bloque de `CLAUDE.md`.
- [ ] **Step 2:** Verificación final: `npm run lint --workspace=apps/backend`, `npm test --workspace=apps/backend`, e2e del archivo nuevo, `npm test` + `typecheck` de la tablet → todo PASS.
- [ ] **Step 3:** Confirmar que el timestamp `20261204150000` sigue libre (`git fetch; git ls-tree origin/main supabase/migrations` y ramas abiertas).
- [ ] **Step 4: Commit, push de la rama y PR** contra `main` con resumen, capturas y la nota de despliegue (migración → backend → APK). Sin merge.
- [ ] **Step 5: Vault:** actualizar `Vehículo.md` (implementado, enlace al PR) y `Estado del proyecto.md`; push a `main` del vault.
