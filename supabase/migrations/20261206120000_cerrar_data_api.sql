-- Supabase publica el esquema `public` en su Data API (PostgREST/GraphQL) y le da
-- permisos a los roles `anon` y `authenticated` por omision. JAWA no la usa: el
-- backend entra como `postgres`. Se les quita todo, en lo que existe y en lo que se
-- cree despues, para que tener la llave publica del proyecto no sirva de nada.
--
-- Los roles solo existen en Supabase (el Postgres de CI no los tiene).
-- Pre-flight: nada que contar (no cambia datos ni estructura).
do $$
declare
  rol text;
begin
  foreach rol in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = rol) then
      execute format('revoke all on all tables in schema public from %I', rol);
      execute format('revoke all on all sequences in schema public from %I', rol);
      execute format('revoke all on all functions in schema public from %I', rol);
      execute format('revoke usage on schema public from %I', rol);
      execute format('alter default privileges in schema public revoke all on tables from %I', rol);
      execute format('alter default privileges in schema public revoke all on sequences from %I', rol);
      execute format('alter default privileges in schema public revoke all on functions from %I', rol);
    end if;
  end loop;
end
$$;
