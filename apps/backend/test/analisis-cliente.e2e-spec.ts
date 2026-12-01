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
import type { AnalisisCliente } from './../src/modules/estadisticas/reglas-analisis-cliente';

/**
 * Informacion -> Analisis de Cliente, de punta a punta. Sucursales XC y XD de
 * esta corrida; fechas de 2025 (nada de otras pruebas). Todo se limpia por id.
 */
const SUFIJO = `${Date.now()}-${process.pid}`;
const PASSWORD = 'contrasena-de-prueba';

describe('Analisis de Cliente (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  const usuarioIds: string[] = [];
  const sucursalIds: string[] = [];
  const clienteIds: string[] = [];
  const vendedorIds: string[] = [];
  let productoId: string;
  let listaId: string;
  let kId: string;
  let litro: string;
  let litroLt: string;
  let chica: string;
  let sinPrecio: string;
  let ana: string;
  let beto: string;
  let generalId: string;
  let cookie: string;
  let cookieK: string;
  let cookieL: string;
  let cookieSin: string;
  let folios = 0;

  const http = () => request(app.getHttpServer());

  const usuario = async (
    nombre: string,
    sucursalId: string | null,
    conPermiso: boolean,
  ): Promise<{ id: string; cookie: string }> => {
    const login = `e2e-ana-${nombre}-${SUFIJO}`;
    const { id: perfil_id } = await db
      .selectFrom('perfil')
      .select('id')
      .where('nombre', '=', 'Almacenista')
      .executeTakeFirstOrThrow();
    const { id } = await db
      .insertInto('usuario')
      .values({
        login,
        nombre: login,
        password_hash: await app.get(PasswordService).hashear(PASSWORD),
        perfil_id,
        sucursal_id: sucursalId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    usuarioIds.push(id);
    if (conPermiso) {
      const p = await db
        .selectFrom('permiso')
        .select('id')
        .where('clave', '=', 'analisis_cliente.ver')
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
    return {
      id,
      cookie: cookies.find((c) => c.startsWith('jawa_access='))!.split(';')[0],
    };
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

  const vendedor = async (): Promise<string> => {
    const { id } = await db
      .insertInto('vendedor')
      .values({
        login: `e2e-ana-v${vendedorIds.length}-${SUFIJO}`,
        nombre: `V${vendedorIds.length}`,
        password_hash: 'x',
        sucursal_id: kId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    vendedorIds.push(id);
    return id;
  };

  const cliente = async (
    extra: { tipo?: 'cliente' | 'prospecto'; baja?: boolean } = {},
  ): Promise<string> => {
    const tipo = extra.tipo ?? 'cliente';
    const { id } = await db
      .insertInto('cliente')
      .values({
        nombre: `Cliente ana ${clienteIds.length} ${SUFIJO}`,
        domicilio: 'Calle 1',
        telefono: '6640000000',
        tipo,
        lista_precio_id: tipo === 'cliente' ? listaId : null,
        plazo_credito_dias: 7,
        sucursal_id: kId,
        deleted_at: extra.baja ? sql<Date>`now()` : null,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    clienteIds.push(id);
    return id;
  };

  const presentacion = async (volumen: string): Promise<string> =>
    (
      await db
        .insertInto('presentacion')
        .values({ producto_id: productoId, volumen })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;

  const venta = async (
    clienteId: string,
    fecha: string,
    lineas: { p: string; piezas: number; precio?: number; promo?: number }[],
    extra: {
      credito?: boolean;
      baja?: boolean;
      status?: string;
      abono?: { monto: string; fecha: string };
    } = {},
  ): Promise<string> => {
    const total = lineas.reduce((s, l) => s + l.piezas * (l.precio ?? 10), 0);
    const { id } = await db
      .insertInto('venta_nota')
      .values({
        folio: `AN${String(++folios).padStart(3, '0')}${SUFIJO}`.slice(0, 30),
        fecha,
        cliente_id: clienteId,
        vendedor_id: null,
        monto_total: total.toFixed(2),
        contado_credito: extra.credito ? 'credito' : 'contado',
        semana: 20,
        mes: 5,
        status: (extra.status ?? 'pendiente') as 'pendiente',
        sucursal_id: kId,
        origen: 'portal',
        capturo_usuario_id: generalId,
        deleted_at: extra.baja ? new Date() : null,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    for (const l of lineas)
      await db
        .insertInto('venta_nota_detalle')
        .values({
          venta_nota_id: id,
          presentacion_id: l.p,
          cantidad: l.piezas,
          cantidad_promocion: l.promo ?? 0,
          precio: (l.precio ?? 10).toFixed(2),
        })
        .execute();
    return id;
  };

  const ruta = async (
    clienteId: string,
    fecha: string,
    vendedorId = ana,
    baja = false,
  ): Promise<void> => {
    await db
      .insertInto('ruta')
      .values({
        cliente_id: clienteId,
        vendedor_id: vendedorId,
        fecha,
        orden: 1,
        tipo: 'diaria',
        deleted_at: baja ? sql<Date>`now()` : null,
      })
      .execute();
  };

  const analisis = async (
    clienteId: string,
    desde = '2025-05-01',
    hasta = '2025-05-31',
    c = cookie,
  ): Promise<AnalisisCliente> =>
    (
      await http()
        .get('/analisis-cliente')
        .query({ cliente: clienteId, desde, hasta })
        .set('Cookie', c)
        .expect(200)
    ).body as AnalisisCliente;

  beforeAll(async () => {
    const m: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = m.createNestApplication(OPCIONES_NEST);
    configurarApp(app);
    await iniciarEnLocal(app);
    db = app.get<Database>(DB_CONNECTION);
    kId = await sucursal('XC');
    const lId = await sucursal('XD');
    listaId = (
      await db
        .selectFrom('lista_precio')
        .select('id')
        .where('nombre', '=', 'Lista 1')
        .executeTakeFirstOrThrow()
    ).id;
    productoId = (
      await db
        .insertInto('producto')
        .values({ nombre: `ZZ-ana-${SUFIJO}`, activo: true })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
    litro = await presentacion('1 L');
    litroLt = await presentacion('1 Lt');
    chica = await presentacion('355 ml');
    sinPrecio = await presentacion('500 ml');
    for (const [p, precio, desde] of [
      [litro, '10.00', '2025-01-01'],
      [litro, '12.00', '2025-05-15'],
      [chica, '5.00', '2025-01-01'],
    ] as const)
      await db
        .insertInto('precio')
        .values({
          presentacion_id: p,
          lista_precio_id: listaId,
          sucursal_id: kId,
          precio,
          vigente_desde: desde,
        })
        .execute();
    ana = await vendedor();
    beto = await vendedor();
    const general = await usuario('gen', null, true);
    generalId = general.id;
    cookie = general.cookie;
    cookieK = (await usuario('k', kId, true)).cookie;
    cookieL = (await usuario('l', lId, true)).cookie;
    cookieSin = (await usuario('sin', null, false)).cookie;
  }, 60_000);

  afterAll(async () => {
    const ventas = db
      .selectFrom('venta_nota')
      .select('id')
      .where('sucursal_id', 'in', sucursalIds);
    await db
      .deleteFrom('cobranza_abono')
      .where('venta_nota_id', 'in', ventas)
      .execute();
    await db
      .deleteFrom('venta_nota_detalle')
      .where('venta_nota_id', 'in', ventas)
      .execute();
    await db
      .deleteFrom('venta_nota')
      .where('sucursal_id', 'in', sucursalIds)
      .execute();
    await db
      .deleteFrom('movimiento_inventario_linea')
      .where(
        'movimiento_id',
        'in',
        db
          .selectFrom('movimiento_inventario')
          .select('id')
          .where('sucursal_id', 'in', sucursalIds),
      )
      .execute();
    await db
      .deleteFrom('movimiento_inventario')
      .where('sucursal_id', 'in', sucursalIds)
      .execute();
    await db
      .deleteFrom('proceso_oficina_linea')
      .where(
        'proceso_id',
        'in',
        db
          .selectFrom('proceso_oficina')
          .select('id')
          .where('sucursal_id', 'in', sucursalIds),
      )
      .execute();
    await db
      .deleteFrom('proceso_oficina')
      .where('sucursal_id', 'in', sucursalIds)
      .execute();
    await db.deleteFrom('ruta').where('cliente_id', 'in', clienteIds).execute();
    await db
      .deleteFrom('cliente_precio')
      .where('cliente_id', 'in', clienteIds)
      .execute();
    await db
      .deleteFrom('precio')
      .where('sucursal_id', 'in', sucursalIds)
      .execute();
    await db.deleteFrom('cliente').where('id', 'in', clienteIds).execute();
    await db
      .deleteFrom('presentacion')
      .where('producto_id', '=', productoId)
      .execute();
    await db.deleteFrom('producto').where('id', '=', productoId).execute();
    await db.deleteFrom('vendedor').where('id', 'in', vendedorIds).execute();
    for (const t of ['usuario_permiso', 'sesion_refresh'] as const)
      await db.deleteFrom(t).where('usuario_id', 'in', usuarioIds).execute();
    await db.deleteFrom('usuario').where('id', 'in', usuarioIds).execute();
    await db.deleteFrom('sucursal').where('id', 'in', sucursalIds).execute();
    await app.close();
  });

  it('ventas por tamaño, eficiencia 4 de 5 y promedios', async () => {
    const c = await cliente();
    for (const dia of ['05', '12', '19', '26']) await ruta(c, `2025-05-${dia}`);
    await ruta(c, '2025-05-05', beto); // dos vendedores el mismo dia: una visita
    await ruta(c, '2025-05-27', ana, true); // quitada: no es visita
    await ruta(c, '2025-06-02'); // fuera de rango
    await venta(c, '2025-05-05', [
      { p: litro, piezas: 10 },
      { p: litroLt, piezas: 2 },
    ]);
    await venta(c, '2025-05-05', [{ p: chica, piezas: 8, precio: 5 }]); // misma compra
    await venta(c, '2025-05-15', [{ p: litro, piezas: 4 }]); // portal, fuera de ruta
    await venta(c, '2025-05-19', [{ p: litro, piezas: 4 }]);
    await venta(c, '2025-05-26', [{ p: litro, piezas: 4 }]);
    await venta(c, '2025-05-26', [{ p: litro, piezas: 99 }], { baja: true });
    await venta(c, '2025-06-02', [{ p: litro, piezas: 99 }]);
    const a = await analisis(c);
    expect(a).toMatchObject({
      cliente: { id: c, sucursalCodigo: 'XC', diasCredito: 7 },
      visitas: 5,
      compras: 4,
      eficiencia: 80,
      promedioImporteCentavos: 7000,
      total: { piezas: 32, importeCentavos: 28000 },
    });
    expect(
      a.tamanos.map((t) => [t.volumen, t.piezas, t.promedioPiezas]),
    ).toEqual([
      ['355 ml', 8, 2],
      ['1 L', 24, 6],
    ]);
    expect(a.tamanos[1].productos).toHaveLength(1);
  });

  it('merma: solo la recibida de ese cliente, de la app y de Procesos', async () => {
    const c = await cliente();
    const otro = await cliente();
    await venta(c, '2025-05-05', [{ p: litro, piezas: 100 }]);
    const mov = async (clienteId: string | null, tipo: string) => {
      const { id } = await db
        .insertInto('movimiento_inventario')
        .values({
          id: sql<string>`gen_random_uuid()`,
          vendedor_id: ana,
          sucursal_id: kId,
          cliente_id: clienteId,
          tipo: tipo as 'merma_cliente',
          fecha: sql<Date>`'2025-05-06'::date`,
          registrado_en: sql<Date>`now()`,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      for (const sentido of ['recibido', 'entregado'] as const)
        await db
          .insertInto('movimiento_inventario_linea')
          .values({
            movimiento_id: id,
            presentacion_id: litro,
            sentido,
            piezas: 3,
          })
          .execute();
    };
    await mov(c, 'merma_cliente');
    await mov(otro, 'merma_cliente');
    await mov(c, 'cambio');
    const { id: po } = await db
      .insertInto('proceso_oficina')
      .values({
        tipo: 'merma',
        merma_de: 'cliente',
        sucursal_id: kId,
        fecha: sql<Date>`'2025-05-07'::date`,
        cliente_id: c,
        capturo_usuario_id: generalId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    for (const sentido of ['recibido', 'entregado'] as const)
      await db
        .insertInto('proceso_oficina_linea')
        .values({ proceso_id: po, presentacion_id: litro, sentido, piezas: 2 })
        .execute();
    const a = await analisis(c);
    expect(a.tamanos).toMatchObject([
      { volumen: '1 L', piezas: 100, merma: 5, porcentajeMerma: 5 },
    ]);
  });

  it('promoción al precio del cliente en la fecha del regalo; sin precio se avisa', async () => {
    const c = await cliente();
    await db
      .insertInto('cliente_precio')
      .values({
        cliente_id: c,
        presentacion_id: chica,
        precio: '4.50',
        vigente_desde: '2025-05-10',
      })
      .execute();
    // Solo regaladas: no es compra.
    await venta(c, '2025-05-05', [
      { p: litro, piezas: 0, promo: 2 },
      { p: chica, piezas: 0, promo: 1 },
      { p: sinPrecio, piezas: 0, promo: 7 },
    ]);
    const { id: po } = await db
      .insertInto('proceso_oficina')
      .values({
        tipo: 'promocion',
        sucursal_id: kId,
        fecha: sql<Date>`'2025-05-20'::date`,
        cliente_id: c,
        capturo_usuario_id: generalId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    for (const p of [litro, chica])
      await db
        .insertInto('proceso_oficina_linea')
        .values({
          proceso_id: po,
          presentacion_id: p,
          sentido: 'entregado',
          piezas: 1,
        })
        .execute();
    // Vendida y regalada en la misma linea: vale el precio de la nota.
    const otro = await cliente();
    await venta(otro, '2025-05-05', [
      { p: litro, piezas: 1, precio: 9, promo: 2 },
      { p: sinPrecio, piezas: 1, precio: 3, promo: 1 },
    ]);
    expect(await analisis(otro)).toMatchObject({
      promocionSinPrecio: 0,
      total: { promocion: 3, importePromocionCentavos: 1800 + 300 },
    });
    const a = await analisis(c);
    expect(a.compras).toBe(0);
    expect(a.eficiencia).toBeNull();
    expect(a.promocionSinPrecio).toBe(7);
    expect(
      Object.fromEntries(
        a.tamanos.map((t) => [
          t.volumen,
          [t.promocion, t.importePromocionCentavos],
        ]),
      ),
    ).toEqual({
      '355 ml': [2, 500 + 450],
      '500 ml': [7, 0],
      '1 L': [3, 2000 + 1200],
    });
  });

  it('deuda a la fecha final: sin vencer, vencida y cuenta perdida fuera', async () => {
    const c = await cliente();
    const credito = { credito: true };
    await venta(c, '2025-05-01', [{ p: litro, piezas: 10 }], credito);
    await venta(c, '2025-05-28', [{ p: litro, piezas: 3 }], credito);
    await venta(c, '2025-06-05', [{ p: litro, piezas: 9 }], credito);
    await venta(c, '2025-05-02', [{ p: litro, piezas: 5 }], {
      ...credito,
      status: 'cuenta_perdida',
    });
    expect((await analisis(c)).deuda).toEqual({
      total: { montoCentavos: 13000, notas: 2 },
      sinVencer: { montoCentavos: 3000, notas: 1 },
      vencida: { montoCentavos: 10000, notas: 1 },
    });
    // La deuda es a la fecha final aunque la nota sea de antes del rango.
    expect((await analisis(c, '2025-06-01', '2025-06-30')).deuda.total).toEqual(
      { montoCentavos: 22000, notas: 3 },
    );
  });

  it('permiso, alcance y fechas', async () => {
    const c = await cliente();
    const pedir = (
      extra: Record<string, string> = {},
      ck = cookie,
    ): request.Test =>
      http()
        .get('/analisis-cliente')
        .query({
          cliente: c,
          desde: '2025-05-01',
          hasta: '2025-05-31',
          ...extra,
        })
        .set('Cookie', ck);
    await pedir({}, cookieSin).expect(403);
    await pedir({}, cookieL).expect(404);
    await pedir({}, cookieK).expect(200);
    await pedir({ cliente: await cliente({ baja: true }) }).expect(404);
    await pedir({ cliente: await cliente({ tipo: 'prospecto' }) }).expect(404);
    await pedir({ cliente: 'x' }).expect(400);
    await pedir({ desde: '2025-06-01' }).expect(400);
    await pedir({ desde: '2024-01-01' }).expect(400);
    await pedir({ desde: '2025-02-30' }).expect(400);
    await pedir({ desde: '2999-01-01', hasta: '2999-01-02' }).expect(400);
  });
});
