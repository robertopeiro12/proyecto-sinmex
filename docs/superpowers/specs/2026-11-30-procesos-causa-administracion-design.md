# Procesos: causa de la merma, "Administración" y 7 días de crédito (pieza 2, PR A)

Fuente: `Módulo de Información 2026-11-26` del vault. Decisiones de Roberto: 2026-11-30.

## Por qué

El cliente pidió que toda merma (app o portal) lleve causa; hoy las de Procesos salen "Sin causa" en el reporte. Llama
"Administración" a lo que el portal llama "Oficina", y recordó que un cliente nuevo nace con 7 días de crédito.

## Diseño

**D1. Causa de la merma en Procesos.**
- Migración `20261203120000_proceso_motivo_merma.sql`: `proceso_oficina.motivo_merma_id uuid null references motivo_merma(id)`
  y `ck_proceso_oficina_motivo` (`tipo = 'merma' or motivo_merma_id is null`). Nula a propósito: las mermas ya guardadas
  siguen "Sin causa". Pre-flight: nada que contar.
- API: `motivoMermaId` en crear y editar; `Proceso.motivo: { id, nombre } | null`. En una merma es obligatoria
  (400 "Elige la causa de la merma."); en los demás tipos se ignora y se guarda null.
- Una causa nueva tiene que estar viva y aplicar (`aplica_cliente` en merma de cliente, `aplica_almacen` en la de almacén);
  si no, 400 "La causa de la merma no existe o no aplica.". Al editar, la que ya tenía se conserva aunque se haya dado de
  baja o ya no aplique, **si no cambia `mermaDe`**. Editar una merma vieja sin causa obliga a elegirla.
- Pantalla: desplegable "Causa" en la fila de opciones de Merma, sin valor por omisión ("Elige una…"); Guardar espera a que
  se elija. Filtra según De este cliente / De almacén; al cambiar, una causa que no aplica se quita. El catálogo se lee
  una vez (`GET /motivos-merma`, solo sesión) y se filtra en el portal. Elegir causa cuenta como captura sin guardar.
  Columna **Causa** en la lista del día ("Sin causa" si no tiene), sin scroll horizontal a 1366 px.
- Reporte de Merma: la rama de Procesos lee `motivo_merma_id` (hoy `null`); el filtro por causa ya funciona con eso.

**D2. "Administración" en vez de "Oficina"** en todo texto visible donde significa quién vendió, cobró o capturó: Procesos,
Ventas (registrar, editar, detalle), cobro, Flujo diario, Peticiones y los mensajes del backend que el portal muestra.
Solo texto: constantes, columnas, el segmento `OF` del folio y los orígenes no cambian. Fuera: Finanzas (oculto), Gastos (Mario),
la app y los textos donde "la oficina" no es una persona.
- Procesos → Ventas abre (y vuelve tras grabar) con **Administración** elegida, primera en la lista; ya no hay "Elige…".
  Forma de pago, cobrador y fecha del cobro ya cumplen lo pedido (Transferencia, Administración, hoy).

**D3. 7 días de crédito por omisión.** El alta de cliente del portal abre con 7, editable; vacío = contado, como hoy. Editar no
cambia. Convertir un prospecto sin plazo le pone 7 en el mismo update (`coalesce`); si ya trae uno (incluido 0) se respeta.
Los clientes existentes no se tocan.

## No entra

Kilometraje y Mantenimiento (PR B), la app, quitar Cheque del cobro (no se pidió), poner causa a las mermas viejas.

## Enfoques considerados

- **Causa por registro, reutilizando `motivo_merma` (elegido):** igual que la app y el Registro de Operación.
- Causa por producto: más detallada, pero el ejemplo del cliente lleva una por registro y complica la captura.
- Columna obligatoria con relleno: inventaría una causa a las mermas viejas.

## Pruebas

Reglas y e2e de Procesos (obligatoria, no aplica, dada de baja, edición vieja, otros tipos null), pgTAP o e2e del check, e2e del
reporte de Merma con causa y filtro, conversión (sin plazo → 7, con plazo se respeta), portal (causa, Administración, alta con 7).
Revisión en navegador a 1366 px.

## Despliegue

Migración a `sinmex dev` tras el merge, con el protocolo; **backend y portal juntos** (el portal viejo no manda la causa).
