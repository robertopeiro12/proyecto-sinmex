import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { OPCIONES_NEST, configurarApp } from './../src/configurar-app';
import { iniciarEnLocal } from './apoyo-servidor';
import { borrarCobrosDe, sembrarCobro } from './apoyo-cobros';
import {
  DB_CONNECTION,
  type Database,
} from './../src/database/database.tokens';
import { PasswordService } from './../src/modules/auth/password.service';
import { CobranzaTesoreriaRepository } from './../src/modules/tesoreria/cobranza-tesoreria.repository';
import type {
  DiaCobranza,
  ResumenCxc,
} from './../src/modules/estadisticas/reglas-reportes';

/**
 * Cobranza y Cuentas por Cobrar del Modulo de Informacion. Sucursales RC y RD,
 * todo de esta corrida. La cobranza se compara contra la de Tesoreria.
 */
const SUFIJO = `${Date.now()}-${process.pid}`;
const PASSWORD = 'contrasena-de-prueba';
const RC = 'VC'; // despues de TJ: otras pruebas toman las primeras por codigo
const RD = 'VD'; // despues de TJ: otras pruebas toman las primeras por codigo
const DESDE = '2019-06-01';
const HASTA = '2019-06-30';

interface NotaDetallada {
  fecha: string;
  sucursalCodigo: string;
  folio: string;
  cliente: string;
  vendedor: string;
  diasCredito: number | null;
  saldoCentavos: number;
  diasVencidos: number | null;
}

describe('Cobranza y Cuentas por Cobrar de Informacion (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  const usuarioIds: string[] = [];
  const clienteIds: string[] = [];
  const vendedorIds: string[] = [];
  let idRc: string;
  let idRd: string;
  let generalId: string;
  let cookieGeneral: string;
  let cookieRc: string;
  let cookieSinPermiso: string;
  let juan: string;
  let clienteA: string; // RC, plazo 15
  let clienteB: string; // RC, sin plazo
  let clienteD: string; // RC, plazo 10
  let clienteC: string; // RD, plazo 5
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
    plazo: number | null,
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
        plazo_credito_dias: plazo,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    clienteIds.push(id);
    return id;
  };

  const sembrarNota = async (v: {
    clienteId: string;
    fecha: string;
    monto: string;
    vendedor?: string | null;
    contado?: boolean;
    status?: string;
    borrada?: boolean;
  }): Promise<string> => {
    const cliente = await db
      .selectFrom('cliente')
      .select('sucursal_id')
      .where('id', '=', v.clienteId)
      .executeTakeFirstOrThrow();
    const { id } = await db
      .insertInto('venta_nota')
      .values({
        folio: `RCZ${String(++folios).padStart(3, '0')}${SUFIJO}`.slice(0, 30),
        fecha: v.fecha,
        cliente_id: v.clienteId,
        vendedor_id: v.vendedor ?? null,
        monto_total: v.monto,
        contado_credito: v.contado ? 'contado' : 'credito',
        semana: 20,
        mes: 5,
        status: v.status ?? 'pendiente',
        sucursal_id: cliente.sucursal_id,
        origen: 'portal',
        capturo_usuario_id: generalId,
        deleted_at: v.borrada ? new Date() : null,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return id;
  };

  /** Abono de contado (al vender): sin `cobro`. */
  const abonoContado = async (
    notaId: string,
    monto: string,
    fecha: string,
    metodo: 'efectivo' | 'transferencia' | 'cheque',
    vendedor: string | null,
  ) =>
    db
      .insertInto('cobranza_abono')
      .values({
        venta_nota_id: notaId,
        vendedor_id: vendedor,
        fecha_pago: fecha,
        fecha_operacion: fecha,
        monto,
        tipo: 'abono',
        saldo_pendiente: '0.00',
        metodo_pago: metodo,
        origen: 'venta_contado',
      })
      .execute();

  /** Cobro de una nota (portal o tablet), o aplicacion de saldo a favor. */
  const cobrar = async (v: {
    notaId: string;
    clienteId: string;
    monto: string;
    fecha: string;
    metodo: 'efectivo' | 'transferencia' | 'cheque' | 'saldo_favor';
    vendedor: string | null;
    borrado?: boolean;
    /** Capturado en el portal (lleva usuario); sin esto es un cobro de la app. */
    portal?: boolean;
  }) => {
    const cobroId = await sembrarCobro(db, {
      clienteId: v.clienteId,
      vendedorId: v.vendedor,
      monto: v.monto,
      fecha: v.fecha,
      metodoPago: v.metodo,
      capturoUsuarioId: v.portal ? generalId : null,
    });
    await db
      .insertInto('cobranza_abono')
      .values({
        venta_nota_id: v.notaId,
        vendedor_id: v.metodo === 'saldo_favor' ? null : v.vendedor,
        fecha_pago: v.fecha,
        fecha_operacion: v.fecha,
        monto: v.monto,
        tipo: 'abono',
        saldo_pendiente: '0.00',
        metodo_pago: v.metodo,
        origen: v.metodo === 'saldo_favor' ? 'saldo_favor' : 'cobro',
        cobro_id: cobroId,
        deleted_at: v.borrado ? new Date() : null,
      })
      .execute();
    if (v.borrado)
      await db
        .updateTable('cobro')
        .set({ deleted_at: new Date() })
        .where('id', '=', cobroId)
        .execute();
  };

  const pedir = (cookie: string, ruta: string, q: Record<string, string>) =>
    request(app.getHttpServer())
      .get(`/reportes/informacion/${ruta}?${new URLSearchParams(q).toString()}`)
      .set('Cookie', cookie);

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
    idRc = await sucursal(RC, 'Prueba VC');
    idRd = await sucursal(RD, 'Prueba VD');

    generalId = await crearUsuario(
      `e2e-rci-gen-${SUFIJO}`,
      'Administrador General',
      null,
    );
    await crearUsuario(`e2e-rci-rc-${SUFIJO}`, 'Administrador General', idRc);
    await crearUsuario(
      `e2e-rci-sin-${SUFIJO}`,
      'Auxiliar Administrativo',
      null,
    );
    cookieGeneral = await iniciarSesion(`e2e-rci-gen-${SUFIJO}`);
    cookieRc = await iniciarSesion(`e2e-rci-rc-${SUFIJO}`);
    cookieSinPermiso = await iniciarSesion(`e2e-rci-sin-${SUFIJO}`);

    const { id } = await db
      .insertInto('vendedor')
      .values({
        login: `e2e-rci-v-${SUFIJO}`,
        nombre: `Juan ${SUFIJO}`,
        password_hash: 'x',
        sucursal_id: idRc,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    juan = id;
    vendedorIds.push(juan);

    clienteA = await sembrarCliente('Cobach', idRc, 15);
    clienteB = await sembrarCliente('Moreno', idRc, null);
    clienteD = await sembrarCliente('Dulce', idRc, 10);
    clienteC = await sembrarCliente('Tienda RD', idRd, 5);

    // --- Cobranza de junio ---
    // V1: contado de Juan, 100 efectivo el 05.
    const v1 = await sembrarNota({
      clienteId: clienteA,
      fecha: '2019-06-05',
      monto: '100.00',
      vendedor: juan,
      contado: true,
      status: 'pagada',
    });
    await abonoContado(v1, '100.00', '2019-06-05', 'efectivo', juan);
    // V2: credito de Juan; abono al vender 50 (cuenta como contado) y cobro de
    // la oficina por cheque 30 el 10.
    const v2 = await sembrarNota({
      clienteId: clienteA,
      fecha: '2019-06-05',
      monto: '200.00',
      vendedor: juan,
      status: 'abonado',
    });
    await abonoContado(v2, '50.00', '2019-06-05', 'efectivo', juan);
    await cobrar({
      notaId: v2,
      clienteId: clienteA,
      monto: '30.00',
      fecha: '2019-06-10',
      metodo: 'cheque',
      vendedor: null,
      portal: true,
    });
    // V3: credito del portal sin vendedor; transferencia 40 (oficina) y
    // efectivo 25 (Juan) el 06; saldo a favor 60 (no cuenta); un cobro borrado.
    const v3 = await sembrarNota({
      clienteId: clienteA,
      fecha: '2019-06-06',
      monto: '300.00',
      status: 'abonado',
    });
    await cobrar({
      notaId: v3,
      clienteId: clienteA,
      monto: '40.00',
      fecha: '2019-06-06',
      metodo: 'transferencia',
      vendedor: null,
      portal: true,
    });
    // El tio (pregunta 3 = C): lo que cobra el vendedor en la app es Efectivo
    // aunque la app haya guardado transferencia. (Sobre V1, ya pagada: no mueve las
    // cuentas por cobrar de abajo.)
    await cobrar({
      notaId: v1,
      clienteId: clienteA,
      monto: '10.00',
      fecha: '2019-06-06',
      metodo: 'transferencia',
      vendedor: juan,
    });
    await cobrar({
      notaId: v3,
      clienteId: clienteA,
      monto: '25.00',
      fecha: '2019-06-06',
      metodo: 'efectivo',
      vendedor: juan,
    });
    await cobrar({
      notaId: v3,
      clienteId: clienteA,
      monto: '60.00',
      fecha: '2019-06-06',
      metodo: 'saldo_favor',
      vendedor: null,
    });
    await cobrar({
      notaId: v3,
      clienteId: clienteA,
      monto: '999.00',
      fecha: '2019-06-06',
      metodo: 'efectivo',
      vendedor: juan,
      borrado: true,
    });
    // RD: contado de mostrador por transferencia (sucursal de la venta) y un
    // cobro de credito de su cliente (sucursal del cliente) el 05.
    const v4 = await sembrarNota({
      clienteId: clienteC,
      fecha: '2019-06-05',
      monto: '70.00',
      contado: true,
      status: 'pagada',
    });
    await abonoContado(v4, '70.00', '2019-06-05', 'transferencia', null);
    const v5 = await sembrarNota({
      clienteId: clienteC,
      fecha: '2019-06-01',
      monto: '90.00',
    });
    await cobrar({
      notaId: v5,
      clienteId: clienteC,
      monto: '15.00',
      fecha: '2019-06-05',
      metodo: 'efectivo',
      vendedor: null,
    });

    // --- Cuentas por cobrar de octubre ---
    // N1: 500, abono de 200 el 20-oct.
    const n1 = await sembrarNota({
      clienteId: clienteD,
      fecha: '2019-10-01',
      monto: '500.00',
      status: 'abonado',
    });
    await cobrar({
      notaId: n1,
      clienteId: clienteD,
      monto: '200.00',
      fecha: '2019-10-20',
      metodo: 'efectivo',
      vendedor: null,
    });
    // N2: creada despues del primer corte.
    await sembrarNota({
      clienteId: clienteD,
      fecha: '2019-10-18',
      monto: '80.00',
      vendedor: juan,
    });
    // N3: aun sin vencer al 15.
    await sembrarNota({
      clienteId: clienteD,
      fecha: '2019-10-10',
      monto: '100.00',
    });
    // Cuenta perdida y borrada: no cuentan.
    await sembrarNota({
      clienteId: clienteD,
      fecha: '2019-10-01',
      monto: '999.00',
      status: 'cuenta_perdida',
    });
    await sembrarNota({
      clienteId: clienteD,
      fecha: '2019-10-01',
      monto: '888.00',
      borrada: true,
    });
    // B no tiene plazo: nunca vence.
    await sembrarNota({
      clienteId: clienteB,
      fecha: '2019-10-02',
      monto: '40.00',
    });
    // RD: 90 - 15 (cobro de junio).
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
      await borrarCobrosDe(db, clienteIds);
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
    await db.deleteFrom('sucursal').where('codigo', 'in', [RC, RD]).execute();
    await app.close();
  });

  const cobranza = async (q: Record<string, string>, cookie = cookieGeneral) =>
    (
      await pedir(cookie, 'cobranza', {
        desde: DESDE,
        hasta: HASTA,
        ...q,
      }).expect(200)
    ).body as {
      sucursal: string;
      dias: DiaCobranza[];
      total: Omit<DiaCobranza, 'fecha'>;
    };

  const cxc = async (fecha: string, q: Record<string, string> = {}) =>
    (await pedir(cookieGeneral, 'cuentas-por-cobrar', { fecha, ...q }).expect(
      200,
    )) as { body: { fecha: string; filas: ResumenCxc[]; total: ResumenCxc } };

  const detallado = async (fecha: string, q: Record<string, string> = {}) =>
    (
      await pedir(cookieGeneral, 'cuentas-por-cobrar-detallado', {
        fecha,
        ...q,
      }).expect(200)
    ).body as {
      resumen: { filas: ResumenCxc[]; total: ResumenCxc };
      notas: NotaDetallada[];
      totalSaldoCentavos: number;
      tope: number | null;
    };

  it('cobranza de una sucursal: contado, credito, quien cobro y metodo', async () => {
    const r = await cobranza({ sucursal: RC });
    expect(r.sucursal).toBe('Prueba VC');
    const dia5 = r.dias.find((d) => d.fecha === '2019-06-05')!;
    // V1 100 + abono al vender de V2 50, todo efectivo y de vendedor.
    expect(dia5).toMatchObject({
      totalCentavos: 15000,
      contadoCentavos: 15000,
      creditoCentavos: 0,
      vendedoresCentavos: 15000,
      administracionCentavos: 0,
      efectivoCentavos: 15000,
      transferenciaCentavos: 0,
    });
    // El 06: transferencia 40 (oficina, portal) + efectivo 25 (Juan) + 10 de Juan en la app
    // guardado como transferencia, que cuenta como Efectivo. Saldo a favor y borrado no cuentan.
    const dia6 = r.dias.find((d) => d.fecha === '2019-06-06')!;
    expect(dia6).toMatchObject({
      totalCentavos: 7500,
      creditoCentavos: 7500,
      vendedoresCentavos: 3500,
      administracionCentavos: 4000,
      efectivoCentavos: 3500,
      transferenciaCentavos: 4000,
    });
    // El 10: cheque 30 de la oficina, con la transferencia.
    const dia10 = r.dias.find((d) => d.fecha === '2019-06-10')!;
    expect(dia10).toMatchObject({
      totalCentavos: 3000,
      administracionCentavos: 3000,
      transferenciaCentavos: 3000,
      efectivoCentavos: 0,
    });
    expect(r.total.totalCentavos).toBe(15000 + 7500 + 3000);
  });

  it('el contado va a la sucursal de la venta y el credito a la del cliente', async () => {
    const r = await cobranza({ sucursal: RD });
    expect(r.dias).toHaveLength(1);
    expect(r.dias[0]).toMatchObject({
      fecha: '2019-06-05',
      totalCentavos: 8500,
      contadoCentavos: 7000,
      creditoCentavos: 1500,
      administracionCentavos: 8500,
      transferenciaCentavos: 7000,
      efectivoCentavos: 1500,
    });
  });

  it('cuadra con la cobranza de Tesoreria por dia y sucursal', async () => {
    const tes = await app.get(CobranzaTesoreriaRepository).porDia(HASTA);
    for (const codigo of [RC, RD]) {
      const esperado = new Map<string, number>();
      for (const f of tes) {
        if (f.sucursalCodigo !== codigo || f.fecha < DESDE) continue;
        esperado.set(f.fecha, (esperado.get(f.fecha) ?? 0) + f.montoCentavos);
      }
      const r = await cobranza({ sucursal: codigo });
      expect(
        Object.fromEntries(r.dias.map((d) => [d.fecha, d.totalCentavos])),
      ).toEqual(Object.fromEntries(esperado));
    }
    // Con "todas" entran cobros de otras pruebas que corren a la vez (misma fecha):
    // se lee Tesoreria antes y despues y solo se compara si no cambio en medio.
    const sumaTes = async () =>
      (await app.get(CobranzaTesoreriaRepository).porDia(HASTA))
        .filter((f) => f.fecha >= DESDE)
        .reduce((s, f) => s + f.montoCentavos, 0);
    for (let intento = 1; ; intento++) {
      const antes = await sumaTes();
      const todas = await cobranza({ sucursal: 'todas' });
      const despues = await sumaTes();
      if (antes !== despues && intento < 5) continue;
      expect(todas.sucursal).toBe('Todas');
      expect(todas.total.totalCentavos).toBe(despues);
      break;
    }
  });

  it('cuentas por cobrar: el abono posterior al corte no resta', async () => {
    const antes = await cxc('2019-10-15', { sucursal: RC });
    const despues = await cxc('2019-10-25', { sucursal: RC });
    expect(antes.body.filas).toHaveLength(1);
    expect(antes.body.filas[0].sucursal).toBe('Prueba VC');
    // 15-oct: V2 120 (200-50-30) + V3 175 (300-40-25-60) + N1 500 completa
    // + N3 100 + B 40; N2 (18-oct), cuenta perdida y borrada no cuentan.
    // Vencidas: V2, V3 y N1 (plazo 10, vencio el 11). N3 y B no.
    expect(antes.body.total).toEqual({
      sucursal: 'Total',
      totalCentavos: 93500,
      vencidoCentavos: 79500,
      sinVencerCentavos: 14000,
    });
    // 25-oct: N1 baja a 300 y N2 (80) ya existe, sin vencer; N3 ya vencio.
    expect(despues.body.total).toEqual({
      sucursal: 'Total',
      totalCentavos: 12000 + 17500 + 30000 + 8000 + 10000 + 4000,
      vencidoCentavos: 12000 + 17500 + 30000 + 10000,
      sinVencerCentavos: 8000 + 4000,
    });
  });

  it('con todas, una fila por sucursal con saldo', async () => {
    const r = (await cxc('2019-10-15', { sucursal: 'todas' })).body;
    const rd = r.filas.find((f) => f.sucursal === 'Prueba VD')!;
    // RD: 90 - 15 el 05-jun, plazo 5, vencida.
    expect(rd).toEqual({
      sucursal: 'Prueba VD',
      totalCentavos: 7500,
      vencidoCentavos: 7500,
      sinVencerCentavos: 0,
    });
    expect(r.filas.some((f) => f.sucursal === 'Prueba VC')).toBe(true);
    // Nadie de RC y RD sale duplicado.
    expect(r.filas.filter((f) => f.sucursal === 'Prueba VC')).toHaveLength(1);
  });

  it('detallado: diasVencidos, vencidas=1 y cliente=', async () => {
    const d = await detallado('2019-10-15', { sucursal: RC });
    expect(d.tope).toBeNull();
    expect(d.notas).toHaveLength(5);
    expect(d.totalSaldoCentavos).toBe(93500);
    const n1 = d.notas.find((n) => n.saldoCentavos === 50000)!;
    // 15-oct - 01-oct - plazo 10 = 4.
    expect(n1).toMatchObject({
      diasCredito: 10,
      diasVencidos: 4,
      vendedor: 'Administración',
      sucursalCodigo: RC,
    });
    const b = d.notas.find((n) => n.saldoCentavos === 4000)!;
    expect(b.diasCredito).toBeNull();
    expect(b.diasVencidos).toBeNull();
    // Orden: fecha ascendente.
    expect(d.notas.map((n) => n.fecha)).toEqual(
      [...d.notas.map((n) => n.fecha)].sort(),
    );

    const v = await detallado('2019-10-15', { sucursal: RC, vencidas: '1' });
    expect(v.notas).toHaveLength(3);
    expect(v.notas.every((n) => (n.diasVencidos ?? 0) > 0)).toBe(true);
    expect(v.totalSaldoCentavos).toBe(79500);
    // El resumen ignora el filtro.
    expect(v.resumen.total.totalCentavos).toBe(93500);

    const c = await detallado('2019-10-15', {
      sucursal: RC,
      cliente: clienteD,
    });
    expect(c.notas).toHaveLength(2);
    expect(c.totalSaldoCentavos).toBe(60000);
    expect(c.resumen.total.totalCentavos).toBe(93500);

    const j = await detallado('2019-10-25', { sucursal: RC });
    expect(j.notas.find((n) => n.saldoCentavos === 8000)!.vendedor).toBe(
      `Juan ${SUFIJO}`,
    );
  });

  it('permiso, alcance y validaciones', async () => {
    const base = { desde: DESDE, hasta: HASTA };
    await pedir(cookieSinPermiso, 'cobranza', base).expect(403);
    await pedir(cookieSinPermiso, 'cuentas-por-cobrar', {
      fecha: '2019-10-15',
    }).expect(403);
    await pedir(cookieRc, 'cobranza', { ...base, sucursal: RD }).expect(403);
    await pedir(cookieRc, 'cuentas-por-cobrar-detallado', {
      fecha: '2019-10-15',
      sucursal: RD,
    }).expect(403);
    const futura = await pedir(cookieGeneral, 'cuentas-por-cobrar', {
      fecha: '2999-01-01',
    }).expect(400);
    expect((futura.body as { message: string }).message).toBe(
      'La fecha no puede ser futura.',
    );
    await pedir(cookieGeneral, 'cuentas-por-cobrar', {
      fecha: '2019-02-30',
    }).expect(400);
    await pedir(cookieGeneral, 'cobranza', {
      desde: '2018-01-01',
      hasta: '2019-06-01',
    }).expect(400);
    await pedir(cookieGeneral, 'cuentas-por-cobrar-detallado', {
      fecha: '2019-10-15',
      cliente: 'x',
    }).expect(400);
  });
});
