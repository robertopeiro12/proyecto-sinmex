# Análisis de Cliente — plan

**Meta:** la pantalla de la spec `docs/superpowers/specs/2026-11-30-analisis-cliente-design.md`. Ejecución: en esta sesión, con revisión independiente al final.

1. Backend `modules/estadisticas/`: `reglas-analisis-cliente.ts` (+spec), `analisis-cliente.{repository,service,controller}.ts`, DTO;
   `notasConSaldoAl` acepta `clienteId`. e2e `analisis-cliente.e2e-spec.ts`.
2. Portal: `lib/analisis-cliente.ts`, `components/analisis-cliente/pantalla-analisis-cliente.tsx`, página, menú sin "Pronto", ⓘ. Pruebas.
3. Cierre: todas las pruebas, navegador a 1366 px, CLAUDE.md, revisión, PR, vault.

**Puntos delicados (con prueba):** venta del portal fuera de ruta (4 de 5 = 80%); dos notas el mismo día = una compra; línea solo regalada no es
compra; merma entregada no cuenta; precio por fecha y sin precio; "1 L" y "1 Lt" juntos; ruta quitada no es visita.
