-- T-67: nombre(s) y apellido(s) del vendedor por separado, para que el segmento del
-- folio sea "inicial del primer nombre + inicial del primer apellido" (cliente, 2026-09-18).
--
-- * `nombre` se queda como el nombre COMPLETO: lo leen todas las pantallas, reportes y la
--   tablet. Lo arma el servicio; el check garantiza que coincida.
-- * Las dos columnas van juntas o en null. Null = vendedor de antes: no se adivina donde
--   termina el nombre y empieza el apellido. Su segmento ya asignado no cambia.
--
-- Pre-flight contra la nube: nada que contar (columnas nulas; toda fila cumple en null).

alter table vendedor
  add column nombres text,
  add column apellidos text;

alter table vendedor
  add constraint ck_vendedor_nombres check (
    case
      when nombres is null then apellidos is null
      else apellidos is not null
        and nombres = btrim(nombres) and nombres <> ''
        and apellidos = btrim(apellidos) and apellidos <> ''
        and nombre = nombres || ' ' || apellidos
    end);
