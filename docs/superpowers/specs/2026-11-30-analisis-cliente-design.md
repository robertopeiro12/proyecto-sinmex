# Información → Análisis de Cliente (pieza 3)

Fuentes: `Módulo de Información 2026-11-26` ("Análisis de Cliente") y `Respuestas del cliente 2026-11-30 Análisis de Cliente` (vault).
Decisiones de Roberto: 2026-11-30. Issue #52 (T-52).

## Por qué

El cliente lo usaba mucho ("una fotografía general de un cliente específico") y el del sistema viejo dejó de funcionar. Es la
última pantalla del MVP.

## Diseño

**D1. Pantalla** `/informacion/analisis-cliente` (sale del "Pronto"), permiso `analisis_cliente.ver` (ya existe, con su ⓘ). Filtros en la caja de
Reportes: cliente (buscador; la sucursal es la del menú), fechas (este mes) y **Mostrar**. **No consulta nada hasta elegir cliente y picar
Mostrar.** Sin Excel (el cliente nunca lo ha usado). Cambiar la sucursal limpia todo. Solo clientes, no prospectos.

**D2. Resumen** (arriba): nombre · días de crédito · importe vendido · importe de promoción · % eficiencia ("80% · compró 4 de 5 visitas")
· promedio de importe por visita.

**D3. Deuda** a la fecha final: Deuda total, Sin vencer y Vencida, cada una con **monto y número de notas** (respuesta 1-A). La misma cuenta
de Cuentas por Cobrar (`notasConSaldoAl`, `resumenCxc`): vivas, sin cuenta perdida, abonos hasta esa fecha, días de crédito del cliente.

**D4. Tabla por presentación**: un bloque por tamaño (`claveTamano`), un renglón por producto y el total del tamaño. Columnas: Producto ·
Ventas piezas · Importe vendido · Merma piezas · % Merma · Promoción piezas · Importe promoción · Promedio piezas por visita.
- **% Merma y Promedio por visita solo en el renglón del tamaño** (el cliente: "independientemente el sabor", "por presentación").
  % Merma = merma ÷ ventas del tamaño, con un decimal; sin ventas, vacío. El renglón Total general no los lleva.
- Salen también los productos con solo merma o promoción.

**D5. De dónde sale** (todo vivo, por fecha, `desde`..`hasta`):
- Ventas: líneas vivas de ventas vivas del cliente, cualquier status; **sin** las regaladas (respuesta 2-A de Reportes).
- Merma: solo la **recibida del cliente** (app `merma_cliente` recibido + Procesos merma de cliente recibido).
- Promoción: regaladas en ventas + Procesos promoción. Importe = piezas × **precio del cliente en la fecha del regalo** (el de la nota si
  esa línea también se vendió; si no, precio propio o de su lista); sin precio ese día no suma y se avisa "N piezas sin precio".
- **Visitas** = días distintos que estuvo en ruta diaria (viva, de cualquier vendedor) **más** los días que compró sin estar en ruta
  (venta del portal: cuenta la visita y la venta). **Compras** = días distintos con piezas vendidas. % = compras ÷ visitas; nunca pasa de
  100%. Sin visitas, "—".
- **Promedios por visita** = entre los **días que compró** (su fórmula), los mismos para importe y piezas.

**D6. Servidor** `GET /analisis-cliente?cliente&desde&hasta` (`modules/estadisticas/analisis-cliente.*`, reglas puras aparte). Rango como Reportes (≤ 366
días, nada futuro). Cliente de otra sucursal, inexistente o dado de baja = 404. Centavos enteros. Tipos duplicados en `lib/analisis-cliente.ts`.

Sin migración. No se toca la app.

## No entra

Excel, gráficas, comparar clientes, prospectos, Notificaciones.

## Enfoques considerados

- **Resumen + deuda + una tabla por tamaño (elegido):** todo lo del cliente en una pantalla, sin desplazarse de lado.
- Una sola fila ancha como el viejo (14 columnas): no cabe y obliga a recorrerla.
- Pestañas (Ventas, Merma, Promoción, Deuda): esconde datos y deja de ser "una fotografía".

## Pruebas

Reglas puras (tamaños, % merma, eficiencia con el ejemplo del Word = 80%, promedios, sin ventas); e2e (app + portal, merma entregada fuera,
precio por fecha, sin precio, deuda a la fecha, permiso, otra sucursal, fechas); portal (no consulta al entrar, tabla, vacíos). La suma
de ventas cuadra con Ventas por Cliente. Navegador a 1366 px.
