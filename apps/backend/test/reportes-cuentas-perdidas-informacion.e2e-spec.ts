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

/** Reporte Cuentas Perdidas de Informacion. Sucursales RX y RY, todo de esta corrida. */
const SUFIJO = `${Date.now()}-${process.pid}`;
const PASSWORD = 'contrasena-de-prueba';
const RX = 'VI'; // despues de TJ: otras pruebas toman las primeras por codigo
const RY = 'VJ'; // despues de TJ: otras pruebas toman las primeras por codigo
const DESDE = '2019-06-01';
const HASTA = '2019-06-30';

interface Renglon {
  fecha: string;
  sucursalCodigo: string;
  folio: string;
  cliente: string;
  vendedor: string;
  montoCentavos: number;
  perdidoCentavos: number;
}
interface Resp {
  desde: string;
  hasta: string;
  renglones: Renglon[];
  total: { notas: number; montoCentavos: number; perdidoCentavos: number };
  tope: number | null;
}

describe('Cuentas Perdidas de Informacion (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  const usuarioIds: string[] = [];
  const clienteIds: string[] = [];
  const vendedorIds: string[] = [];
  let idRp: string;
  let idRq: string;
  let generalId: string;
  let cookieGeneral: string;
  let cookieRp: string;
  let cookieSinPermiso: string;
  let juan: string;
  let cliA: string;
  let cliB: string;
  let cliQ: string;
  let folios = 0;
  const folioDe: Record<string, string> = {};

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

  const sembrarNota = async (v: {
    clave: string;
    clienteId: string;
    sucursalId: string;
    fecha: string;
    monto: string;
    status: string;
    vendedor?: string | null;
    borrada?: boolean;
  }): Promise<string> => {
    const folio = `RCP${String(++folios).padStart(3, '0')}${SUFIJO}`.slice(
      0,
      30,
    );
    folioDe[v.clave] = folio;
    const { id } = await db
      .insertInto('venta_nota')
      .values({
        folio,
        fecha: v.fecha,
        cliente_id: v.clienteId,
        vendedor_id: v.vendedor ?? null,
        monto_total: v.monto,
        contado_credito: 'credito',
        semana: 20,
        mes: 5,
        status: v.status,
        sucursal_id: v.sucursalId,
        origen: 'portal',
        capturo_usuario_id: generalId,
        deleted_at: v.borrada ? new Date() : null,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return id;
  };

  const abono = async (
    notaId: string,
    monto: string,
    fecha: string,
    borrado = false,
  ) =>
    db
      .insertInto('cobranza_abono')
      .values({
        venta_nota_id: notaId,
        vendedor_id: null,
        fecha_pago: fecha,
        fecha_operacion: fecha,
        monto,
        tipo: 'abono',
        saldo_pendiente: '0.00',
        metodo_pago: 'efectivo',
        origen: 'venta_contado',
        deleted_at: borrado ? new Date() : null,
      })
      .execute();

  const pedir = (cookie: string, q: Record<string, string>) =>
    request(app.getHttpServer())
      .get(
        `/reportes/informacion/cuentas-perdidas?${new URLSearchParams(q).toString()}`,
      )
      .set('Cookie', cookie);

  const leer = async (q: Record<string, string> = {}, cookie = cookieGeneral) =>
    (await pedir(cookie, { desde: DESDE, hasta: HASTA, ...q }).expect(200))
      .body as Resp;

  const folios_ = (r: Resp) => r.renglones.map((x) => x.folio);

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
    idRp = await sucursal(RX, 'Prueba VI');
    idRq = await sucursal(RY, 'Prueba VJ');

    generalId = await crearUsuario(
      `e2e-rcp-gen-${SUFIJO}`,
      'Administrador General',
      null,
    );
    await crearUsuario(`e2e-rcp-rp-${SUFIJO}`, 'Administrador General', idRp);
    await crearUsuario(
      `e2e-rcp-sin-${SUFIJO}`,
      'Auxiliar Administrativo',
      null,
    );
    cookieGeneral = await iniciarSesion(`e2e-rcp-gen-${SUFIJO}`);
    cookieRp = await iniciarSesion(`e2e-rcp-rp-${SUFIJO}`);
    cookieSinPermiso = await iniciarSesion(`e2e-rcp-sin-${SUFIJO}`);

    const { id } = await db
      .insertInto('vendedor')
      .values({
        login: `e2e-rcp-v-${SUFIJO}`,
        nombre: `Juan ${SUFIJO}`,
        password_hash: 'x',
        sucursal_id: idRp,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    juan = id;
    vendedorIds.push(juan);

    cliA = await sembrarCliente('Cobach', idRp);
    cliB = await sembrarCliente('Moreno', idRp);
    cliQ = await sembrarCliente('Tienda RY', idRq);

    // Perdida de Juan el 05, sin abonos: se pierde todo.
    await sembrarNota({
      clave: 'p1',
      clienteId: cliA,
      sucursalId: idRp,
      fecha: '2019-06-05',
      monto: '300.00',
      status: 'cuenta_perdida',
      vendedor: juan,
    });
    // Perdida de oficina el 10, con un abono vivo y uno borrado: pierde 200 - 50.
    const p2 = await sembrarNota({
      clave: 'p2',
      clienteId: cliB,
      sucursalId: idRp,
      fecha: '2019-06-10',
      monto: '200.00',
      status: 'cuenta_perdida',
    });
    await abono(p2, '50.00', '2019-06-11');
    await abono(p2, '40.00', '2019-06-12', true);
    // Perdida con abonos de mas (no puede dar negativo).
    const p3 = await sembrarNota({
      clave: 'p3',
      clienteId: cliB,
      sucursalId: idRp,
      fecha: '2019-06-15',
      monto: '100.00',
      status: 'cuenta_perdida',
    });
    await abono(p3, '120.00', '2019-06-16');
    // Perdida de la otra sucursal.
    await sembrarNota({
      clave: 'q1',
      clienteId: cliQ,
      sucursalId: idRq,
      fecha: '2019-06-07',
      monto: '80.00',
      status: 'cuenta_perdida',
    });
    // No salen: pagada, pendiente, venta borrada, fuera de rango.
    await sembrarNota({
      clave: 'no-pagada',
      clienteId: cliA,
      sucursalId: idRp,
      fecha: '2019-06-06',
      monto: '10.00',
      status: 'pagada',
    });
    await sembrarNota({
      clave: 'no-pendiente',
      clienteId: cliA,
      sucursalId: idRp,
      fecha: '2019-06-06',
      monto: '20.00',
      status: 'pendiente',
    });
    await sembrarNota({
      clave: 'no-borrada',
      clienteId: cliA,
      sucursalId: idRp,
      fecha: '2019-06-06',
      monto: '30.00',
      status: 'cuenta_perdida',
      borrada: true,
    });
    await sembrarNota({
      clave: 'no-fuera',
      clienteId: cliA,
      sucursalId: idRp,
      fecha: '2019-05-31',
      monto: '40.00',
      status: 'cuenta_perdida',
    });
  });

  afterAll(async () => {
    if (clienteIds.length > 0) {
      const notas = db
        .selectFrom('venta_nota')
        .select('id')
        .where('cliente_id', 'in', clienteIds);
      await db
        .deleteFrom('cobranza_abono')
        .where('venta_nota_id', 'in', notas)
        .execute();
      await db
        .deleteFrom('venta_nota')
        .where('cliente_id', 'in', clienteIds)
        .execute();
      await db.deleteFrom('cliente').where('id', 'in', clienteIds).execute();
    }
    await db.deleteFrom('vendedor').where('id', 'in', vendedorIds).execute();
    await db
      .deleteFrom('sesion_refresh')
      .where('usuario_id', 'in', usuarioIds)
      .execute();
    await db.deleteFrom('usuario').where('id', 'in', usuarioIds).execute();
    await db.deleteFrom('sucursal').where('codigo', 'in', [RX, RY]).execute();
    await app.close();
  });

  it('sin reportes.ver 403; atado a otra sucursal 403; futura 400', async () => {
    await pedir(cookieSinPermiso, { desde: DESDE, hasta: HASTA }).expect(403);
    await pedir(cookieRp, { desde: DESDE, hasta: HASTA, sucursal: RY }).expect(
      403,
    );
    await pedir(cookieGeneral, { desde: DESDE, hasta: '2999-01-01' }).expect(
      400,
    );
  });

  it('cuenta la nota perdida con lo que faltaba por pagar; no salen pagadas, pendientes ni borradas', async () => {
    const r = await leer({ sucursal: RX });
    expect(r.renglones.map((x) => x.folio)).toEqual([
      folioDe.p1,
      folioDe.p2,
      folioDe.p3,
    ]);
    expect(r.renglones[0]).toEqual({
      fecha: '2019-06-05',
      sucursalCodigo: RX,
      folio: folioDe.p1,
      cliente: `Cobach ${SUFIJO}`,
      vendedor: `Juan ${SUFIJO}`,
      montoCentavos: 30000,
      perdidoCentavos: 30000,
    });
    // Solo abonos vivos: 200 - 50.
    expect(r.renglones[1]).toMatchObject({
      vendedor: 'Administración',
      montoCentavos: 20000,
      perdidoCentavos: 15000,
    });
    // Abonos de mas: nunca negativo.
    expect(r.renglones[2]).toMatchObject({
      montoCentavos: 10000,
      perdidoCentavos: 0,
    });
    expect(r.total).toEqual({
      notas: 3,
      montoCentavos: 60000,
      perdidoCentavos: 45000,
    });
    expect(r.tope).toBeNull();
  });

  it('con Todas salen las dos sucursales, por fecha', async () => {
    const r = await leer({ sucursal: 'todas' });
    const nuestras = folios_(r).filter((f) => f.endsWith(SUFIJO));
    expect(nuestras).toEqual([folioDe.p1, folioDe.q1, folioDe.p2, folioDe.p3]);
  });

  it('el rango se aplica a la fecha de la venta', async () => {
    const r = await leer({ sucursal: RX, desde: '2019-06-10' });
    expect(folios_(r)).toEqual([folioDe.p2, folioDe.p3]);
    const antes = await leer({
      sucursal: RX,
      desde: '2019-05-01',
      hasta: '2019-05-31',
    });
    expect(folios_(antes)).toEqual([folioDe['no-fuera']]);
  });

  it('vendedor y administracion filtran', async () => {
    const v = await leer({ sucursal: RX, vendedor: juan });
    expect(folios_(v)).toEqual([folioDe.p1]);
    const a = await leer({ sucursal: RX, vendedor: 'administracion' });
    expect(folios_(a)).toEqual([folioDe.p2, folioDe.p3]);
    await pedir(cookieGeneral, {
      desde: DESDE,
      hasta: HASTA,
      vendedor: 'no-es-uuid',
    }).expect(400);
  });

  it('cliente filtra', async () => {
    const r = await leer({ sucursal: RX, cliente: cliB });
    expect(folios_(r)).toEqual([folioDe.p2, folioDe.p3]);
    expect(r.total.notas).toBe(2);
  });

  it('sin notas: total en ceros', async () => {
    const r = await leer({
      sucursal: RX,
      desde: '2019-07-01',
      hasta: '2019-07-02',
    });
    expect(r.renglones).toEqual([]);
    expect(r.total).toEqual({ notas: 0, montoCentavos: 0, perdidoCentavos: 0 });
  });
});
