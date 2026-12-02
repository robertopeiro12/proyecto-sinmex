# proyecto-sinmex (JAWA)

> [!IMPORTANT]
> **Repo congelado desde el 2026-12-01** (corte `6d15f54`). El desarrollo sigue en tres repos privados de la organización
> `IocusDev`: `jawa-backend`, `jawa-portal` y `jawa-tablet`. Aquí no se abren ramas nuevas. Los issues siguen en este repo
> y se citan desde los otros como `robertopeiro12/proyecto-sinmex#N`.

Sistema para JAWA, una empresa de distribución de bebidas: **App de Tablet** para
vendedores/repartidores en ruta + **Portal Web** para administración.

> El conocimiento completo del negocio y la arquitectura vive en un vault de Obsidian
> separado, no en este repo. Ver [`CLAUDE.md`](./CLAUDE.md) y, dentro del vault,
> `AGENTS.md` — léelo antes de tocar cualquier tarea de dominio o arquitectura.

## Qué necesitas instalado

- [Node.js](https://nodejs.org/) (LTS) y npm
- [Git](https://git-scm.com/)
- Acceso a la organización de Supabase `IOCUSDEV-PRO` (pídeselo a Roberto si no lo tienes)

## Cómo arrancar

1. **Clona este repo** y, como carpeta **hermana** (mismo nivel, no adentro), el vault de memoria:
   ```
   git clone https://github.com/robertopeiro12/proyecto-sinmex.git
   git clone git@github.com:brg8607/jawa-obsidian-memory.git
   ```
   Deben quedar así, uno junto al otro:
   ```
   Dev/
   ├── proyecto-sinmex/
   └── jawa-obsidian-memory/
   ```

2. **Instala dependencias** (incluye el CLI de Supabase, ya como dependencia del proyecto):
   ```
   cd proyecto-sinmex
   npm install
   ```

3. **Configura tus variables de entorno:**
   ```
   cp .env.example .env.development
   ```
   Llena los valores desde el dashboard de Supabase (proyecto `sinmex dev`, dentro de
   `IOCUSDEV-PRO`):
   - `SUPABASE_URL` y `SUPABASE_ANON_KEY` → **Project Settings → API Keys**
   - `SUPABASE_SERVICE_ROLE_KEY` → misma sección, "secret keys"
   - `DATABASE_URL` → **Project Settings → Database** (o el botón **Connect**), con tu propio
     password (puedes generar uno nuevo si no tienes el original)
   - `JWT_SECRET` → no está en el dashboard, genera el tuyo con `openssl rand -base64 32`.
     El backend **se niega a arrancar** sin esta variable (aunque esté vacía) — es a propósito.

   `.env.development` nunca se sube a git — ya está en `.gitignore`.

4. **Conecta el CLI de Supabase a tu cuenta:**
   ```
   npx supabase login
   npx supabase link --project-ref psrxgmyhajbdsriusqvl
   ```

5. **Para correr las pruebas del backend** hace falta además:
   - El stack local de Supabase arriba: `colima start` y luego `npm run supabase start`.
   - Un `.env.test` en la raíz (tampoco se versiona) con `DATABASE_URL` apuntando a ese Postgres
     local y su propio `JWT_SECRET`.

   Con eso arriba: `npm test --workspace=apps/backend` (unitarias), `npm run test:e2e
   --workspace=apps/backend` (end-to-end contra Postgres real) y `npm run supabase -- test db`
   (pgTAP, contra el esquema en `supabase/migrations/`).

## Requisito de despliegue: portal y API bajo el mismo dominio padre

**No es una preferencia, es un requisito.** La sesión viaja en cookies `httpOnly` con
`SameSite=lax`, así que el portal y la API **tienen que compartir dominio padre** en
producción — por ejemplo `app.jawa.mx` + `api.jawa.mx`, con `COOKIE_DOMAIN=.jawa.mx`.

Alojarlos en dominios distintos (el caso típico: Vercel da `*.vercel.app` y Railway/Render
dan `*.railway.app`) **no es un inconveniente, es un sistema que no funciona**: con
`SameSite=lax` el navegador no manda las cookies, así que el login parece funcionar y
después *todas* las peticiones dan 401, sin ningún error que explique por qué.

La salida aparente es `SameSite=None; Secure`, y **está bloqueada a propósito**: hoy es la
única defensa contra CSRF que tiene el sistema y no hay token CSRF que la reemplace. Por
eso `COOKIE_SAMESITE` solo acepta `lax` o `strict`, y el backend **se niega a arrancar** con
cualquier otro valor. Para poder usar `None` hay que implementar antes un token CSRF.

En resumen, antes de contratar hosting: o dominio propio con subdominios para ambos, o un
único origen (la API detrás de un path del portal, tipo `jawa.mx/api`).

## Flujo de trabajo (ramas + Pull Request)

`main` está protegida: **no dejes pushear directo ahí**. El flujo es:

1. Crea una rama por ticket, ej. `git checkout -b feature/t-05-esquema`.
2. Trabaja y haz commits normales en tu rama.
3. `git push -u origin feature/t-05-esquema` y abre un Pull Request hacia `main` en GitHub
   (o con `gh pr create`). En el cuerpo del PR escribe **`Closes #9`**, en inglés: GitHub solo
   reconoce `Closes`/`Fixes`/`Resolves` para cerrar el issue solo al mergear. Escribir
   "Cierra #9" no hace nada y el issue se queda abierto (pasó en T-09).
4. El PR dispara CI automáticamente (lint + build + test). El botón de **Merge** queda
   deshabilitado hasta que el check `lint-and-test` termine en verde ✅. Si sale en rojo ❌,
   arregla y vuelve a pushear a la misma rama — el check corre de nuevo solo.
5. Una vez en verde, mergea el PR.

No hace falta aprobación de otro dev para mergear (somos 2 y no queremos bloquearnos
mutuamente) — solo que CI pase.

## Estado del proyecto

Stack técnico y decisiones de arquitectura: ver `ADR-0002 Stack tecnológico inicial` en el
vault. El trabajo de implementación se trackea como issues (`T-01`…`T-60`) en este repo,
agrupados en sprints con dependencias explícitas.
