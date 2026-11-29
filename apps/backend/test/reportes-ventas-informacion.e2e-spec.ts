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
import type {
  BloqueGeneral,
  NotaPorCliente,
  RenglonProducto,
  Total,
} from './../src/modules/estadisticas/reglas-reportes';

/**
 * Reportes de Ventas del Modulo de Informacion (General, por Producto, por
 * Cliente) y la lista de opciones. Sucursales RV y RW, todo de esta corrida.
 */
const SUFIJO = `${Date.now()}-${process.pid}`;
const PASSWORD = 'contrasena-de-prueba';
const RV = 'VA'; // despues de TJ: otras pruebas toman las primeras por codigo
const RW = 'VB'; // despues de TJ: otras pruebas toman las primeras por codigo
const DESDE = '2019-05-01';
const HASTA = '2019-05-31';

describe('Reportes de ventas de Informacion (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  const usuarioIds: string[] = [];
  const clienteIds: string[] = [];
  const vendedorIds: string[] = [];
  const productoIds: string[] = [];
  let idRv: string;
  let idRw: string;
  let generalId: string;
  let cookieGeneral: string;
  let cookieRv: string;
  let cookieSinPermiso: string;
  let juan: string;
  let clienteA: string;
  let clienteB: string;
  let p1: string;
  let p2: string;
  let pre1: string; // P1 1 L
  let pre2: string; // P1 500 ml
  let pre3: string; // P2 1 L
  let folios = 0;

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

  const sembrarCliente = async (
    nombre: string,
    sucursalId: string,
  ): Promise<string> => {
    const lista = await db
      .selectFrom('lista_precio')
      .select('id')
      .where('nombre', '=', 'Lista 1')
      .executeTakeFirstOrThrow();
    const { id } = await db
      .insertInto('cliente')
      .values({
        nombre: `${nombre} ${SUFIJO}`,
        domicilio: 'Calle 1',
        telefono: '6640000000',
        tipo: 'cliente',
        lista_precio_id: lista.id,
        sucursal_id: sucursalId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    clienteIds.push(id);
    return id;
  };

  const sembrarVenta = async (v: {
    clienteId: string;
    fecha: string;
    vendedor: string | null;
    borrada?: boolean;
    lineas: {
      presentacion: string;
      cantidad: number;
      promo?: number;
      borrada?: boolean;
    }[];
  }): Promise<string> => {
    const cliente = await db
      .selectFrom('cliente')
      .select('sucursal_id')
      .where('id', '=', v.clienteId)
      .executeTakeFirstOrThrow();
    const { id } = await db
      .insertInto('venta_nota')
      .values({
        folio: `RVZ${String(++folios).padStart(3, '0')}${SUFIJO}`.slice(0, 30),
        fecha: v.fecha,
        cliente_id: v.clienteId,
        vendedor_id: v.vendedor,
        monto_total: '1.00',
        contado_credito: 'contado',
        semana: 20,
        mes: 5,
        status: 'pagada',
        sucursal_id: cliente.sucursal_id,
        origen: 'portal',
        capturo_usuario_id: generalId,
        deleted_at: v.borrada ? new Date() : null,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    for (const l of v.lineas) {
      await db
        .insertInto('venta_nota_detalle')
        .values({
          venta_nota_id: id,
          presentacion_id: l.presentacion,
          cantidad: l.cantidad,
          cantidad_promocion: l.promo ?? 0,
          precio: '6.50',
          deleted_at: l.borrada ? new Date() : null,
        })
        .execute();
    }
    return id;
  };

  const pedir = (cookie: string, ruta: string, q: Record<string, string>) =>
    request(app.getHttpServer())
      .get(`/reportes/informacion/${ruta}?${new URLSearchParams(q).toString()}`)
      .set('Cookie', cookie);

  const base = { desde: DESDE, hasta: HASTA };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication(OPCIONES_NEST);
    configurarApp(app);
    await iniciarEnLocal(app);
    db = app.get<Database>(DB_CONNECTION);

    const sucursal = async (codigo: string, nombre: string) =>
      (
        await db
          .insertInto('sucursal')
          .values({ codigo, nombre })
          .onConflict((oc) =>
            oc.column('codigo').doUpdateSet({ deleted_at: null, nombre }),
          )
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
    idRv = await sucursal(RV, 'Prueba VA');
    idRw = await sucursal(RW, 'Prueba VB');

    generalId = await crearUsuario(
      `e2e-rvi-gen-${SUFIJO}`,
      'Administrador General',
      null,
    );
    await crearUsuario(`e2e-rvi-rv-${SUFIJO}`, 'Administrador General', idRv);
    await crearUsuario(
      `e2e-rvi-sin-${SUFIJO}`,
      'Auxiliar Administrativo',
      null,
    );
    cookieGeneral = await iniciarSesion(`e2e-rvi-gen-${SUFIJO}`);
    cookieRv = await iniciarSesion(`e2e-rvi-rv-${SUFIJO}`);
    cookieSinPermiso = await iniciarSesion(`e2e-rvi-sin-${SUFIJO}`);

    const producto = async (nombre: string) => {
      const { id } = await db
        .insertInto('producto')
        .values({ nombre: `${nombre} ${SUFIJO}` })
        .returning('id')
        .executeTakeFirstOrThrow();
      productoIds.push(id);
      return id;
    };
    const presentacion = async (productoId: string, volumen: string) =>
      (
        await db
          .insertInto('presentacion')
          .values({ producto_id: productoId, volumen })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
    p1 = await producto('Horchata rvi');
    p2 = await producto('Jamaica rvi');
    pre1 = await presentacion(p1, '1 L');
    pre2 = await presentacion(p1, '500 ml');
    pre3 = await presentacion(p2, '1 L');

    const { id } = await db
      .insertInto('vendedor')
      .values({
        login: `e2e-rvi-v-${SUFIJO}`,
        nombre: `Juan ${SUFIJO}`,
        password_hash: 'x',
        sucursal_id: idRv,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    juan = id;
    vendedorIds.push(juan);

    clienteA = await sembrarCliente('Cobach', idRv);
    clienteB = await sembrarCliente('Moreno', idRv);
    const clienteC = await sembrarCliente('Tienda RW', idRw);

    // RV, 05-05: Juan a A: 10 de pre1 (+3 de regalo), 5 de pre2, y una linea borrada.
    await sembrarVenta({
      clienteId: clienteA,
      fecha: '2019-05-05',
      vendedor: juan,
      lineas: [
        { presentacion: pre1, cantidad: 10, promo: 3 },
        { presentacion: pre2, cantidad: 5 },
        { presentacion: pre3, cantidad: 20, borrada: true },
      ],
    });
    // RV, 05-05: mostrador a B: 4 de pre1.
    await sembrarVenta({
      clienteId: clienteB,
      fecha: '2019-05-05',
      vendedor: null,
      lineas: [{ presentacion: pre1, cantidad: 4 }],
    });
    // Venta borrada: no entra.
    await sembrarVenta({
      clienteId: clienteA,
      fecha: '2019-05-06',
      vendedor: juan,
      borrada: true,
      lineas: [{ presentacion: pre1, cantidad: 99 }],
    });
    // Solo regalo: no suma.
    await sembrarVenta({
      clienteId: clienteA,
      fecha: '2019-05-06',
      vendedor: juan,
      lineas: [{ presentacion: pre1, cantidad: 0, promo: 8 }],
    });
    // Fuera de rango.
    await sembrarVenta({
      clienteId: clienteA,
      fecha: '2019-04-30',
      vendedor: juan,
      lineas: [{ presentacion: pre1, cantidad: 7 }],
    });
    // RW, 05-05: mostrador a C: 6 de pre1.
    await sembrarVenta({
      clienteId: clienteC,
      fecha: '2019-05-05',
      vendedor: null,
      lineas: [{ presentacion: pre1, cantidad: 6 }],
    });
  });

  afterAll(async () => {
    if (clienteIds.length > 0) {
      const notas = db
        .selectFrom('venta_nota')
        .select('id')
        .where('cliente_id', 'in', clienteIds);
      await db
        .deleteFrom('venta_nota_detalle')
        .where('venta_nota_id', 'in', notas)
        .execute();
      await db
        .deleteFrom('venta_nota')
        .where('cliente_id', 'in', clienteIds)
        .execute();
      await db.deleteFrom('cliente').where('id', 'in', clienteIds).execute();
    }
    await db
      .deleteFrom('presentacion')
      .where('producto_id', 'in', productoIds)
      .execute();
    await db.deleteFrom('producto').where('id', 'in', productoIds).execute();
    await db.deleteFrom('vendedor').where('id', 'in', vendedorIds).execute();
    await db
      .deleteFrom('sesion_refresh')
      .where('usuario_id', 'in', usuarioIds)
      .execute();
    await db.deleteFrom('usuario').where('id', 'in', usuarioIds).execute();
    await db.deleteFrom('sucursal').where('codigo', 'in', [RV, RW]).execute();
    await app.close();
    // Borra las +50,000 lineas de la prueba de volumen: con toda la suite e2e en paralelo
    // tarda mas que los 5 s por omision.
  }, 60_000);

  const general = async (q: Record<string, string>) =>
    (
      await pedir(cookieGeneral, 'ventas-general', { ...base, ...q }).expect(
        200,
      )
    ).body as { bloques: BloqueGeneral[]; tope: number | null };
  const porProducto = async (q: Record<string, string>) =>
    (
      await pedir(cookieGeneral, 'ventas-producto', { ...base, ...q }).expect(
        200,
      )
    ).body as {
      dias: RenglonProducto[];
      totalRango: RenglonProducto[];
      total: Total;
      tope: number | null;
    };
  const porCliente = async (q: Record<string, string>) =>
    (
      await pedir(cookieGeneral, 'ventas-cliente', { ...base, ...q }).expect(
        200,
      )
    ).body as {
      tamanos: string[];
      notas: NotaPorCliente[];
      total: Total & { piezasPorTamano: Record<string, number> };
      tope: number | null;
    };

  it('una sucursal: solo vivo, sin regalo, con monto en centavos', async () => {
    const r = await general({ sucursal: RV });
    expect(r.tope).toBeNull();
    expect(r.bloques).toHaveLength(1);
    expect(r.bloques[0].sucursal).toBe('Prueba VA');
    // 1 L: 10 + 4 = 14; 500 ml: 5. Linea borrada, venta borrada, regalo y fuera de rango no suman.
    expect(r.bloques[0].total).toEqual({
      piezas: 19,
      montoCentavos: Math.round(19 * 6.5 * 100),
    });
    const litro = r.bloques[0].renglones.find((x) => x.volumen === '1 L')!;
    expect(litro).toMatchObject({ fecha: '2019-05-05', piezas: 14 });
  });

  it('todas: bloque TODAS y uno por sucursal', async () => {
    const r = await general({ sucursal: 'todas' });
    expect(r.bloques[0].sucursal).toBe('TODAS');
    const nombres = r.bloques.map((b) => b.sucursal);
    expect(nombres).toContain('Prueba VA');
    expect(nombres).toContain('Prueba VB');
    const rw = r.bloques.find((b) => b.sucursal === 'Prueba VB')!;
    expect(rw.total.piezas).toBe(6);
    const suma = r.bloques.slice(1).reduce((s, b) => s + b.total.piezas, 0);
    expect(r.bloques[0].total.piezas).toBe(suma);
  });

  it('presentaciones filtra las tres', async () => {
    const f = { sucursal: RV, presentaciones: pre2 };
    expect((await general(f)).bloques[0].total.piezas).toBe(5);
    expect((await porProducto(f)).total.piezas).toBe(5);
    expect((await porCliente(f)).total.piezasPorTamano).toEqual({
      '500 ml': 5,
    });
  });

  it('productos filtra por producto', async () => {
    const r = await porProducto({ sucursal: RV, productos: p2 });
    expect(r.total.piezas).toBe(0);
    expect(r.dias).toEqual([]);
  });

  it('las tres cuadran en piezas y monto', async () => {
    const g = (await general({ sucursal: 'todas' })).bloques[0].total;
    const p = (await porProducto({ sucursal: 'todas' })).total;
    const c = await porCliente({ sucursal: 'todas' });
    expect(p).toEqual(g);
    const piezasC = Object.values(c.total.piezasPorTamano).reduce(
      (a, b) => a + b,
      0,
    );
    expect(piezasC).toBe(g.piezas);
    expect(c.total.montoCentavos).toBe(g.montoCentavos);
    expect(c.notas.reduce((s, n) => s + n.montoCentavos, 0)).toBe(
      g.montoCentavos,
    );
  });

  it('por producto con todas trae la sucursal en cada dia', async () => {
    const r = await porProducto({ sucursal: 'todas' });
    expect(r.dias.every((d) => d.sucursalCodigo !== null)).toBe(true);
    const una = await porProducto({ sucursal: RV });
    expect(una.dias.every((d) => d.sucursalCodigo === null)).toBe(true);
  });

  it('vendedor=administracion: solo la venta sin vendedor, con nombre Administración', async () => {
    const r = await porCliente({ sucursal: RV, vendedor: 'administracion' });
    expect(r.notas).toHaveLength(1);
    expect(r.notas[0].vendedor).toBe('Administración');
    expect(r.notas[0].cliente).toBe(`Moreno ${SUFIJO}`);
    const j = await porCliente({ sucursal: RV, vendedor: juan });
    expect(j.notas).toHaveLength(1);
    expect(j.notas[0].vendedor).toBe(`Juan ${SUFIJO}`);
  });

  it('cliente filtra', async () => {
    const r = await porCliente({ sucursal: RV, cliente: clienteB });
    expect(r.notas).toHaveLength(1);
    expect(r.total.montoCentavos).toBe(2600);
  });

  it('opciones: un atado solo trae lo de su sucursal', async () => {
    type Op = {
      vendedores: { id: string; nombre: string }[];
      usuarios: { id: string; nombre: string }[];
      presentaciones: { id: string; volumen: string; producto: string }[];
      productos: { id: string; nombre: string }[];
      causas: { id: string; nombre: string }[];
    };
    const o = (
      await pedir(cookieRv, 'opciones', { sucursal: 'todas' }).expect(200)
    ).body as Op;
    expect(o.vendedores.map((v) => v.id)).toContain(juan);
    expect(o.usuarios.map((u) => u.nombre)).toContain(`e2e-rvi-rv-${SUFIJO}`);
    expect(o.usuarios.map((u) => u.nombre)).toContain(`e2e-rvi-gen-${SUFIJO}`);
    expect(o.presentaciones.map((p) => p.id)).toContain(pre1);
    expect(o.productos.map((p) => p.id)).toContain(p1);
    expect(o.causas.length).toBeGreaterThan(0);
    // Un vendedor de RW no se cuela en RV.
    const rw = (
      await pedir(cookieGeneral, 'opciones', { sucursal: RW }).expect(200)
    ).body as Op;
    expect(rw.vendedores.map((v) => v.id)).not.toContain(juan);
    await pedir(cookieRv, 'opciones', { sucursal: RW }).expect(403);
  });

  describe('mas de 50,000 lineas', () => {
    const NOTAS = 4001;
    const junio = { desde: '2019-06-01', hasta: '2019-06-30', sucursal: RV };
    const lineas = NOTAS * 13;
    const esperado = { piezas: lineas, montoCentavos: lineas * 650 };

    beforeAll(async () => {
      // 4,001 notas x 13 presentaciones = 52,013 lineas en junio (fuera de `base`):
      // menos de 5,000 notas, pero mas lineas que las que se leian (50,001).
      const prod = (
        await db
          .insertInto('producto')
          .values({ nombre: `Masivo rvi ${SUFIJO}` })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
      productoIds.push(prod);
      const pres = (
        await db
          .insertInto('presentacion')
          .values(
            Array.from({ length: 13 }, (_, i) => ({
              producto_id: prod,
              volumen: `${(i + 1) * 100} ml`,
            })),
          )
          .returning('id')
          .execute()
      ).map((x) => x.id);
      const cliente = await sembrarCliente('Masivo', idRv);
      await sql`
        insert into venta_nota (folio, fecha, cliente_id, vendedor_id, monto_total,
               contado_credito, semana, mes, status, sucursal_id, origen,
               capturo_usuario_id)
        select left('RVM' || g || '-' || ${SUFIJO}, 30), '2019-06-10', ${cliente}::uuid,
               null, 1.00, 'contado', 23, 6, 'pagada', ${idRv}::uuid, 'portal',
               ${generalId}::uuid
          from generate_series(1, ${NOTAS}) g`.execute(db);
      await sql`
        insert into venta_nota_detalle (venta_nota_id, presentacion_id, cantidad,
               cantidad_promocion, precio)
        select vn.id, p, 1, 0, 6.50
          from venta_nota vn cross join unnest(${pres}::uuid[]) p
         where vn.cliente_id = ${cliente}::uuid`.execute(db);
    }, 120_000);

    it('General y por Producto suman todas las lineas, sin tope', async () => {
      const g = await general(junio);
      expect(g.tope).toBeNull();
      expect(g.bloques[0].total).toEqual(esperado);
      const p = await porProducto(junio);
      expect(p.tope).toBeNull();
      expect(p.total).toEqual(esperado);
    });

    it('por Cliente no corta notas: avisa el tope', async () => {
      const c = await porCliente(junio);
      expect(c.tope).not.toBeNull();
      expect(c.notas).toEqual([]);
    });
  });

  it('permiso, alcance y validaciones', async () => {
    await pedir(cookieSinPermiso, 'ventas-general', base).expect(403);
    await pedir(cookieSinPermiso, 'opciones', {}).expect(403);
    await pedir(cookieRv, 'ventas-general', { ...base, sucursal: RW }).expect(
      403,
    );
    const futura = await pedir(cookieGeneral, 'ventas-general', {
      desde: '2026-11-01',
      hasta: '2026-12-31',
    }).expect(400);
    expect((futura.body as { message: string }).message).toBe(
      'La fecha no puede ser futura.',
    );
    await pedir(cookieGeneral, 'ventas-general', {
      desde: '2018-01-01',
      hasta: '2019-01-02',
    }).expect(400);
    await pedir(cookieGeneral, 'ventas-cliente', {
      ...base,
      vendedor: 'juan',
    }).expect(400);
    await pedir(cookieGeneral, 'ventas-general', {
      ...base,
      presentaciones: 'x',
    }).expect(400);
  });
});
