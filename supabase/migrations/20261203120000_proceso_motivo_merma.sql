-- Operacion -> Procesos: causa de la merma (pieza 2, PR A).
-- Spec: docs/superpowers/specs/2026-11-30-procesos-causa-administracion-design.md (D1)
--
-- Nula a proposito: las mermas ya guardadas siguen "Sin causa". Que una merma
-- nueva (o corregida) la lleve, viva y que aplique, lo exige el servicio.
--
-- Pre-flight contra la nube: nada que contar (columna nula; toda fila cumple el check en null).

alter table proceso_oficina
  add column motivo_merma_id uuid references motivo_merma(id);

alter table proceso_oficina
  add constraint ck_proceso_oficina_motivo
    check (tipo = 'merma' or motivo_merma_id is null);
