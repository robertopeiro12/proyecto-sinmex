# Plan: Procesos — causa de la merma, "Administración" y 7 días de crédito

> **Ejecución:** nativa (superpowers:executing-plans), con una revisión final de toda la rama.

**Meta:** la merma de Procesos lleva causa obligatoria; "Oficina" pasa a "Administración"; cliente nuevo con 7 días de crédito.
**Spec:** `docs/superpowers/specs/2026-11-30-procesos-causa-administracion-design.md`
**Tecnología:** NestJS + Kysely, Next.js, Postgres.

## Restricciones

- Textos exactos: "Elige la causa de la merma." · "La causa de la merma no existe o no aplica." · "Administración" · "Sin causa".
- No se toca `apps/tablet`, Finanzas ni Gastos. Tipos duplicados backend ↔ portal en el mismo commit.
- Sucursales de prueba con código después de `TJ`.

## En qué fijarse al revisar

1. Editar una merma vieja sin causa → 400 hasta elegirla.
2. Cambiar cliente ↔ almacén al editar con una causa que no aplica en el nuevo → 400; en pantalla se quita.
3. Causa dada de baja: se conserva al editar, se rechaza en una nueva.
4. Prospecto con plazo 0 al convertir → sigue en 0.
5. Catálogo de causas que no carga → aviso, y Guardar sigue apagado.

### Tarea 1: Causa en el backend

**Archivos:** `supabase/migrations/20261203120000_proceso_motivo_merma.sql`; `inventario/{reglas-procesos,procesos.service,procesos.repository}.ts`,
`inventario/dto/proceso.dto.ts`; `estadisticas/reportes-operacion.repository.ts`; `schema.d.ts` (generado); pruebas
`reglas-procesos.spec.ts`, `test/procesos.e2e-spec.ts`, `test/reportes-producto-informacion.e2e-spec.ts` y las e2e que crean mermas.

**Produce:** cuerpo `motivoMermaId?: string | null`; `EntradaProcesoLimpia.motivoMermaId: string | null`;
`Proceso.motivo: { id: string; nombre: string } | null`.

- [ ] Pruebas que fallan: reglas (merma sin causa → mensaje; otro tipo con causa → null) y e2e (los casos 1–3, sale en la lista,
      check de la base, reporte con causa y filtro).
- [ ] Migración, reglas, DTO, repositorio, servicio (`exigirMotivo` en la transacción) y reporte; `migration up --local`, `db:types`.
- [ ] Lint, pruebas y e2e en verde; commit.

### Tarea 2: 7 días de crédito

**Archivos:** `cartera-clientes/clientes.repository.ts` (`convertirACliente`: `coalesce(plazo_credito_dias, 7)`),
`components/clientes/formulario-cliente.tsx` (alta con "7"); pruebas de ambos.

- [ ] e2e: sin plazo → 7; con 15 → 15; con 0 → 0. Portal: el alta manda 7; vacío no manda; editar sin plazo sigue vacío.
- [ ] Implementar; commit.

### Tarea 3: Causa en el portal

**Archivos:** `lib/procesos.ts`, `procesos/{pantalla-procesos,captura-proceso,lista-procesos}.tsx` y su prueba.

- [ ] Pruebas: Guardar apagado sin causa; manda `motivoMermaId`; filtra por cliente/almacén y quita la que no aplica; columna Causa;
      editar conserva una causa dada de baja; las otras pestañas no la llevan.
- [ ] `pantalla-procesos` carga `listarMotivosMerma()` y pasa `motivos`; captura y lista; commit.

### Tarea 4: "Administración"

**Archivos:** los textos visibles "Oficina" listados en la spec (D2) y sus pruebas; `SelectorRepartidor` (Administración primero;
sin "Elige…" cuando `conOficina`); `pantalla-registrar-venta` abre y vuelve a `REPARTIDOR_OFICINA`; mensajes del backend
(`registrar-venta.dto.ts`, `cobranzas.dto.ts`).

- [ ] Pruebas, cambio y búsqueda final de "Oficina" visible; commit.

### Tarea 5: Cierre

- [ ] Suites completas, revisión en navegador a 1366 px, revisión final, CLAUDE.md y vault, PR con nota para Mario.
