import { randomUUID } from 'node:crypto';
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
import { sql } from 'kysely';
import { ReportesOperacionRepository } from './../src/modules/estadisticas/reportes-operacion.repository';

/** Reportes Prospectos y Clientes de Informacion. Sucursales RS y RT. */
const SUFIJO = `${Date.now()}-${process.pid}`;
const PASSWORD = 'contrasena-de-prueba';
const RS = 'VG'; // despues de TJ: otras pruebas toman las primeras por codigo
const RT = 'VH'; // despues de TJ: otras pruebas toman las primeras por codigo
const DESDE = '2019-06-01';
const HASTA = '2019-06-30';

interface Resp {
  desde: string;
  hasta: string;
  renglones: Record<string, unknown>[];
  tope: number | null;
}

describe('Prospectos y Clientes de Informacion (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  const usuarioIds: string[] = [];
  const clienteIds: string[] = [];
  let idRs: string;
  let idRt: string;
  let adminId: string;
  let cookieGeneral: string;
  let cookieRs: string;
  let cookieSinPermiso: string;
  let juan: string;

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

  const crearUsuario = async (
    login: string,
    perfil: string,
    sucursalId: string | null,
  ): Promise<string> => {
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
        sucursal_id: sucursalId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    usuarioIds.push(id);
    return id;
  };

  const sembrar = async (c: {
    nombre: string;
    tipo: 'cliente' | 'prospecto';
    creado: string;
    alta?: string;
    usuarioAlta?: string;
    sucursalId?: string;
    domicilio?: string | null;
    lat?: string;
    lng?: string;
    operacion?: string; // ISO: la app lo capturo en ese momento
    baja?: boolean;
  }): Promise<string> => {
    const lista = await db
      .selectFrom('lista_precio')
      .select('id')
      .where('nombre', '=', 'Lista 1')
      .executeTakeFirstOrThrow();
    const { id } = await db
      .insertInto('cliente')
      .values({
        nombre: `${c.nombre} ${SUFIJO}`,
        domicilio: c.domicilio === undefined ? 'Calle 1' : c.domicilio,
        telefono: '6640000000',
        encargado: 'Enc',
        comentarios: `Com ${c.nombre}`,
        factura: c.nombre === 'Directo',
        plazo_credito_dias: c.nombre === 'Directo' ? 15 : null,
        lat: c.lat ?? null,
        lng: c.lng ?? null,
        ubicacion_origen: c.lat ? 'manual' : null,
        tipo: c.tipo,
        lista_precio_id: lista.id,
        sucursal_id: c.sucursalId ?? idRs,
        created_at: new Date(c.creado),
        alta_cliente_en: c.alta ? new Date(c.alta) : null,
        alta_cliente_usuario_id: c.usuarioAlta ?? null,
        deleted_at: c.baja ? new Date() : null,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    clienteIds.push(id);
    if (c.operacion)
      await db
        .insertInto('sync_operacion')
        .values({
          tipo: 'prospecto',
          entidad_tabla: 'cliente',
          entidad_id: id,
          vendedor_id: juan,
          sucursal_id: c.sucursalId ?? idRs,
          contrato: 1,
          clave_idempotencia: randomUUID(),
          datos: '{}',
          fecha_operacion: c.operacion.slice(0, 10),
          ocurrido_en: new Date(c.operacion),
        })
        .execute();
    return id;
  };

  const pedir = (cookie: string, ruta: string, q: Record<string, string>) =>
    request(app.getHttpServer())
      .get(
        `/reportes/informacion/${ruta}?${new URLSearchParams({ desde: DESDE, hasta: HASTA, ...q }).toString()}`,
      )
      .set('Cookie', cookie);
  const leer = async (ruta: string, q: Record<string, string> = {}) =>
    (await pedir(cookieGeneral, ruta, { sucursal: RS, ...q }).expect(200))
      .body as Resp;
  const nombre = (x: string) => `${x} ${SUFIJO}`;
  const por = (r: Resp, x: string) =>
    r.renglones.find((f) => f.nombre === nombre(x) || f.cliente === nombre(x));

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication(OPCIONES_NEST);
    configurarApp(app);
    await iniciarEnLocal(app);
    db = app.get<Database>(DB_CONNECTION);

    const sucursal = async (codigo: string, nom: string) =>
      (
        await db
          .insertInto('sucursal')
          .values({ codigo, nombre: nom })
          .onConflict((oc) =>
            oc.column('codigo').doUpdateSet({ deleted_at: null, nombre: nom }),
          )
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
    idRs = await sucursal(RS, 'Prueba VG');
    idRt = await sucursal(RT, 'Prueba VH');

    adminId = await crearUsuario(
      `e2e-rci-gen-${SUFIJO}`,
      'Administrador General',
      null,
    );
    await crearUsuario(`e2e-rci-rs-${SUFIJO}`, 'Administrador General', idRs);
    await crearUsuario(
      `e2e-rci-sin-${SUFIJO}`,
      'Auxiliar Administrativo',
      null,
    );
    cookieGeneral = await iniciarSesion(`e2e-rci-gen-${SUFIJO}`);
    cookieRs = await iniciarSesion(`e2e-rci-rs-${SUFIJO}`);
    cookieSinPermiso = await iniciarSesion(`e2e-rci-sin-${SUFIJO}`);

    juan = (
      await db
        .insertInto('vendedor')
        .values({
          login: `e2e-rci-v-${SUFIJO}`,
          nombre: `Juan ${SUFIJO}`,
          password_hash: 'x',
          sucursal_id: idRs,
        })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;

    // Prospecto de la app (sigue prospecto): fecha de la operacion.
    await sembrar({
      nombre: 'DeApp',
      tipo: 'prospecto',
      creado: '2019-06-05T20:00:00Z',
      operacion: '2019-06-05T19:00:00Z',
    });
    // Prospecto del portal: '—', fecha de created_at; dado de baja sigue saliendo.
    await sembrar({
      nombre: 'DePortal',
      tipo: 'prospecto',
      creado: '2019-06-07T20:00:00Z',
      baja: true,
    });
    // Cliente directo: no es prospecto.
    await sembrar({
      nombre: 'Directo',
      tipo: 'cliente',
      creado: '2019-06-10T20:00:00Z',
      alta: '2019-06-10T20:00:00Z',
      usuarioAlta: adminId,
      domicilio: '  ',
      lat: '32.5',
      lng: '-117.01',
    });
    // Convertido de la app: prospecto el 2, cliente el 12.
    await sembrar({
      nombre: 'ConvApp',
      tipo: 'cliente',
      creado: '2019-06-02T20:00:00Z',
      alta: '2019-06-12T20:00:00Z',
      usuarioAlta: adminId,
      operacion: '2019-06-02T19:00:00Z',
    });
    // Convertido del portal: prospecto el 3 (created_at), cliente el 15.
    await sembrar({
      nombre: 'ConvPortal',
      tipo: 'cliente',
      creado: '2019-06-03T20:00:00Z',
      alta: '2019-06-15T20:00:00Z',
      usuarioAlta: adminId,
      lat: '32.5',
      lng: '-117.01',
    });
    // Cliente sin alta guardada (anterior a T-51): usa created_at.
    await sembrar({
      nombre: 'Viejo',
      tipo: 'cliente',
      creado: '2019-06-20T20:00:00Z',
    });
    // Cliente dado de baja despues: es historia, sigue saliendo.
    await sembrar({
      nombre: 'BajaCli',
      tipo: 'cliente',
      creado: '2019-06-08T20:00:00Z',
      alta: '2019-06-08T20:00:00Z',
      baja: true,
    });
    // Otra sucursal.
    await sembrar({
      nombre: 'DeRt',
      tipo: 'prospecto',
      creado: '2019-06-05T20:00:00Z',
      sucursalId: idRt,
    });
  });

  afterAll(async () => {
    await db
      .deleteFrom('sync_operacion')
      .where('entidad_id', 'in', clienteIds)
      .execute();
    await db.deleteFrom('cliente').where('id', 'in', clienteIds).execute();
    await db.deleteFrom('vendedor').where('id', '=', juan).execute();
    await db
      .deleteFrom('sesion_refresh')
      .where('usuario_id', 'in', usuarioIds)
      .execute();
    await db.deleteFrom('usuario').where('id', 'in', usuarioIds).execute();
    await db.deleteFrom('sucursal').where('codigo', 'in', [RS, RT]).execute();
    await app.close();
  });

  it.each(['prospectos', 'clientes'])(
    '%s: sin permiso 403; atado a otra sucursal 403; fecha futura 400',
    async (ruta) => {
      await pedir(cookieSinPermiso, ruta, {}).expect(403);
      await pedir(cookieRs, ruta, { sucursal: RT }).expect(403);
      await pedir(cookieRs, ruta, { sucursal: RS }).expect(200);
      await pedir(cookieGeneral, ruta, { hasta: '2999-01-01' }).expect(400);
    },
  );

  describe('prospectos', () => {
    it('app con su vendedor y fecha; portal con guion; directos fuera', async () => {
      const r = await leer('prospectos');
      expect(por(r, 'DeApp')).toMatchObject({
        fecha: '2019-06-05',
        sucursalCodigo: RS,
        usuario: `Juan ${SUFIJO}`,
        encargado: 'Enc',
        telefono: '6640000000',
        comentario: 'Com DeApp',
      });
      expect(por(r, 'DePortal')).toMatchObject({
        fecha: '2019-06-07',
        usuario: '—',
        dadoDeBaja: true,
      });
      expect(por(r, 'DeApp')).toMatchObject({ dadoDeBaja: false });
      expect(por(r, 'Directo')).toBeUndefined();
      expect(por(r, 'Viejo')).toBeUndefined();
      expect(por(r, 'DeRt')).toBeUndefined();
      expect(r.tope).toBeNull();
    });

    it('un convertido sigue saliendo el dia que fue prospecto', async () => {
      const r = await leer('prospectos');
      expect(por(r, 'ConvApp')).toMatchObject({
        fecha: '2019-06-02',
        usuario: `Juan ${SUFIJO}`,
      });
      expect(por(r, 'ConvPortal')).toMatchObject({
        fecha: '2019-06-03',
        usuario: '—',
      });
    });

    it('persona vendedor filtra; persona usuario no da renglones', async () => {
      const v = await leer('prospectos', { persona: `v:${juan}` });
      expect(v.renglones.map((f) => f.nombre).sort()).toEqual(
        [nombre('ConvApp'), nombre('DeApp')].sort(),
      );
      const u = await leer('prospectos', { persona: `u:${adminId}` });
      expect(u.renglones).toEqual([]);
    });

    it('lee sync_operacion una sola vez, no una vez por cliente', async () => {
      const repo = app.get(ReportesOperacionRepository);
      const consulta = repo.consultaProspectos({
        desde: DESDE,
        hasta: HASTA,
        sucursalCodigo: null,
        vendedor: null,
        persona: null,
        clienteId: null,
        presentaciones: null,
        productos: null,
        causas: null,
        excel: false,
      });
      const plan = await sql<{ 'QUERY PLAN': unknown }>`
        explain (analyze, format json) ${consulta}`.execute(db);
      type Nodo = {
        'Relation Name'?: string;
        'Actual Loops'?: number;
        Plans?: Nodo[];
      };
      const raiz = (plan.rows[0]['QUERY PLAN'] as { Plan: Nodo }[])[0].Plan;
      const recorridos: number[] = [];
      const visitar = (n: Nodo) => {
        if (n['Relation Name'] === 'sync_operacion')
          recorridos.push(n['Actual Loops'] ?? 0);
        (n.Plans ?? []).forEach(visitar);
      };
      visitar(raiz);
      // Hay varios clientes sembrados: un lateral por cliente daria loops > 1.
      expect(recorridos).toEqual([1]);
    });

    it('el rango se aplica a la fecha del prospecto', async () => {
      const r = await leer('prospectos', { desde: '2019-06-04' });
      expect(por(r, 'DeApp')).toBeDefined();
      expect(por(r, 'ConvApp')).toBeUndefined();
    });
  });

  describe('clientes', () => {
    it('fecha y usuario de alta como cliente; mapa solo sin domicilio', async () => {
      const r = await leer('clientes');
      expect(por(r, 'Directo')).toMatchObject({
        fecha: '2019-06-10',
        sucursalCodigo: RS,
        usuario: `e2e-rci-gen-${SUFIJO}`,
        encargado: 'Enc',
        telefono: '6640000000',
        factura: true,
        diasCredito: 15,
        domicilio: null,
        mapa: 'https://www.google.com/maps?q=32.5,-117.01',
        comentario: 'Com Directo',
      });
      expect(por(r, 'ConvApp')).toMatchObject({
        fecha: '2019-06-12',
        usuario: `e2e-rci-gen-${SUFIJO}`,
        domicilio: 'Calle 1',
        mapa: null,
      });
      // Con domicilio y coordenada: el mapa no sale.
      expect(por(r, 'ConvPortal')).toMatchObject({
        fecha: '2019-06-15',
        mapa: null,
      });
      expect(por(r, 'Viejo')).toMatchObject({
        fecha: '2019-06-20',
        usuario: null,
        factura: false,
        diasCredito: null,
      });
      expect(por(r, 'DeApp')).toBeUndefined();
      expect(por(r, 'DePortal')).toBeUndefined();
      expect(por(r, 'DeRt')).toBeUndefined();
    });

    it('un cliente dado de baja sigue saliendo, marcado', async () => {
      const r = await leer('clientes');
      expect(por(r, 'BajaCli')).toMatchObject({
        fecha: '2019-06-08',
        dadoDeBaja: true,
      });
      expect(por(r, 'Directo')).toMatchObject({ dadoDeBaja: false });
    });

    it('persona usuario filtra por quien lo dio de alta; vendedor no da renglones', async () => {
      const u = await leer('clientes', { persona: `u:${adminId}` });
      expect(u.renglones.map((f) => f.cliente).sort()).toEqual(
        [nombre('ConvApp'), nombre('ConvPortal'), nombre('Directo')].sort(),
      );
      const v = await leer('clientes', { persona: `v:${juan}` });
      expect(v.renglones).toEqual([]);
    });
  });
});
