import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { sql } from 'kysely';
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
import type {
  RegistroKilometraje,
  RegistroMantenimiento,
  RegistrosDelDia,
  RespuestaUltimoKm,
} from './../src/modules/rutas/procesos-vehiculos.service';

/**
 * Procesos -> Kilometraje y Mantenimiento de Vehiculos, y sus dos reportes
 * (pieza 2, PR B), de punta a punta. Sucursales XA y XB de esta corrida; todo se
 * limpia por id al final.
 */
const SUFIJO = `${Date.now()}-${process.pid}`;
const PASSWORD = 'contrasena-de-prueba';
const K = 'XA';
const L = 'XB';

function restarDias(fecha: string, dias: number): string {
  const [a, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d - dias)).toISOString().slice(0, 10);
}

interface RespuestaReporte<T> {
  renglones: T[];
  tope: number | null;
  dias?: number;
}

describe('Procesos: vehiculos (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  let hoy: string;
  const usuarioIds: string[] = [];
  const sucursalIds: string[] = [];
  const vendedorIds: string[] = [];
  const vehiculoIds: string[] = [];
  let kId: string;
  let lId: string;
  let ana: string;
  let vendedorOtra: string;
  let vendedorBaja: string;
  let general: string;
  let atadoK: string;
  let atadoL: string;
  let soloKm: string;
  let reportes: string;

  const http = () => request(app.getHttpServer());

  const usuario = async (
    nombre: string,
    sucursalId: string | null,
    permisos: string[],
    perfil = 'Almacenista',
  ): Promise<string> => {
    const login = `e2e-veh-${nombre}-${SUFIJO}`;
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
        password_hash: await app.get(PasswordService).hashear(PASSWORD),
        perfil_id: perfilId,
        sucursal_id: sucursalId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    usuarioIds.push(id);
    for (const clave of permisos) {
      const p = await db
        .selectFrom('permiso')
        .select('id')
        .where('clave', '=', clave)
        .executeTakeFirstOrThrow();
      await db
        .insertInto('usuario_permiso')
        .values({ usuario_id: id, permiso_id: p.id, habilitado: true })
        .execute();
    }
    const res = await http()
      .post('/auth/login')
      .send({ login, password: PASSWORD })
      .expect(200);
    const cookies = res.headers['set-cookie'] as unknown as string[];
    return cookies.find((c) => c.startsWith('jawa_access='))!.split(';')[0];
  };

  const sucursal = async (codigo: string): Promise<string> => {
    const { id } = await db
      .insertInto('sucursal')
      .values({ codigo, nombre: `Prueba ${codigo} ${SUFIJO}` })
      .returning('id')
      .executeTakeFirstOrThrow();
    sucursalIds.push(id);
    return id;
  };

  const vendedor = async (
    nombre: string,
    sucursalId: string,
    baja = false,
  ): Promise<string> => {
    const { id } = await db
      .insertInto('vendedor')
      .values({
        login: `e2e-veh-v${vendedorIds.length}-${SUFIJO}`,
        nombre,
        password_hash: 'x',
        sucursal_id: sucursalId,
        deleted_at: baja ? sql<Date>`now()` : null,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    vendedorIds.push(id);
    return id;
  };

  /** Un vehiculo nuevo por prueba: los km de una no afectan a otra. */
  const vehiculo = async (
    sucursalId = kId,
    activo = true,
    km: number | null = null,
  ): Promise<string> => {
    const { id } = await db
      .insertInto('vehiculo')
      .values({
        nombre: `Veh ${vehiculoIds.length} ${SUFIJO}`,
        sucursal_id: sucursalId,
        activo,
        km_inicial: km,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    vehiculoIds.push(id);
    return id;
  };

  const jornada = async (
    vehiculoId: string,
    fecha: string,
    ini: number,
    fin: number,
    vendedorId = ana,
  ): Promise<void> => {
    await db
      .insertInto('jornada')
      .values({
        vendedor_id: vendedorId,
        vehiculo_id: vehiculoId,
        sucursal_id: kId,
        fecha: sql<Date>`${fecha}::date`,
        km_inicial: ini,
        km_final: fin,
        abierta_en: sql<Date>`now()`,
        cerrada_en: sql<Date>`now()`,
      })
      .execute();
  };

  const cuerpoKm = (vehiculoId: string, extra: object = {}) => ({
    sucursal: K,
    fecha: hoy,
    vehiculoId,
    nombre: 'Brayan Chofer',
    kmInicial: 100,
    kmFinal: 150,
    ...extra,
  });

  const crearKm = async (
    vehiculoId: string,
    extra: object = {},
  ): Promise<RegistroKilometraje> =>
    (
      await http()
        .post('/procesos/kilometraje')
        .set('Cookie', atadoK)
        .send(cuerpoKm(vehiculoId, extra))
        .expect(201)
    ).body as RegistroKilometraje;

  const rechazaKm = async (body: object, texto: string): Promise<void> => {
    const r = await http()
      .post('/procesos/kilometraje')
      .set('Cookie', atadoK)
      .send(body)
      .expect(400);
    expect(String((r.body as { message: unknown }).message)).toContain(texto);
  };

  const reporte = async <T>(
    ruta: string,
    query: Record<string, string>,
  ): Promise<RespuestaReporte<T>> =>
    (
      await http()
        .get(`/reportes/informacion/${ruta}`)
        .query({ sucursal: K, ...query })
        .set('Cookie', reportes)
        .expect(200)
    ).body as RespuestaReporte<T>;

  beforeAll(async () => {
    const m: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = m.createNestApplication(OPCIONES_NEST);
    configurarApp(app);
    await iniciarEnLocal(app);
    db = app.get<Database>(DB_CONNECTION);
    hoy = (
      await sql<{ hoy: string }>`
        select to_char((now() at time zone 'America/Tijuana')::date, 'YYYY-MM-DD') as hoy
      `.execute(db)
    ).rows[0].hoy;
    kId = await sucursal(K);
    lId = await sucursal(L);
    ana = await vendedor(`Ana ${SUFIJO}`, kId);
    vendedorOtra = await vendedor('Otra', lId);
    vendedorBaja = await vendedor('Baja', kId, true);
    const ambos = ['proceso.kilometraje', 'proceso.mantenimiento'];
    general = await usuario('gen', null, [], 'Administrador General');
    atadoK = await usuario('k', kId, ambos);
    atadoL = await usuario('l', lId, ambos);
    soloKm = await usuario('solo', kId, ['proceso.kilometraje']);
    reportes = await usuario('rep', null, ['reportes.ver']);
  }, 60_000);

  afterAll(async () => {
    for (const t of [
      'kilometraje_oficina',
      'mantenimiento_vehiculo',
      'jornada',
    ] as const)
      await db.deleteFrom(t).where('sucursal_id', 'in', sucursalIds).execute();
    await db.deleteFrom('vehiculo').where('id', 'in', vehiculoIds).execute();
    await db.deleteFrom('vendedor').where('id', 'in', vendedorIds).execute();
    for (const t of ['usuario_permiso', 'sesion_refresh'] as const)
      await db.deleteFrom(t).where('usuario_id', 'in', usuarioIds).execute();
    await db.deleteFrom('usuario').where('id', 'in', usuarioIds).execute();
    await db.deleteFrom('sucursal').where('id', 'in', sucursalIds).execute();
    await app.close();
  });

  describe('kilometraje', () => {
    it('captura con nombre y con vendedor, lista, corrige y elimina', async () => {
      const v = await vehiculo();
      const a = await crearKm(v, { nombre: '  Brayan   Chofer ' });
      expect(a).toMatchObject({
        vendedor: null,
        nombre: 'Brayan Chofer',
        kmInicial: 100,
        kmFinal: 150,
        vehiculo: { id: v },
      });
      const b = await crearKm(v, {
        vendedorId: ana,
        kmInicial: 150,
        kmFinal: 160.5,
      });
      expect(b).toMatchObject({ vendedor: { id: ana }, nombre: null });
      const lista = (
        await http()
          .get('/procesos/kilometraje')
          .query({ fecha: hoy, sucursal: K })
          .set('Cookie', general)
          .expect(200)
      ).body as RegistrosDelDia<RegistroKilometraje>;
      expect(lista.hoy).toBe(hoy);
      expect(lista.nombres).toContain('Brayan Chofer');
      expect(
        lista.registros.filter((r) => r.vehiculo.id === v).map((r) => r.id),
      ).toEqual([a.id, b.id]);
      // Corregir el primero del dia: el segundo (posterior) no lo bloquea.
      const r = await http()
        .patch(`/procesos/kilometraje/${a.id}`)
        .set('Cookie', atadoK)
        .send(cuerpoKm(v, { kmInicial: 90, kmFinal: 145 }))
        .expect(200);
      expect(r.body).toMatchObject({ kmInicial: 90, kmFinal: 145 });
      await http()
        .delete(`/procesos/kilometraje/${a.id}`)
        .set('Cookie', atadoK)
        .expect(204);
      await http()
        .delete(`/procesos/kilometraje/${a.id}`)
        .set('Cookie', atadoK)
        .expect(404);
    });

    it('el inicial no baja del ultimo km final: portal, app y mismo dia', async () => {
      const v = await vehiculo();
      await crearKm(v, { fecha: restarDias(hoy, 3) });
      await rechazaKm(
        cuerpoKm(v, { kmInicial: 149.9, kmFinal: 200 }),
        'es 150 (',
      );
      await jornada(v, restarDias(hoy, 2), 150, 300);
      await rechazaKm(
        cuerpoKm(v, { kmInicial: 299, kmFinal: 400 }),
        `Ana ${SUFIJO}`,
      );
      await crearKm(v, { kmInicial: 300, kmFinal: 400 });
      await rechazaKm(
        cuerpoKm(v, { kmInicial: 399, kmFinal: 500 }),
        'no puede ser menor',
      );
      // Un dia atrasado solo se compara con lo anterior a ese dia.
      await crearKm(v, {
        fecha: restarDias(hoy, 3),
        kmInicial: 150,
        kmFinal: 150,
      });
    });

    it('corregir contra si mismo no bloquea; el anterior si', async () => {
      const v = await vehiculo();
      await crearKm(v, { fecha: restarDias(hoy, 1) });
      const r = await crearKm(v, { kmInicial: 200, kmFinal: 300 });
      await http()
        .patch(`/procesos/kilometraje/${r.id}`)
        .set('Cookie', atadoK)
        .send(cuerpoKm(v, { kmInicial: 160, kmFinal: 170 }))
        .expect(200);
      await http()
        .patch(`/procesos/kilometraje/${r.id}`)
        .set('Cookie', atadoK)
        .send(cuerpoKm(v, { kmInicial: 149, kmFinal: 170 }))
        .expect(400);
    });

    it('corregir moviendolo a otro vehiculo cuenta todo lo de ese dia', async () => {
      const v = await vehiculo();
      const otro = await vehiculo();
      const r = await crearKm(v);
      await crearKm(otro, { kmInicial: 300, kmFinal: 400 });
      await http()
        .patch(`/procesos/kilometraje/${r.id}`)
        .set('Cookie', atadoK)
        .send(cuerpoKm(otro))
        .expect(400);
    });

    it('lo eliminado no cuenta y dos capturas a la vez se serializan', async () => {
      const v = await vehiculo();
      const r = await crearKm(v, { kmInicial: 500, kmFinal: 600 });
      await http()
        .delete(`/procesos/kilometraje/${r.id}`)
        .set('Cookie', atadoK)
        .expect(204);
      const estados = await Promise.all(
        [1, 2].map(() =>
          http()
            .post('/procesos/kilometraje')
            .set('Cookie', atadoK)
            .send(cuerpoKm(v))
            .then((x) => x.status),
        ),
      );
      expect(estados.sort()).toEqual([201, 400]);
    });

    it('ultimo: registro anterior y km del alta', async () => {
      const v = await vehiculo(kId, true, 77);
      const pedir = async (extra: object = {}, cookie = atadoK) =>
        (
          await http()
            .get('/procesos/kilometraje/ultimo')
            .query({ vehiculo: v, fecha: hoy, ...extra })
            .set('Cookie', cookie)
            .expect(200)
        ).body as RespuestaUltimoKm;
      expect(await pedir()).toEqual({ ultimo: null, kmAlta: 77 });
      const r = await crearKm(v);
      expect((await pedir()).ultimo).toEqual({
        km: 150,
        fecha: hoy,
        quien: 'Brayan Chofer',
      });
      expect((await pedir({ excluir: r.id })).ultimo).toBeNull();
      await http()
        .get('/procesos/kilometraje/ultimo')
        .query({ vehiculo: v, fecha: hoy })
        .set('Cookie', atadoL)
        .expect(404);
    });

    it('validaciones', async () => {
      const v = await vehiculo();
      await rechazaKm(cuerpoKm(v, { nombre: ' ' }), 'Elige quién');
      await rechazaKm(cuerpoKm(v, { kmFinal: 99 }), 'km final');
      await rechazaKm(cuerpoKm(v, { kmInicial: 'x' }), 'kilometraje');
      await rechazaKm(
        cuerpoKm(v, { fecha: restarDias(hoy, -1) }),
        'posterior a hoy',
      );
      await rechazaKm(cuerpoKm(v, { vendedorId: vendedorOtra }), 'vendedor');
      await rechazaKm(cuerpoKm(v, { vendedorId: vendedorBaja }), 'vendedor');
      await rechazaKm(cuerpoKm(await vehiculo(lId)), 'vehículo');
      await rechazaKm(cuerpoKm(await vehiculo(kId, false)), 'vehículo');
    });

    it('un vehiculo desactivado despues se puede corregir', async () => {
      const v = await vehiculo();
      const r = await crearKm(v);
      await db
        .updateTable('vehiculo')
        .set({ activo: false })
        .where('id', '=', v)
        .execute();
      await http()
        .patch(`/procesos/kilometraje/${r.id}`)
        .set('Cookie', atadoK)
        .send(cuerpoKm(v, { kmFinal: 155 }))
        .expect(200);
    });

    it('permiso y alcance', async () => {
      const v = await vehiculo();
      const r = await crearKm(v);
      const lista = (cookie: string, sucursalPedida: string) =>
        http()
          .get('/procesos/kilometraje')
          .query({ fecha: hoy, sucursal: sucursalPedida })
          .set('Cookie', cookie);
      await lista(reportes, K).expect(403);
      await lista(atadoL, K).expect(403);
      await lista(general, 'todas').expect(400);
      await http()
        .patch(`/procesos/kilometraje/${r.id}`)
        .set('Cookie', atadoL)
        .send(cuerpoKm(v))
        .expect(404);
      await http()
        .delete(`/procesos/kilometraje/${r.id}`)
        .set('Cookie', atadoL)
        .expect(404);
      await http()
        .get('/procesos/mantenimiento')
        .query({ fecha: hoy, sucursal: K })
        .set('Cookie', soloKm)
        .expect(403);
    });
  });

  describe('mantenimiento', () => {
    it('captura, lista, corrige y elimina', async () => {
      const v = await vehiculo();
      const cuerpo = {
        sucursal: K,
        fecha: hoy,
        vehiculoId: v,
        nombre: 'Brayan Chofer',
        comentario: ' $2,500 de balatas ',
      };
      const r = (
        await http()
          .post('/procesos/mantenimiento')
          .set('Cookie', atadoK)
          .send(cuerpo)
          .expect(201)
      ).body as RegistroMantenimiento;
      expect(r.comentario).toBe('$2,500 de balatas');
      await http()
        .patch(`/procesos/mantenimiento/${r.id}`)
        .set('Cookie', atadoK)
        .send({ ...cuerpo, vendedorId: ana, comentario: 'Otra cosa' })
        .expect(200);
      // Lo que sube la app no se lista ni se corrige aqui.
      const { id: deApp } = await db
        .insertInto('mantenimiento_vehiculo')
        .values({
          sucursal_id: kId,
          fecha: sql<Date>`${hoy}::date`,
          vehiculo_id: v,
          vendedor_id: ana,
          comentario: 'De la app',
          origen: 'app',
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const lista = (
        await http()
          .get('/procesos/mantenimiento')
          .query({ fecha: hoy, sucursal: K })
          .set('Cookie', atadoK)
          .expect(200)
      ).body as RegistrosDelDia<RegistroMantenimiento>;
      expect(lista.registros.filter((x) => x.vehiculo.id === v)).toMatchObject([
        { id: r.id, comentario: 'Otra cosa', nombre: null },
      ]);
      await http()
        .delete(`/procesos/mantenimiento/${deApp}`)
        .set('Cookie', atadoK)
        .expect(404);
      await http()
        .post('/procesos/mantenimiento')
        .set('Cookie', atadoK)
        .send({ ...cuerpo, comentario: '  ' })
        .expect(400);
      await http()
        .delete(`/procesos/mantenimiento/${r.id}`)
        .set('Cookie', atadoL)
        .expect(404);
      await http()
        .delete(`/procesos/mantenimiento/${r.id}`)
        .set('Cookie', atadoK)
        .expect(204);
    });
  });

  describe('reportes', () => {
    it('kilometraje une app y portal, resumido y detallado', async () => {
      const v = await vehiculo();
      await jornada(v, restarDias(hoy, 20), 900, 1000, ana);
      await jornada(v, restarDias(hoy, 8), 1010, 1060, ana);
      await crearKm(v, {
        fecha: restarDias(hoy, 5),
        kmInicial: 1060,
        kmFinal: 1120,
      });
      const q = {
        desde: restarDias(hoy, 10),
        hasta: restarDias(hoy, 4),
        vehiculo: v,
      };
      const res = await reporte('kilometraje', { ...q, vista: 'resumido' });
      expect(res).toMatchObject({
        dias: 6,
        tope: null,
        renglones: [
          {
            sucursalCodigo: K,
            kmInicialDecimas: 10000,
            kmFinalDecimas: 11200,
            recorridosDecimas: 1200,
            promedioDiario: 20,
          },
        ],
      });
      const det = await reporte<{ usuario: string; recorridosDecimas: number }>(
        'kilometraje',
        { ...q, vista: 'detallado' },
      );
      expect(
        det.renglones.map((r) => [r.usuario, r.recorridosDecimas]),
      ).toEqual([
        ['Brayan Chofer', 600],
        [`Ana ${SUFIJO}`, 500],
      ]);
      const usuarios = async (persona: string, vista = 'detallado') =>
        (await reporte('kilometraje', { ...q, vista, persona })).renglones
          .length;
      expect(await usuarios('n:brayan chofer')).toBe(1);
      expect(await usuarios(`v:${ana}`)).toBe(1);
      expect(await usuarios(`u:${ana}`)).toBe(0);
      // El resumen no filtra por usuario: no partiria los km del vehiculo.
      expect(await usuarios('n:nadie', 'resumido')).toBe(1);
      expect(
        (
          await reporte('kilometraje', {
            ...q,
            hasta: restarDias(hoy, 9),
            vista: 'resumido',
          })
        ).renglones,
      ).toEqual([]);
    });

    it('mantenimiento une app y portal; opciones trae vehiculos y nombres', async () => {
      const v = await vehiculo(kId, false);
      for (const [quien, comentario] of [
        [{ vendedor_id: ana, origen: 'app' }, 'De la app'],
        [
          {
            nombre: 'Chuy',
            origen: 'portal',
            capturo_usuario_id: usuarioIds[0],
          },
          'Del portal',
        ],
      ] as const)
        await db
          .insertInto('mantenimiento_vehiculo')
          .values({
            sucursal_id: kId,
            fecha: sql<Date>`${hoy}::date`,
            vehiculo_id: v,
            comentario,
            ...quien,
          })
          .execute();
      const q = { desde: hoy, hasta: hoy, vehiculo: v };
      const r = await reporte<{ usuario: string; comentario: string }>(
        'mantenimiento-vehiculos',
        q,
      );
      expect(r.renglones.map((x) => [x.usuario, x.comentario])).toEqual([
        ['Chuy', 'Del portal'],
        [`Ana ${SUFIJO}`, 'De la app'],
      ]);
      expect(
        (await reporte('mantenimiento-vehiculos', { ...q, persona: 'n:CHUY' }))
          .renglones,
      ).toHaveLength(1);
      const opciones = (
        await http()
          .get('/reportes/informacion/opciones')
          .query({ sucursal: K })
          .set('Cookie', reportes)
          .expect(200)
      ).body as {
        vehiculos: { id: string; nombre: string }[];
        nombres: string[];
      };
      expect(opciones.vehiculos.find((x) => x.id === v)?.nombre).toMatch(
        / \(desactivado\)$/,
      );
      expect(opciones.nombres).toContain('Chuy');
      // Un nombre no da renglones en los reportes que no lo usan.
      expect(
        (await reporte('merma', { desde: hoy, hasta: hoy, persona: 'n:Chuy' }))
          .renglones,
      ).toEqual([]);
    });

    it('con Todas sale la sucursal de cada registro; sin permiso 403', async () => {
      const v = await vehiculo();
      await crearKm(v);
      const r = await reporte<{ sucursalCodigo: string }>('kilometraje', {
        sucursal: 'todas',
        desde: hoy,
        hasta: hoy,
        vehiculo: v,
        vista: 'detallado',
      });
      expect(r.renglones).toMatchObject([{ sucursalCodigo: K }]);
      await http()
        .get('/reportes/informacion/kilometraje')
        .query({ desde: hoy, hasta: hoy })
        .set('Cookie', atadoK)
        .expect(403);
    });
  });
});
