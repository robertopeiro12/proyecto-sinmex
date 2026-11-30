import { randomUUID } from 'node:crypto';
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
import {
  CONTRATO_ACTUAL,
  type RespuestaPull,
  type RespuestaPush,
} from './../src/modules/sincronizacion/contrato';

/**
 * Mantenimiento Vehiculos: el comentario sobre la unidad en el push y su
 * coleccion en el pull, de punta a punta. Fechas de 2018 para no cruzarse con
 * otras suites.
 */
const SUFIJO = `${Date.now()}-${process.pid}`;
const LOGIN = `e2e-mant-${SUFIJO}`;
const PASSWORD = 'contrasena-del-vendedor';
const PREFIJO = `ZZ-mant-${SUFIJO}`;
const FECHA = '2018-05-10';

describe('Mantenimiento Vehiculos en la sincronizacion (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;

  let sucursalId: string;
  let otraSucursalId: string;
  let vendedorId: string;
  let vehiculoId: string;
  let vehiculoInactivoId: string;
  let vehiculoBorradoId: string;
  let vehiculoAjenoId: string;
  let bearer: string;

  const push = async (operaciones: unknown[]) => {
    const res = await request(app.getHttpServer())
      .post('/sync/push')
      .set('Authorization', `Bearer ${bearer}`)
      .send({ contrato: CONTRATO_ACTUAL, operaciones })
      .expect(200);
    return res.body as RespuestaPush;
  };

  const comentario = (
    datos: Record<string, unknown> = {},
    sobre: Record<string, unknown> = {},
  ) => ({
    clave: randomUUID(),
    tipo: 'mantenimiento-vehiculo',
    fecha_operacion: FECHA,
    ocurrido_en: `${FECHA}T18:40:00.000Z`,
    datos: {
      vehiculo_id: vehiculoId,
      comentario: 'Le suenan las balatas',
      ...datos,
    },
    ...sobre,
  });

  const fila = (id: string) =>
    db
      .selectFrom('mantenimiento_vehiculo')
      .select([
        'id',
        'sucursal_id',
        'vehiculo_id',
        'vendedor_id',
        'comentario',
        'origen',
        'registrado_en',
      ])
      .select(sql<string>`fecha::text`.as('fecha_texto'))
      .where('id', '=', id)
      .executeTakeFirst();

  const vehiculo = async (
    nombre: string,
    extra: Record<string, unknown> = {},
  ) =>
    (
      await db
        .insertInto('vehiculo')
        .values({
          nombre: `${PREFIJO} ${nombre}`,
          sucursal_id: sucursalId,
          ...extra,
        })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication(OPCIONES_NEST);
    configurarApp(app);
    await iniciarEnLocal(app);
    db = app.get<Database>(DB_CONNECTION);

    sucursalId = (
      await db
        .selectFrom('sucursal')
        .select('id')
        .where('codigo', '=', 'TJ')
        .executeTakeFirstOrThrow()
    ).id;
    otraSucursalId = (
      await db
        .selectFrom('sucursal')
        .select('id')
        .where('codigo', '=', 'MX')
        .executeTakeFirstOrThrow()
    ).id;
    vendedorId = (
      await db
        .insertInto('vendedor')
        .values({
          login: LOGIN,
          nombre: 'Vendedor de mantenimiento',
          password_hash: await new PasswordService().hashear(PASSWORD),
          sucursal_id: sucursalId,
        })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
    vehiculoId = await vehiculo('Nissan');
    vehiculoInactivoId = await vehiculo('Inactivo', { activo: false });
    vehiculoBorradoId = await vehiculo('Borrado', { deleted_at: new Date() });
    vehiculoAjenoId = await vehiculo('Ajeno', { sucursal_id: otraSucursalId });

    const login = await request(app.getHttpServer())
      .post('/auth/app/login')
      .send({ login: LOGIN, password: PASSWORD })
      .expect(200);
    bearer = (login.body as { tokenAcceso: string }).tokenAcceso;
  });

  afterAll(async () => {
    const vehiculos = await db
      .selectFrom('vehiculo')
      .select('id')
      .where('nombre', 'like', `${PREFIJO}%`)
      .execute();
    const ids = vehiculos.map((v) => v.id);
    if (ids.length > 0) {
      await db
        .deleteFrom('mantenimiento_vehiculo')
        .where('vehiculo_id', 'in', ids)
        .execute();
    }
    await db
      .deleteFrom('sync_operacion')
      .where('vendedor_id', '=', vendedorId)
      .execute();
    await db
      .deleteFrom('sesion_vendedor')
      .where('vendedor_id', '=', vendedorId)
      .execute();
    if (ids.length > 0)
      await db.deleteFrom('vehiculo').where('id', 'in', ids).execute();
    await db.deleteFrom('vendedor').where('id', '=', vendedorId).execute();
    await app.close();
  });

  describe('push', () => {
    it('entra con la clave como id, el dia del sobre y el comentario recortado', async () => {
      const op = comentario({ comentario: '  Le suenan las balatas  ' });
      const r = (await push([op])).resultados[0];
      expect(r.estado).toBe('aplicada');
      const f = await fila(op.clave);
      expect(f).toMatchObject({
        sucursal_id: sucursalId,
        vehiculo_id: vehiculoId,
        vendedor_id: vendedorId,
        comentario: 'Le suenan las balatas',
        origen: 'app',
        fecha_texto: FECHA,
      });
      expect(f?.registrado_en.toISOString()).toBe(`${FECHA}T18:40:00.000Z`);
    });

    it('el reenvio es duplicada y no repite la fila', async () => {
      const op = comentario();
      expect((await push([op])).resultados[0].estado).toBe('aplicada');
      expect((await push([op])).resultados[0].estado).toBe('duplicada');
      const filas = await db
        .selectFrom('mantenimiento_vehiculo')
        .select('id')
        .where('id', '=', op.clave)
        .execute();
      expect(filas).toHaveLength(1);
    });

    it('un id ocupado por otra fila es mantenimiento-id-ocupado', async () => {
      const id = randomUUID();
      await db
        .insertInto('mantenimiento_vehiculo')
        .values({
          id,
          sucursal_id: sucursalId,
          vehiculo_id: vehiculoId,
          vendedor_id: vendedorId,
          fecha: FECHA,
          comentario: 'sembrado',
          origen: 'app',
          registrado_en: new Date(),
        })
        .execute();
      const r = (await push([comentario({}, { clave: id })])).resultados[0];
      expect(r).toMatchObject({
        estado: 'rechazada',
        codigo: 'mantenimiento-id-ocupado',
      });
    });

    it.each([
      ['de otra sucursal', () => vehiculoAjenoId],
      ['dado de baja', () => vehiculoBorradoId],
    ])('un vehiculo %s es vehiculo-inexistente', async (_, id) => {
      const op = comentario({ vehiculo_id: id() });
      const r = (await push([op])).resultados[0];
      expect(r).toMatchObject({
        estado: 'rechazada',
        codigo: 'vehiculo-inexistente',
      });
      expect(await fila(op.clave)).toBeUndefined();
    });

    it('un vehiculo desactivado si entra', async () => {
      const op = comentario({ vehiculo_id: vehiculoInactivoId });
      expect((await push([op])).resultados[0].estado).toBe('aplicada');
    });

    it.each([['x'.repeat(501)], ['    ']])(
      'un comentario invalido es datos-invalidos',
      async (texto) => {
        const op = comentario({ comentario: texto });
        const r = (await push([op])).resultados[0];
        expect(r).toMatchObject({
          estado: 'rechazada',
          codigo: 'datos-invalidos',
        });
        expect(await fila(op.clave)).toBeUndefined();
      },
    );

    it('uno de exactamente 500 caracteres entra', async () => {
      const op = comentario({ comentario: 'x'.repeat(500) });
      expect((await push([op])).resultados[0].estado).toBe('aplicada');
    });
  });
  describe('pull', () => {
    let vehiculoPullId: string;
    let usuarioId: string;

    const pull = async (desde?: string) => {
      const q = desde ? `&desde=${encodeURIComponent(desde)}` : '';
      const res = await request(app.getHttpServer())
        .get(`/sync/pull?contrato=${CONTRATO_ACTUAL}${q}`)
        .set('Authorization', `Bearer ${bearer}`)
        .expect(200);
      return res.body as RespuestaPull;
    };

    const sembrar = (
      vehiculo: string,
      dia: number,
      extra: Record<string, unknown> = {},
    ) =>
      db
        .insertInto('mantenimiento_vehiculo')
        .values({
          sucursal_id: sucursalId,
          vehiculo_id: vehiculo,
          vendedor_id: vendedorId,
          fecha: `2018-06-${String(dia).padStart(2, '0')}`,
          comentario: `dia ${dia}`,
          origen: 'app',
          registrado_en: new Date(
            `2018-06-${String(dia).padStart(2, '0')}T18:00:00.000Z`,
          ),
          ...extra,
        })
        .execute();

    beforeAll(async () => {
      vehiculoPullId = await vehiculo('Pull');
      const perfil = await db
        .selectFrom('perfil')
        .select('id')
        .executeTakeFirstOrThrow();
      usuarioId = (
        await db
          .insertInto('usuario')
          .values({
            login: `${PREFIJO}-oficina`,
            nombre: 'Oficina de prueba',
            password_hash: 'x',
            perfil_id: perfil.id,
            sucursal_id: null,
          })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
      for (let dia = 1; dia <= 12; dia++) await sembrar(vehiculoPullId, dia);
      // Borrado: el mas nuevo, no debe salir.
      await sembrar(vehiculoPullId, 20, { deleted_at: new Date() });
      // Del portal: sale con el nombre del usuario.
      await sembrar(vehiculoPullId, 15, {
        vendedor_id: null,
        capturo_usuario_id: usuarioId,
        origen: 'portal',
      });
      // De un vehiculo de otra sucursal: no debe salir.
      await sembrar(vehiculoAjenoId, 13, { sucursal_id: otraSucursalId });
    });

    afterAll(async () => {
      await db
        .deleteFrom('mantenimiento_vehiculo')
        .where('capturo_usuario_id', '=', usuarioId)
        .execute();
      await db.deleteFrom('usuario').where('id', '=', usuarioId).execute();
    });

    it.each([
      ['completo', undefined],
      ['incremental', '2030-01-01T00:00:00.000Z'],
    ])(
      'trae los 10 mas recientes del vehiculo, sin borrados ni de otra sucursal (%s)',
      async (_, desde) => {
        const r = await pull(desde);
        const delVehiculo = r.mantenimientos_vehiculo.filter(
          (m) => m.vehiculo_id === vehiculoPullId,
        );
        expect(delVehiculo.map((m) => m.comentario)).toEqual([
          'dia 15',
          'dia 12',
          'dia 11',
          'dia 10',
          'dia 9',
          'dia 8',
          'dia 7',
          'dia 6',
          'dia 5',
          'dia 4',
        ]);
        expect(delVehiculo[0]).toMatchObject({
          fecha: '2018-06-15',
          autor: 'Oficina de prueba',
        });
        expect(delVehiculo[1]).toMatchObject({
          fecha: '2018-06-12',
          autor: 'Vendedor de mantenimiento',
          registrado_en: '2018-06-12T18:00:00.000Z',
        });
        expect(
          r.mantenimientos_vehiculo.some(
            (m) => m.vehiculo_id === vehiculoAjenoId,
          ),
        ).toBe(false);
      },
    );
  });
});
