# Procesos: Kilometraje y Mantenimiento de Vehículos, con sus reportes (pieza 2, PR B)

Fuente: `Módulo de Información 2026-11-26` (Kilometraje, Mantenimiento de Vehículos) y la respuesta 1-A del 2026-11-29 (vault).
Decisiones de Roberto: 2026-11-30.

## Por qué

Hay unidades que nadie abre en la app (el chofer del Isuzu): su kilometraje no existe en el sistema. El cliente quiere
capturarlo en Procesos, anotar comentarios de mantenimiento por vehículo y ver los dos en Reportes, junto con lo de la app.

## Diseño

**D1. Dos tablas nuevas** (migración `20261204120000_procesos_vehiculos.sql`, con permisos `proceso.kilometraje` y
`proceso.mantenimiento`, grupo Operacion Comercial; perfiles vacíos).
- `kilometraje_oficina`: sucursal, fecha, vehículo, vendedor **o** `nombre` (uno y solo uno, check), `km_inicial` y `km_final`
  `numeric(10,1)` (≥ 0, final ≥ inicial), quién capturó y corrigió, baja lógica. Varios registros del mismo vehículo y día se permiten.
- `mantenimiento_vehiculo`: sucursal, fecha, vehículo, vendedor **o** `nombre`, `comentario` 1..500, `origen` `app|portal`,
  `registrado_en`, quién capturó (solo portal), quién corrigió, baja lógica. Es **una sola tabla para la app y el portal** (acordado por
  Roberto: la crea este PR con la forma de la rama de Mario `feature/mantenimiento-vehiculos`, más `nombre`).
- `nombre`: 1..80, recortado.

**D2. Captura en Procesos.** Pestañas **Kilometraje** y **Mantenimiento de Vehículos** al final, cada una con su permiso (en el
servicio, 403). Como Consumos: no usan el cliente de arriba; captura arriba y lista del día abajo con Editar · Eliminar.
- Kilometraje: Día (hoy o antes, Tijuana) · Vehículo · Quién · Km inicial · Km final. Mantenimiento: Día · Vehículo · Quién · Comentario.
- **Quién**: el mismo desplegable de las otras pestañas (Roberto: diseño homogéneo con el portal), con vendedores y nombres ya
  escritos, y "Otro nombre…", que abre un campo para escribirlo. Si lo escrito coincide con un vendedor o un nombre conocido (sin
  importar mayúsculas ni espacios de más) se guarda ese. Obligatorio, sin valor por omisión.
- Mismas piezas y acomodo que Merma/Consumos: fila compacta de opciones con etiqueta en línea, fila de captura con Guardar a la
  derecha, aviso "Corrigiendo…", lista "Kilometrajes de hoy" con Editar · Eliminar en texto gris, y pregunta antes de perder lo escrito.
- Vehículo vivo, activo y de la sucursal; al corregir se conserva el que ya tenía, igual que el vendedor.
- La lista y la edición son **solo de lo capturado en el portal**. Alcance como Procesos (otra sucursal = 404; `todas` = 400).

**D3. Km inicial no menor que el último km final** del mismo vehículo (app y portal, vivos): el de la fecha más reciente ≤ la del registro
(mismo día: el km final más alto; al corregir sin moverlo de vehículo ni de día, del mismo día solo cuentan los capturados antes que él). Si es menor, 400 "El último kilometraje de … es 101,648 (18 nov,
Ricardo); el inicial no puede ser menor.". La pantalla lo muestra bajo el campo al elegir vehículo y día. Sin registros previos se
muestra el del alta como referencia, sin exigirlo. Se serializa bloqueando la fila del vehículo. No se valida contra registros
posteriores (no lo pidió). Riesgo aceptado: un km equivocado muy alto de la app traba al vehículo en el portal.

**D4. Reporte Kilometraje** (`GET /reportes/informacion/kilometraje`, `reportes.ver`), Resumido | Detallado; lee `jornada` +
`kilometraje_oficina` vivos, en décimas de km enteras.
- **Resumido** (fechas, vehículo): un renglón por vehículo **con registros en el rango**. Km inicial = el del primer registro si es de
  `desde`; si no, el último km final anterior a `desde`; si no hay, el del primer registro. Km final = el del último registro. Días
  transcurridos = `hasta − desde` (9 al 15 = 6; mismo día se divide entre 1 y se muestra 0). Promedio = recorridos / días, redondeado a entero. Sin total.
  Pantalla: Vehículo · Km Inicial · Km Final · Kilómetros recorridos · Km Prom Diario. Excel: Fecha Inicial · Fecha Final · Sucursal ·
  Vehículo · Km Inicial · Km Final · Días Transcurridos · Kilómetros recorridos · Km Prom Diario.
- **Detallado** (fechas, vehículo, usuario): un renglón por registro, del más nuevo al más viejo. Fecha Registro · Usuario · Vehículo ·
  Km Inicial · Kilometraje Final · Kilómetros recorridos (Excel + Sucursal).

**D5. Reporte Mantenimiento de Vehículos** (`GET /reportes/informacion/mantenimiento-vehiculos`): fechas, vehículo, usuario. Fecha
Registro · Usuario · Vehículo · Comentario General, del más nuevo al más viejo (Excel + Sucursal).

**D6. Filtros.** `/opciones` gana `vehiculos` (con desactivados y dados de baja) y `nombres`; `vehiculo` es un uuid y `persona`
admite `n:<nombre>`. En estos dos reportes Usuario ofrece vendedores y nombres escritos. Grupo nuevo **Vehículos** en Reportes
(16 reportes, 5 pestañas). Con Todas, columna Sucursal. Topes de siempre.

**D7. El reporte viejo (T-50)**, ya sin enlace: su página redirige a `/informacion/reportes?reporte=kilometraje` y se borra su pantalla.

## No entra

La app (Mario: menú, operación de subida y bajar el último km; escribe en `mantenimiento_vehiculo` sin migración de tabla),
corregir desde el portal lo que subió la app, gastos, Análisis de Cliente (pieza 3).

## Enfoques considerados

- **Tablas propias (elegido):** no tocan corte, Dashboard ni Flujo diario; el reporte une las dos fuentes.
- Usar `jornada` con vendedor nulo: se colaría en Dashboard, Flujo diario y corte, y rompe "una por vendedor y día".
- Usar `proceso_oficina`: está hecha para piezas y clientes.

## Pruebas

pgTAP de checks y permisos; reglas puras (quién, km, resumen); e2e de captura (permiso, alcance, km menor, misma fecha, corregir, eliminar,
vehículo desactivado), e2e de reportes (app + portal, nota del km anterior, filtros, Todas); portal (pestañas, Quién, aviso de km, reportes
y Excel). Navegador a 1366 px sin scroll horizontal.

## Despliegue

Migración a `sinmex dev` tras el merge, con el protocolo (tablas nuevas y dos permisos: nada que contar). Backend y portal juntos.
