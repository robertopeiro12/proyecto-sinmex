import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { OPCIONES_NEST, configurarApp } from './../src/configurar-app';
import { iniciarEnLocal } from './apoyo-servidor';
import {
  DB_CONNECTION,
  type Database,
} from './../src/database/database.tokens';
import { PasswordService } from './../src/modules/auth/password.service';

interface PermisoRespuesta {
  id: string;
  clave: string;
  grupo: string;
  descripcion: string | null;
}

interface PerfilRespuesta {
  id: string;
  nombre: string;
  esMaestro: boolean;
  permisos: string[];
}

interface MatrizRespuesta {
  permisos: PermisoRespuesta[];
  perfiles: PerfilRespuesta[];
}

// El PID va pegado al timestamp por consistencia con el resto de los e2e
// (ver el comentario de PREFIJO abajo: este archivo limpia por id, asi que
// nunca tuvo el riesgo de colision cruzada que sufren clientes/productos/
// vehiculos/tipos-negocio.e2e-spec.ts al limpiar por `nombre like`).
const SUFIJO = `${Date.now()}-${process.pid}`;
const LOGIN_CON_PERMISO = `e2e-perf-con-${SUFIJO}`;
const LOGIN_SIN_PERMISO = `e2e-perf-sin-${SUFIJO}`;
const PASSWORD = 'contrasena-de-prueba';
// Prefijo reservado: afterAll limpia por id (perfilIds/usuarioIds), no por
// `nombre like`. El prefijo es para que los nombres de prueba sean legibles
// y no choquen entre corridas -- si una corrida se corta antes de afterAll y
// deja basura, la siguiente corrida usa un SUFIJO (timestamp) distinto, asi
// que no hay colision de 409 con esa basura vieja.
const PREFIJO = `ZZ-e2e-perfiles-${SUFIJO}`;

describe('Perfiles (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  const usuarioIds: string[] = [];
  const perfilIds: string[] = [];
  let idMaestro: string;
  let idPermisoGestionar: string;
  let cookieConPermiso: string;
  let cookieSinPermiso: string;

  const iniciarSesion = async (login: string): Promise<string> => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ login, password: PASSWORD })
      .expect(200);
    const cookies = res.headers['set-cookie'] as unknown as string[];
    const acceso = cookies.find((c) => c.startsWith('jawa_access='));
    if (!acceso) throw new Error('El login no devolvio cookie de acceso.');
    return acceso.split(';')[0];
  };

  const crearUsuario = async (login: string, perfil: string): Promise<void> => {
    const hash = await app.get(PasswordService).hashear(PASSWORD);
    const { id: perfilId } = await db
      .selectFrom('perfil')
      .select('id')
      .where('nombre', '=', perfil)
      .executeTakeFirstOrThrow();
    const { id } = await db
      .insertInto('usuario')
      .values({
        login,
        nombre: login,
        password_hash: hash,
        perfil_id: perfilId,
        sucursal_id: null,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    usuarioIds.push(id);
  };

  /** Perfil de prueba, por debajo de la API. Se limpia en afterAll. */
  const sembrarPerfil = async (nombre: string): Promise<string> => {
    const { id } = await db
      .insertInto('perfil')
      .values({ nombre })
      .returning('id')
      .executeTakeFirstOrThrow();
    perfilIds.push(id);
    return id;
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication(OPCIONES_NEST);
    configurarApp(app);
    await iniciarEnLocal(app);
    db = app.get<Database>(DB_CONNECTION);

    const maestro = await db
      .selectFrom('perfil')
      .select('id')
      .where('nombre', '=', 'Administrador General')
      .executeTakeFirstOrThrow();
    idMaestro = maestro.id;

    const permisoGestionar = await db
      .selectFrom('permiso')
      .select('id')
      .where('clave', '=', 'perfil.gestionar')
      .executeTakeFirstOrThrow();
    idPermisoGestionar = permisoGestionar.id;

    // 'Administrador General' recibe el catalogo completo por diseño (D1 de
    // T-08a), asi que sirve como "usuario con perfil.gestionar" sin tener que
    // tocar perfil_permiso. 'Auxiliar Administrativo' sigue vacio (T-08b no
    // le asigna nada por defecto -- D7 del spec), asi que sirve como "usuario
    // sin el permiso" igual que en el resto de las suites e2e.
    await crearUsuario(LOGIN_CON_PERMISO, 'Administrador General');
    await crearUsuario(LOGIN_SIN_PERMISO, 'Auxiliar Administrativo');

    cookieConPermiso = await iniciarSesion(LOGIN_CON_PERMISO);
    cookieSinPermiso = await iniciarSesion(LOGIN_SIN_PERMISO);
  });

  afterAll(async () => {
    // Usuarios primero (FK a perfil), luego permisos y perfiles.
    if (usuarioIds.length > 0) {
      await db
        .deleteFrom('sesion_refresh')
        .where('usuario_id', 'in', usuarioIds)
        .execute();
      await db.deleteFrom('usuario').where('id', 'in', usuarioIds).execute();
    }
    if (perfilIds.length > 0) {
      // perfil_permiso.perfil_id no tiene ON DELETE: hay que borrar las
      // asignaciones antes que el perfil o el FK truena.
      await db
        .deleteFrom('perfil_permiso')
        .where('perfil_id', 'in', perfilIds)
        .execute();
      await db.deleteFrom('perfil').where('id', 'in', perfilIds).execute();
    }
    await app.close();
  });

  describe('GET /perfiles', () => {
    it('rechaza sin sesion', async () => {
      await request(app.getHttpServer()).get('/perfiles').expect(401);
    });

    it('rechaza a quien tiene sesion pero no perfil.gestionar', async () => {
      await request(app.getHttpServer())
        .get('/perfiles')
        .set('Cookie', cookieSinPermiso)
        .expect(403);
    });

    it('devuelve el catalogo de permisos y los perfiles, con el maestro marcado', async () => {
      const res = await request(app.getHttpServer())
        .get('/perfiles')
        .set('Cookie', cookieConPermiso)
        .expect(200);

      const cuerpo = res.body as MatrizRespuesta;
      const claves = cuerpo.permisos.map((p) => p.clave);
      expect(claves).toEqual(expect.arrayContaining(['perfil.gestionar']));

      const maestro = cuerpo.perfiles.find((p) => p.id === idMaestro);
      expect(maestro).toBeDefined();
      expect(maestro?.esMaestro).toBe(true);
      // El maestro recibe TODO el catalogo, no solo lo que haya en
      // perfil_permiso (que para el maestro esta vacio a proposito, D2).
      expect(maestro?.permisos).toEqual(expect.arrayContaining(claves));

      const auxiliar = cuerpo.perfiles.find(
        (p) => p.nombre === 'Auxiliar Administrativo',
      );
      expect(auxiliar).toBeDefined();
      expect(auxiliar?.esMaestro).toBe(false);
      // No exact-equality con []: este es el primer ticket que hace el
      // permiso set de este perfil escribible por API real, y una prueba
      // manual contra el mismo Postgres local podria dejarle un permiso
      // encendido sin que eso sea un bug de este suite. Lo que de verdad
      // importa aqui es que sigue siendo "el perfil sin perfil.gestionar".
      expect(auxiliar?.permisos).not.toContain('perfil.gestionar');
    });

    it('un perfil de prueba con una asignacion la refleja en su lista', async () => {
      const perfilId = await sembrarPerfil(`${PREFIJO} Con permiso`);
      await db
        .insertInto('perfil_permiso')
        .values({ perfil_id: perfilId, permiso_id: idPermisoGestionar })
        .execute();

      const res = await request(app.getHttpServer())
        .get('/perfiles')
        .set('Cookie', cookieConPermiso)
        .expect(200);

      const propio = (res.body as MatrizRespuesta).perfiles.find(
        (p) => p.id === perfilId,
      );
      expect(propio?.permisos).toEqual(['perfil.gestionar']);
    });
  });

  describe('POST /perfiles', () => {
    it('rechaza sin perfil.gestionar', async () => {
      await request(app.getHttpServer())
        .post('/perfiles')
        .set('Cookie', cookieSinPermiso)
        .send({ nombre: `${PREFIJO} Sin permiso` })
        .expect(403);
    });

    it('crea un perfil sin ningun permiso asignado', async () => {
      const res = await request(app.getHttpServer())
        .post('/perfiles')
        .set('Cookie', cookieConPermiso)
        .send({ nombre: `${PREFIJO} Nuevo` })
        .expect(201);

      const creado = res.body as { id: string; nombre: string };
      perfilIds.push(creado.id);
      expect(creado.nombre).toBe(`${PREFIJO} Nuevo`);

      const enMatriz = await request(app.getHttpServer())
        .get('/perfiles')
        .set('Cookie', cookieConPermiso)
        .expect(200);
      const propio = (
        enMatriz.body as { perfiles: { id: string; permisos: string[] }[] }
      ).perfiles.find((p) => p.id === creado.id);
      expect(propio?.permisos).toEqual([]);
    });

    it('rechaza un nombre repetido', async () => {
      const nombre = `${PREFIJO} Repetido`;
      const primero = await request(app.getHttpServer())
        .post('/perfiles')
        .set('Cookie', cookieConPermiso)
        .send({ nombre })
        .expect(201);
      perfilIds.push((primero.body as { id: string }).id);

      await request(app.getHttpServer())
        .post('/perfiles')
        .set('Cookie', cookieConPermiso)
        .send({ nombre })
        .expect(409);
    });

    it('rechaza un nombre vacio', async () => {
      await request(app.getHttpServer())
        .post('/perfiles')
        .set('Cookie', cookieConPermiso)
        .send({ nombre: '   ' })
        .expect(400);
    });
  });

  describe('PATCH /perfiles/:id', () => {
    it('rechaza sin perfil.gestionar', async () => {
      const id = await sembrarPerfil(`${PREFIJO} Renombrar sin permiso`);
      await request(app.getHttpServer())
        .patch(`/perfiles/${id}`)
        .set('Cookie', cookieSinPermiso)
        .send({ nombre: 'Otro nombre' })
        .expect(403);
    });

    it('renombra un perfil normal', async () => {
      const id = await sembrarPerfil(`${PREFIJO} Original`);
      const res = await request(app.getHttpServer())
        .patch(`/perfiles/${id}`)
        .set('Cookie', cookieConPermiso)
        .send({ nombre: `${PREFIJO} Renombrado` })
        .expect(200);

      expect((res.body as { nombre: string }).nombre).toBe(
        `${PREFIJO} Renombrado`,
      );
    });

    it('rechaza renombrar al perfil maestro', async () => {
      await request(app.getHttpServer())
        .patch(`/perfiles/${idMaestro}`)
        .set('Cookie', cookieConPermiso)
        .send({ nombre: 'Ya no soy el maestro' })
        .expect(409);

      const fila = await db
        .selectFrom('perfil')
        .select('nombre')
        .where('id', '=', idMaestro)
        .executeTakeFirstOrThrow();
      expect(fila.nombre).toBe('Administrador General');
    });

    it('un id que no existe responde 404', async () => {
      await request(app.getHttpServer())
        .patch('/perfiles/00000000-0000-0000-0000-000000000000')
        .set('Cookie', cookieConPermiso)
        .send({ nombre: 'Lo que sea' })
        .expect(404);
    });

    it('un id mal formado responde 400, no 500', async () => {
      await request(app.getHttpServer())
        .patch('/perfiles/no-soy-un-uuid')
        .set('Cookie', cookieConPermiso)
        .send({ nombre: 'Lo que sea' })
        .expect(400);
    });
  });

  describe('DELETE /perfiles/:id', () => {
    it('rechaza sin perfil.gestionar', async () => {
      const id = await sembrarPerfil(`${PREFIJO} Baja sin permiso`);
      await request(app.getHttpServer())
        .delete(`/perfiles/${id}`)
        .set('Cookie', cookieSinPermiso)
        .expect(403);
    });

    it('da de baja un perfil sin usuarios asignados', async () => {
      const id = await sembrarPerfil(`${PREFIJO} Baja limpia`);
      await request(app.getHttpServer())
        .delete(`/perfiles/${id}`)
        .set('Cookie', cookieConPermiso)
        .expect(200);

      const enMatriz = await request(app.getHttpServer())
        .get('/perfiles')
        .set('Cookie', cookieConPermiso)
        .expect(200);
      const sigueAhi = (
        enMatriz.body as { perfiles: { id: string }[] }
      ).perfiles.some((p) => p.id === id);
      expect(sigueAhi).toBe(false);
    });

    it('rechaza dar de baja al perfil maestro', async () => {
      await request(app.getHttpServer())
        .delete(`/perfiles/${idMaestro}`)
        .set('Cookie', cookieConPermiso)
        .expect(409);
    });

    it('rechaza la baja si hay un usuario activo con ese perfil, y la permite tras reasignarlo', async () => {
      const id = await sembrarPerfil(`${PREFIJO} Con usuario`);
      const loginUsuarioDePrueba = `e2e-perf-usr-${SUFIJO}`;
      const hash = await app.get(PasswordService).hashear(PASSWORD);
      const { id: usuarioDePruebaId } = await db
        .insertInto('usuario')
        .values({
          login: loginUsuarioDePrueba,
          nombre: loginUsuarioDePrueba,
          password_hash: hash,
          perfil_id: id,
          sucursal_id: null,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      usuarioIds.push(usuarioDePruebaId);

      await request(app.getHttpServer())
        .delete(`/perfiles/${id}`)
        .set('Cookie', cookieConPermiso)
        .expect(409);

      // Reasignar (a mano, como haria un admin sin pantalla de Usuarios
      // todavia -- T-13) y reintentar: ahora si pasa.
      await db
        .updateTable('usuario')
        .set({ perfil_id: idMaestro })
        .where('id', '=', usuarioDePruebaId)
        .execute();

      await request(app.getHttpServer())
        .delete(`/perfiles/${id}`)
        .set('Cookie', cookieConPermiso)
        .expect(200);
    });

    it('un id que no existe responde 404', async () => {
      await request(app.getHttpServer())
        .delete('/perfiles/00000000-0000-0000-0000-000000000000')
        .set('Cookie', cookieConPermiso)
        .expect(404);
    });
  });

  describe('PUT /perfiles/:id/permisos', () => {
    const put = (id: string, cuerpo: object, cookie = cookieConPermiso) =>
      request(app.getHttpServer())
        .put(`/perfiles/${id}/permisos`)
        .set('Cookie', cookie)
        .send(cuerpo);
    const permisosDe = async (id: string): Promise<string[]> => {
      const res = await request(app.getHttpServer())
        .get('/perfiles')
        .set('Cookie', cookieConPermiso)
        .expect(200);
      return (
        res.body as { perfiles: { id: string; permisos: string[] }[] }
      ).perfiles
        .find((p) => p.id === id)!
        .permisos.sort();
    };

    it('prende y apaga varias juntas, y revive las apagadas', async () => {
      const id = await sembrarPerfil(`${PREFIJO} Agrupados`);
      const claves = ['venta.registrar', 'cobranza.registrar'];
      await put(id, { claves, habilitado: true }).expect(204);
      await put(id, {
        claves: ['venta.registrar', 'reportes.ver', 'reportes.ver'],
        habilitado: true,
      }).expect(204);
      expect(await permisosDe(id)).toEqual([
        'cobranza.registrar',
        'reportes.ver',
        'venta.registrar',
      ]);
      await put(id, { claves, habilitado: false }).expect(204);
      expect(await permisosDe(id)).toEqual(['reportes.ver']);
      await put(id, { claves, habilitado: true }).expect(204);
      expect(await permisosDe(id)).toHaveLength(3);
    });

    it('todo o nada, maestro, permiso y cuerpos invalidos', async () => {
      const id = await sembrarPerfil(`${PREFIJO} Agrupados mal`);
      await put(id, {
        claves: ['venta.registrar', 'no.existe'],
        habilitado: true,
      }).expect(400);
      expect(await permisosDe(id)).toEqual([]);
      await put(idMaestro, {
        claves: ['venta.registrar'],
        habilitado: false,
      }).expect(409);
      await put(
        id,
        { claves: ['venta.registrar'], habilitado: true },
        cookieSinPermiso,
      ).expect(403);
      await put(id, { claves: [], habilitado: true }).expect(400);
      await put(id, { claves: 'x', habilitado: true }).expect(400);
      await put('00000000-0000-0000-0000-000000000000', {
        claves: ['venta.registrar'],
        habilitado: true,
      }).expect(404);
    });
  });

  describe('PATCH /perfiles/:id/permisos', () => {
    it('rechaza sin perfil.gestionar', async () => {
      const id = await sembrarPerfil(`${PREFIJO} Toggle sin permiso`);
      await request(app.getHttpServer())
        .patch(`/perfiles/${id}/permisos`)
        .set('Cookie', cookieSinPermiso)
        .send({ permisoId: idPermisoGestionar, habilitado: true })
        .expect(403);
    });

    it('habilita una celda y una segunda llamada la revierte', async () => {
      const id = await sembrarPerfil(`${PREFIJO} Toggle`);

      await request(app.getHttpServer())
        .patch(`/perfiles/${id}/permisos`)
        .set('Cookie', cookieConPermiso)
        .send({ permisoId: idPermisoGestionar, habilitado: true })
        .expect(200);

      let matriz = await request(app.getHttpServer())
        .get('/perfiles')
        .set('Cookie', cookieConPermiso)
        .expect(200);
      let propio = (
        matriz.body as { perfiles: { id: string; permisos: string[] }[] }
      ).perfiles.find((p) => p.id === id);
      expect(propio?.permisos).toEqual(['perfil.gestionar']);

      await request(app.getHttpServer())
        .patch(`/perfiles/${id}/permisos`)
        .set('Cookie', cookieConPermiso)
        .send({ permisoId: idPermisoGestionar, habilitado: false })
        .expect(200);

      matriz = await request(app.getHttpServer())
        .get('/perfiles')
        .set('Cookie', cookieConPermiso)
        .expect(200);
      propio = (
        matriz.body as { perfiles: { id: string; permisos: string[] }[] }
      ).perfiles.find((p) => p.id === id);
      expect(propio?.permisos).toEqual([]);
    });

    it('habilitar dos veces seguidas no duplica la fila', async () => {
      const id = await sembrarPerfil(`${PREFIJO} Doble toggle`);

      await request(app.getHttpServer())
        .patch(`/perfiles/${id}/permisos`)
        .set('Cookie', cookieConPermiso)
        .send({ permisoId: idPermisoGestionar, habilitado: true })
        .expect(200);
      await request(app.getHttpServer())
        .patch(`/perfiles/${id}/permisos`)
        .set('Cookie', cookieConPermiso)
        .send({ permisoId: idPermisoGestionar, habilitado: true })
        .expect(200);

      const filas = await db
        .selectFrom('perfil_permiso')
        .select('id')
        .where('perfil_id', '=', id)
        .where('permiso_id', '=', idPermisoGestionar)
        .execute();
      expect(filas).toHaveLength(1);
    });

    it('rechaza togglear una celda del maestro', async () => {
      await request(app.getHttpServer())
        .patch(`/perfiles/${idMaestro}/permisos`)
        .set('Cookie', cookieConPermiso)
        .send({ permisoId: idPermisoGestionar, habilitado: true })
        .expect(409);
    });

    it('un permisoId que no existe responde 404', async () => {
      const id = await sembrarPerfil(`${PREFIJO} Permiso inexistente`);
      await request(app.getHttpServer())
        .patch(`/perfiles/${id}/permisos`)
        .set('Cookie', cookieConPermiso)
        .send({
          permisoId: '00000000-0000-0000-0000-000000000000',
          habilitado: true,
        })
        .expect(404);
    });

    it('un permisoId mal formado responde 400, no 500', async () => {
      const id = await sembrarPerfil(`${PREFIJO} Id malformado`);
      await request(app.getHttpServer())
        .patch(`/perfiles/${id}/permisos`)
        .set('Cookie', cookieConPermiso)
        .send({ permisoId: 'no-soy-un-uuid', habilitado: true })
        .expect(400);
    });
  });
});
