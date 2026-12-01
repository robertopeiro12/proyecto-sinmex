# Permisos agrupados y pantalla de perfiles nueva

Aprobado por Roberto el 2026-11-30 (pantalla "un perfil a la vez", 18 grupos, Excel para el cliente).

## Por qué

La pantalla es una tabla de 54 permisos por 6 perfiles (casi 3 pantallas de alto) y el formulario de usuario repite los 54. El cliente
tiene que configurarla al entregar. 4 permisos no hacen nada y 4 son de Finanzas, que está escondida.

## Diseño

- **P1. Agrupar sin borrar.** La base conserva sus claves y el servidor sigue exigiendo cada una. `apps/portal/src/lib/permisos-agrupados.ts` define
  los **18 permisos agrupados** (nombre, explicación y claves) en 5 secciones: Operación, Producción, Catálogo, Información, Administración. Reagrupar es
  mover un renglón.
- **P2. Escondidos** (8): Finanzas (`flujo_efectivo.ver`, `gasto.ver`, `tesoreria.ver`, `tesoreria.gestionar`) y los que no hacen nada
  (`almacen_general.gestionar`, `almacen_sucursal.gestionar`, `merma.gestionar`, `prospecto.gestionar`). No se tocan al prender o apagar.
- **P3.** Registrar y corregir ventas/cobros son permisos distintos (lo pidió el cliente).
- **P4. Pantalla**: perfiles a la izquierda; a la derecha sus permisos por sección con una línea que los explica, "N de 18" y "Marcar todo" /
  "Quitar todo" por sección. Se guarda al palomear. "Nuevo perfil" y "Cambiar nombre" en ventana; "Dar de baja" con confirmación.
  Administrador General: todos, sin poder cambiarlos.
- **P5. A medias**: un grupo con algunas claves sí y otras no sale con la casilla a medias ("Parcial"); picarla prende todas.
- **P6. Usuario**: la misma lista; lo que difiere de su perfil dice "Distinto a su perfil".
- **P7. Servidor**: `PUT /perfiles/:id/permisos` `{ claves, habilitado }` prende o apaga varias en una transacción (el maestro = 409, clave inexistente = 400).
- **P8. Nada se pierde**: una clave de la base que no esté ni agrupada ni escondida sale suelta en la sección "Otros", y una prueba que lee
  las migraciones falla si una clave sembrada no está en la lista.

Sin migración. Los perfiles siguen vacíos hasta que el cliente conteste el Excel.

## Enfoques considerados
- **Agrupar en la pantalla (elegido)**: reversible, no toca los candados del servidor.
- Juntar las claves en la base: cambia decenas de candados y pruebas, y separar después es otra migración.

## Pruebas
Lista completa (contra migraciones, sin repetidas); e2e del PUT; pantalla (marcar, a medias, marcar sección, maestro, error que revierte, alta, nombre, baja);
formulario de usuario. Navegador a 1366 px.
