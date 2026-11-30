# Procesos: Kilometraje y Mantenimiento de Vehículos — plan

**Meta:** capturar kilometraje y mantenimiento en Procesos y verlos en Reportes junto con lo de la app.
**Arquitectura:** dos tablas propias; captura en `modules/rutas/procesos-vehiculos.*`; reportes en `modules/estadisticas/`
(`reportes-vehiculos.repository.ts`, `reglas-reportes-vehiculos.ts`); portal en `components/procesos/` y `components/reportes/`.
**Spec:** `docs/superpowers/specs/2026-11-30-procesos-vehiculos-design.md`. Ejecución: en esta sesión, con revisión independiente al final.

## Restricciones
Español sencillo; mismas piezas visuales que las pestañas y reportes existentes; nada de `apps/tablet`; perfiles vacíos; sin scroll
horizontal a 1366 px; km en décimas enteras en reportes; "hoy" de Tijuana desde Postgres.

## Puntos delicados (cada uno con prueba)
1. Corregir el primer registro del día cuando ya hay otro posterior el mismo día: no se bloquea a sí mismo ni por el de después.
2. Nombre escrito "  ricardo " = vendedor Ricardo; dos nombres que solo cambian en mayúsculas son uno en los filtros.
3. Vehículo desactivado o dado de baja con registros: sale en el reporte y se puede corregir; no se elige para uno nuevo.
4. Resumido de un solo día y vehículo sin registro en la fecha inicial.
5. Filtro de usuario `n:` o `u:` que queda elegido al cambiar a un reporte que no lo usa.

### Tarea 1: Base
- [ ] Migración `20261204120000_procesos_vehiculos.sql`: `kilometraje_oficina`, `mantenimiento_vehiculo`, checks
  `ck_*_quien` (`num_nonnulls(vendedor_id, nombre) = 1`), `_nombre` (recortado 1..80), `_km`, `_comentario`, `ck_mantenimiento_vehiculo_capturo`
  (`capturo_usuario_id is not null or vendedor_id is not null`), índices, triggers y 2 permisos. `99_procesos_vehiculos_test.sql`. `db:types`.
### Tarea 2: Captura (backend)
- [ ] `reglas-procesos-vehiculos.ts` (+spec): `validarKilometraje`, `validarMantenimiento`, `textoUltimoKm`.
- [ ] Repositorio, servicio, DTO y controladores `/procesos/kilometraje` (+ `/ultimo`) y `/procesos/mantenimiento`
  (GET/POST/PATCH/DELETE). e2e `procesos-vehiculos.e2e-spec.ts`.
### Tarea 3: Reportes (backend)
- [ ] `resumenKilometraje(filas, desde, hasta)` puro (+spec); repositorio; `Persona` con `{tipo:'nombre'}`; `vehiculo` en el DTO; `opciones` con
  `vehiculos` y `nombres`. e2e `reportes-vehiculos-informacion.e2e-spec.ts`.
### Tarea 4: Portal, captura
- [ ] `lib/procesos-vehiculos.ts`, `components/procesos/{pestana-vehiculos,quien-vehiculo}.tsx`; pestañas en `pantalla-procesos.tsx`;
  `explicacion-permisos.ts`. Pruebas.
### Tarea 5: Portal, reportes
- [ ] Grupo Vehículos, 2 reportes, filtros, tablas, Excel; página vieja redirige y se borra su pantalla. Pruebas.
### Tarea 6: Cierre
- [ ] lint, typecheck, todas las pruebas, pgTAP, navegador a 1366 px, CLAUDE.md, revisión independiente, PR con nota a Mario, vault.
