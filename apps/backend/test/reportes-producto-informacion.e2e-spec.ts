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

/**
 * Reportes de producto del Modulo de Informacion: Merma, Retiro de Merma,
 * Promociones, Consumo Propio y Produccion/Compras. Sucursales RP y RQ.
 */
const SUFIJO = `${Date.now()}-${process.pid}`;
const PASSWORD = 'contrasena-de-prueba';
const RP = 'VE'; // despues de TJ: otras pruebas toman las primeras por codigo
const RQ = 'VF'; // despues de TJ: otras pruebas toman las primeras por codigo
const DIA = '2019-06-05';
const DESDE = '2019-06-01';
const HASTA = '2019-06-30';

interface Resp<T> {
  desde: string;
  hasta: string;
  renglones: T[];
  total: number;
  tope: number | null;
}
type Fila = Record<string, unknown>;

describe('Reportes de producto de Informacion (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  const usuarioIds: string[] = [];
  const vendedorIds: string[] = [];
  const clienteIds: string[] = [];
  const productoIds: string[] = [];
  const motivoIds: string[] = [];
  const movimientoIds: string[] = [];
  const procesoIds: string[] = [];
  const operacionIds: string[] = [];
  const notaIds: string[] = [];
  let idRp: string;
  let idRq: string;
  let generalId: string;
  let atadoId: string;
  let cookieGeneral: string;
  let cookieRp: string;
  let cookieSinPermiso: string;
  let juan: string;
  let clienteA: string;
  let prospectoB: string;
  let pre1: string; // P1 1 L
  let pre2: string; // P1 500 ml
  let pre3: string; // P2 1 L
  let p2: string;
  let m1: string;
  let m2: string;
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
    tipo: 'cliente' | 'prospecto',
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
        tipo,
        lista_precio_id: lista.id,
        sucursal_id: idRp,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    clienteIds.push(id);
    return id;
  };

  const movimiento = async (m: {
    tipo: 'merma_cliente' | 'merma_trayecto' | 'consumo';
    cliente?: string;
    motivo?: string;
    borrado?: boolean;
    lineas: { presentacion: string; sentido: string; piezas: number }[];
  }) => {
    const id = randomUUID();
    await db
      .insertInto('movimiento_inventario')
      .values({
        id,
        tipo: m.tipo,
        fecha: DIA,
        registrado_en: `${DIA}T12:00:00Z`,
        sucursal_id: idRp,
        vendedor_id: juan,
        cliente_id: m.cliente ?? null,
        motivo_merma_id: m.motivo ?? null,
        deleted_at: m.borrado ? new Date() : null,
      })
      .execute();
    movimientoIds.push(id);
    for (const l of m.lineas)
      await db
        .insertInto('movimiento_inventario_linea')
        .values({
          movimiento_id: id,
          presentacion_id: l.presentacion,
          sentido: l.sentido,
          piezas: l.piezas,
        })
        .execute();
  };

  const proceso = async (p: {
    tipo: 'merma' | 'promocion' | 'consumo';
    mermaDe?: 'cliente' | 'almacen';
    motivo?: string;
    cliente?: string;
    vendedor?: string;
    lineas: { presentacion: string; sentido: string; piezas: number }[];
  }) => {
    const { id } = await db
      .insertInto('proceso_oficina')
      .values({
        tipo: p.tipo,
        sucursal_id: idRp,
        fecha: DIA,
        cliente_id: p.cliente ?? null,
        vendedor_id: p.vendedor ?? null,
        merma_de: p.mermaDe ?? null,
        motivo_merma_id: p.motivo ?? null,
        capturo_usuario_id: generalId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    procesoIds.push(id);
    for (const l of p.lineas)
      await db
        .insertInto('proceso_oficina_linea')
        .values({
          proceso_id: id,
          presentacion_id: l.presentacion,
          sentido: l.sentido,
          piezas: l.piezas,
        })
        .execute();
  };

  const operacion = async (o: {
    tipo: 'merma' | 'consumo' | 'entrada' | 'envio' | 'retiro_merma';
    sucursal?: string;
    estado?: 'pendiente' | 'autorizado' | 'rechazado';
    motivo?: string;
    borrada?: boolean;
    lineas: { presentacion: string; piezas: number }[];
  }) => {
    const valores: Record<string, unknown> = {
      tipo: o.tipo,
      sucursal_id: o.sucursal ?? idRp,
      fecha: DIA,
      capturo_usuario_id: generalId,
      deleted_at: o.borrada ? new Date() : null,
    };
    if (o.tipo === 'entrada') valores.origen = 'produccion';
    if (o.tipo === 'envio') valores.sucursal_destino_id = idRq;
    if (o.tipo === 'merma') valores.motivo_merma_id = o.motivo ?? m1;
    if (o.tipo === 'retiro_merma') {
      valores.estado = o.estado;
      if (o.estado === 'autorizado') {
        valores.resuelto_por_usuario_id = generalId;
        valores.resuelto_en = new Date();
      }
      if (o.estado === 'rechazado') {
        valores.resuelto_por_usuario_id = generalId;
        valores.resuelto_en = new Date();
        valores.motivo_rechazo = 'No procede';
      }
    }
    const { id } = await db
      .insertInto('operacion_almacen')
      .values(valores as never)
      .returning('id')
      .executeTakeFirstOrThrow();
    operacionIds.push(id);
    for (const l of o.lineas)
      await db
        .insertInto('operacion_almacen_linea')
        .values({
          operacion_id: id,
          presentacion_id: l.presentacion,
          piezas: l.piezas,
        })
        .execute();
  };

  const venta = async (v: {
    clienteId: string;
    vendedor: string | null;
    borrada?: boolean;
    lineas: {
      presentacion: string;
      cantidad: number;
      promo: number;
      borrada?: boolean;
    }[];
  }) => {
    const { id } = await db
      .insertInto('venta_nota')
      .values({
        folio: `RPZ${String(++folios).padStart(3, '0')}${SUFIJO}`.slice(0, 30),
        fecha: DIA,
        cliente_id: v.clienteId,
        vendedor_id: v.vendedor,
        monto_total: '1.00',
        contado_credito: 'contado',
        semana: 23,
        mes: 6,
        status: 'pagada',
        sucursal_id: idRp,
        origen: 'portal',
        capturo_usuario_id: generalId,
        deleted_at: v.borrada ? new Date() : null,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    notaIds.push(id);
    for (const l of v.lineas)
      await db
        .insertInto('venta_nota_detalle')
        .values({
          venta_nota_id: id,
          presentacion_id: l.presentacion,
          cantidad: l.cantidad,
          cantidad_promocion: l.promo,
          precio: '6.50',
          deleted_at: l.borrada ? new Date() : null,
        })
        .execute();
  };

  const pedir = (cookie: string, ruta: string, q: Record<string, string>) =>
    request(app.getHttpServer())
      .get(
        `/reportes/informacion/${ruta}?${new URLSearchParams({ desde: DESDE, hasta: HASTA, ...q }).toString()}`,
      )
      .set('Cookie', cookie);
  const leer = async (ruta: string, q: Record<string, string> = {}) =>
    (await pedir(cookieGeneral, ruta, q).expect(200)).body as Resp<Fila>;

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
    idRp = await sucursal(RP, 'Prueba VE');
    idRq = await sucursal(RQ, 'Prueba VF');

    generalId = await crearUsuario(
      `e2e-rpi-gen-${SUFIJO}`,
      'Administrador General',
      null,
    );
    atadoId = await crearUsuario(
      `e2e-rpi-rp-${SUFIJO}`,
      'Administrador General',
      idRp,
    );
    await crearUsuario(
      `e2e-rpi-sin-${SUFIJO}`,
      'Auxiliar Administrativo',
      null,
    );
    cookieGeneral = await iniciarSesion(`e2e-rpi-gen-${SUFIJO}`);
    cookieRp = await iniciarSesion(`e2e-rpi-rp-${SUFIJO}`);
    cookieSinPermiso = await iniciarSesion(`e2e-rpi-sin-${SUFIJO}`);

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
    const p1 = await producto('Horchata rpi');
    p2 = await producto('Jamaica rpi');
    pre1 = await presentacion(p1, '1 L');
    pre2 = await presentacion(p1, '500 ml');
    pre3 = await presentacion(p2, '1 L');

    const motivo = async (nombre: string) => {
      const { id } = await db
        .insertInto('motivo_merma')
        .values({
          nombre: `${nombre} ${SUFIJO}`,
          aplica_almacen: true,
          aplica_cliente: true,
          aplica_vehiculo: true,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      motivoIds.push(id);
      return id;
    };
    m1 = await motivo('Caducado');
    m2 = await motivo('Derrame');

    juan = (
      await db
        .insertInto('vendedor')
        .values({
          login: `e2e-rpi-v-${SUFIJO}`,
          nombre: `Juan ${SUFIJO}`,
          password_hash: 'x',
          sucursal_id: idRp,
        })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
    vendedorIds.push(juan);
    clienteA = await sembrarCliente('Cobach', 'cliente');
    prospectoB = await sembrarCliente('Nuevo', 'prospecto');

    // ---- Merma
    await movimiento({
      tipo: 'merma_cliente',
      cliente: clienteA,
      motivo: m1,
      lineas: [
        { presentacion: pre1, sentido: 'recibido', piezas: 3 },
        { presentacion: pre2, sentido: 'entregado', piezas: 2 },
      ],
    });
    await movimiento({
      tipo: 'merma_trayecto',
      motivo: m2,
      lineas: [{ presentacion: pre1, sentido: 'entregado', piezas: 4 }],
    });
    await movimiento({
      tipo: 'merma_cliente',
      cliente: clienteA,
      borrado: true,
      lineas: [{ presentacion: pre1, sentido: 'recibido', piezas: 90 }],
    });
    await proceso({
      tipo: 'merma',
      mermaDe: 'cliente',
      motivo: m2,
      cliente: clienteA,
      lineas: [
        { presentacion: pre3, sentido: 'recibido', piezas: 5 },
        { presentacion: pre1, sentido: 'entregado', piezas: 5 },
      ],
    });
    await proceso({
      tipo: 'merma',
      mermaDe: 'almacen',
      vendedor: juan,
      lineas: [{ presentacion: pre2, sentido: 'recibido', piezas: 6 }],
    });
    await operacion({
      tipo: 'merma',
      lineas: [{ presentacion: pre1, piezas: 7 }],
    });
    await operacion({
      tipo: 'merma',
      borrada: true,
      lineas: [{ presentacion: pre1, piezas: 80 }],
    });

    // ---- Retiro de merma
    await operacion({
      tipo: 'retiro_merma',
      estado: 'autorizado',
      lineas: [
        { presentacion: pre2, piezas: 2 },
        { presentacion: pre3, piezas: 3 },
      ],
    });
    await operacion({
      tipo: 'retiro_merma',
      estado: 'pendiente',
      lineas: [{ presentacion: pre1, piezas: 50 }],
    });
    await operacion({
      tipo: 'retiro_merma',
      estado: 'rechazado',
      lineas: [{ presentacion: pre1, piezas: 60 }],
    });

    // ---- Promociones
    await venta({
      clienteId: clienteA,
      vendedor: juan,
      lineas: [
        { presentacion: pre1, cantidad: 10, promo: 3 },
        { presentacion: pre2, cantidad: 5, promo: 0 },
        { presentacion: pre3, cantidad: 1, promo: 70, borrada: true },
      ],
    });
    await venta({
      clienteId: prospectoB,
      vendedor: null,
      lineas: [{ presentacion: pre3, cantidad: 1, promo: 2 }],
    });
    await venta({
      clienteId: clienteA,
      vendedor: juan,
      borrada: true,
      lineas: [{ presentacion: pre1, cantidad: 1, promo: 60 }],
    });
    await proceso({
      tipo: 'promocion',
      cliente: clienteA,
      lineas: [{ presentacion: pre2, sentido: 'entregado', piezas: 4 }],
    });

    // ---- Consumo
    await movimiento({
      tipo: 'consumo',
      lineas: [
        { presentacion: pre1, sentido: 'entregado', piezas: 2 },
        { presentacion: pre2, sentido: 'entregado', piezas: 1 },
      ],
    });
    await operacion({
      tipo: 'consumo',
      lineas: [{ presentacion: pre1, piezas: 3 }],
    });
    await operacion({
      tipo: 'consumo',
      sucursal: idRq,
      lineas: [{ presentacion: pre1, piezas: 10 }],
    });
    await proceso({
      tipo: 'consumo',
      vendedor: juan,
      lineas: [{ presentacion: pre1, sentido: 'entregado', piezas: 4 }],
    });

    // ---- Produccion/Compras
    await operacion({
      tipo: 'entrada',
      lineas: [
        { presentacion: pre1, piezas: 11 },
        { presentacion: pre3, piezas: 5 },
      ],
    });
    await operacion({
      tipo: 'entrada',
      borrada: true,
      lineas: [{ presentacion: pre1, piezas: 77 }],
    });
    await operacion({
      tipo: 'envio',
      lineas: [{ presentacion: pre1, piezas: 99 }],
    });
  });

  afterAll(async () => {
    await db
      .deleteFrom('movimiento_inventario_linea')
      .where('movimiento_id', 'in', movimientoIds)
      .execute();
    await db
      .deleteFrom('movimiento_inventario')
      .where('id', 'in', movimientoIds)
      .execute();
    await db
      .deleteFrom('proceso_oficina_linea')
      .where('proceso_id', 'in', procesoIds)
      .execute();
    await db
      .deleteFrom('proceso_oficina')
      .where('id', 'in', procesoIds)
      .execute();
    await db
      .deleteFrom('operacion_almacen_linea')
      .where('operacion_id', 'in', operacionIds)
      .execute();
    await db
      .deleteFrom('operacion_almacen')
      .where('id', 'in', operacionIds)
      .execute();
    await db
      .deleteFrom('venta_nota_detalle')
      .where('venta_nota_id', 'in', notaIds)
      .execute();
    await db.deleteFrom('venta_nota').where('id', 'in', notaIds).execute();
    await db.deleteFrom('cliente').where('id', 'in', clienteIds).execute();
    await db.deleteFrom('motivo_merma').where('id', 'in', motivoIds).execute();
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
    await db.deleteFrom('sucursal').where('codigo', 'in', [RP, RQ]).execute();
    await app.close();
  });

  const nombre = (x: string) => `${x} ${SUFIJO}`;
  const ordenados = (r: Resp<Fila>, k: string) =>
    r.renglones.map((f) => f[k] as number).sort((a, b) => a - b);

  describe('permisos y alcance', () => {
    it.each([
      'merma',
      'retiro-merma',
      'promociones',
      'consumo',
      'produccion-compras',
    ])('%s: sin permiso 403; atado a otra sucursal 403', async (ruta) => {
      await pedir(cookieSinPermiso, ruta, {}).expect(403);
      await pedir(cookieRp, ruta, { sucursal: RQ }).expect(403);
      await pedir(cookieRp, ruta, { sucursal: RP }).expect(200);
    });

    it('fecha futura 400', async () => {
      await pedir(cookieGeneral, 'merma', { hasta: '2999-01-01' }).expect(400);
    });
  });

  describe('merma', () => {
    it('une app, Procesos y Registro, un renglon por registro, sin borrados', async () => {
      const r = await leer('merma', { sucursal: RP });
      expect(r.renglones).toHaveLength(5);
      expect(r.total).toBe(25);
      expect(r.tope).toBeNull();
      const porCantidad = (n: number) =>
        r.renglones.find((f) => f.cantidad === n)!;
      const app1 = porCantidad(3);
      expect(app1).toMatchObject({
        origen: 'app',
        fecha: DIA,
        sucursalCodigo: RP,
        cliente: nombre('Cobach'),
        usuario: nombre('Juan'),
        recibida: `${nombre('Horchata rpi')} 1 L × 3`,
        cambiada: `${nombre('Horchata rpi')} 500 ml × 2`,
        causa: nombre('Caducado'),
      });
      expect(porCantidad(4)).toMatchObject({
        cliente: 'Vehículo',
        cambiada: 'N/A',
        causa: nombre('Derrame'),
      });
      expect(porCantidad(5)).toMatchObject({
        origen: 'procesos',
        usuario: `e2e-rpi-gen-${SUFIJO}`,
        causa: nombre('Derrame'),
        cliente: nombre('Cobach'),
        cambiada: `${nombre('Horchata rpi')} 1 L × 5`,
      });
      expect(porCantidad(6)).toMatchObject({
        origen: 'procesos',
        cliente: 'Almacén',
        usuario: nombre('Juan'),
        // Una merma de Procesos de antes de pedir la causa.
        causa: 'Sin causa',
      });
      expect(porCantidad(7)).toMatchObject({
        origen: 'registro',
        cliente: 'Almacén',
        usuario: `e2e-rpi-gen-${SUFIJO}`,
        causa: nombre('Caducado'),
      });
    });

    it('recibida=1 deja solo las de cliente', async () => {
      const r = await leer('merma', { sucursal: RP, recibida: '1' });
      expect(ordenados(r, 'cantidad')).toEqual([3, 5]);
      expect(r.total).toBe(8);
    });

    it('causas filtra por motivo; "Sin causa" solo sin filtro', async () => {
      const r = await leer('merma', { sucursal: RP, causas: m1 });
      expect(ordenados(r, 'cantidad')).toEqual([3, 7]);
      const dos = await leer('merma', { sucursal: RP, causas: `${m1},${m2}` });
      expect(ordenados(dos, 'cantidad')).toEqual([3, 4, 5, 7]);
    });

    it('persona vendedor y persona usuario', async () => {
      const v = await leer('merma', { sucursal: RP, persona: `v:${juan}` });
      expect(ordenados(v, 'cantidad')).toEqual([3, 4, 6]);
      const u = await leer('merma', {
        sucursal: RP,
        persona: `u:${generalId}`,
      });
      expect(ordenados(u, 'cantidad')).toEqual([5, 7]);
      const otro = await leer('merma', {
        sucursal: RP,
        persona: `u:${atadoId}`,
      });
      expect(otro.renglones).toHaveLength(0);
    });

    it('cliente filtra', async () => {
      const r = await leer('merma', { sucursal: RP, cliente: clienteA });
      expect(ordenados(r, 'cantidad')).toEqual([3, 5]);
    });
  });

  describe('retiro de merma', () => {
    it('solo autorizados, una fila por linea', async () => {
      const r = await leer('retiro-merma', { sucursal: RP });
      expect(r.total).toBe(5);
      expect(r.renglones).toHaveLength(2);
      expect(r.renglones).toContainEqual({
        fecha: DIA,
        sucursalCodigo: RP,
        usuario: `e2e-rpi-gen-${SUFIJO}`,
        producto: `${nombre('Horchata rpi')} 500 ml`,
        cantidad: 2,
      });
    });

    it('productos y persona filtran', async () => {
      const p = await leer('retiro-merma', { sucursal: RP, productos: p2 });
      expect(p.total).toBe(3);
      const v = await leer('retiro-merma', {
        sucursal: RP,
        persona: `v:${juan}`,
      });
      expect(v.renglones).toHaveLength(0);
      const u = await leer('retiro-merma', {
        sucursal: RP,
        persona: `u:${generalId}`,
      });
      expect(u.total).toBe(5);
    });
  });

  describe('promociones', () => {
    it('ventas y Procesos; sin lineas ni ventas borradas; sin regalo no sale', async () => {
      const r = await leer('promociones', { sucursal: RP });
      expect(r.total).toBe(9);
      expect(ordenados(r, 'cantidad')).toEqual([2, 3, 4]);
      expect(r.renglones).toContainEqual({
        fecha: DIA,
        sucursalCodigo: RP,
        usuario: nombre('Juan'),
        cliente: nombre('Cobach'),
        esProspecto: false,
        producto: nombre('Horchata rpi'),
        presentacion: '1 L',
        cantidad: 3,
      });
      const admin = r.renglones.find((f) => f.cantidad === 2)!;
      expect(admin).toMatchObject({
        usuario: 'Administración',
        esProspecto: true,
        cliente: nombre('Nuevo'),
      });
    });

    it('tipoCliente, persona, producto y presentacion', async () => {
      const pros = await leer('promociones', {
        sucursal: RP,
        tipoCliente: 'prospecto',
      });
      expect(pros.total).toBe(2);
      const cli = await leer('promociones', {
        sucursal: RP,
        tipoCliente: 'cliente',
      });
      expect(cli.total).toBe(7);
      const v = await leer('promociones', {
        sucursal: RP,
        persona: `v:${juan}`,
      });
      expect(v.total).toBe(3);
      const u = await leer('promociones', {
        sucursal: RP,
        persona: `u:${generalId}`,
      });
      expect(u.total).toBe(4);
      const pres = await leer('promociones', {
        sucursal: RP,
        presentaciones: pre2,
      });
      expect(pres.total).toBe(4);
      const prod = await leer('promociones', { sucursal: RP, productos: p2 });
      expect(prod.total).toBe(2);
    });
  });

  describe('consumo', () => {
    it('resumido suma por dia, sucursal y tamano', async () => {
      const r = await leer('consumo', { sucursal: RP, vista: 'resumido' });
      expect(r.total).toBe(10);
      expect(r.renglones).toEqual([
        { fecha: DIA, sucursalCodigo: RP, volumen: '500 ml', cantidad: 1 },
        { fecha: DIA, sucursalCodigo: RP, volumen: '1 L', cantidad: 9 },
      ]);
      const todas = await leer('consumo', { vista: 'resumido' });
      expect(todas.renglones).toContainEqual({
        fecha: DIA,
        sucursalCodigo: RQ,
        volumen: '1 L',
        cantidad: 10,
      });
    });

    it('resumido ignora persona y productos, admite presentaciones', async () => {
      const r = await leer('consumo', {
        sucursal: RP,
        vista: 'resumido',
        persona: `v:${juan}`,
        productos: p2,
      });
      expect(r.total).toBe(10);
      const p = await leer('consumo', {
        sucursal: RP,
        vista: 'resumido',
        presentaciones: pre2,
      });
      expect(p.total).toBe(1);
    });

    it('detallado une las tres fuentes y filtra', async () => {
      const r = await leer('consumo', { sucursal: RP, vista: 'detallado' });
      expect(r.renglones).toHaveLength(4);
      expect(r.total).toBe(10);
      expect(r.renglones).toContainEqual({
        fecha: DIA,
        sucursalCodigo: RP,
        usuario: nombre('Juan'),
        producto: nombre('Horchata rpi'),
        presentacion: '500 ml',
        cantidad: 1,
      });
      const v = await leer('consumo', {
        sucursal: RP,
        vista: 'detallado',
        persona: `v:${juan}`,
      });
      expect(v.total).toBe(7);
      const u = await leer('consumo', {
        sucursal: RP,
        vista: 'detallado',
        persona: `u:${generalId}`,
      });
      expect(u.total).toBe(3);
      const prod = await leer('consumo', {
        sucursal: RP,
        vista: 'detallado',
        productos: p2,
      });
      expect(prod.renglones).toHaveLength(0);
    });
  });

  describe('produccion/compras', () => {
    it('una fila por linea de entrada viva; sin envios', async () => {
      const r = await leer('produccion-compras', { sucursal: RP });
      expect(r.total).toBe(16);
      expect(r.renglones).toHaveLength(2);
      expect(r.renglones).toContainEqual({
        fecha: DIA,
        sucursalCodigo: RP,
        usuario: `e2e-rpi-gen-${SUFIJO}`,
        producto: nombre('Jamaica rpi'),
        presentacion: '1 L',
        cantidad: 5,
      });
    });

    it('productos y presentaciones filtran', async () => {
      const p = await leer('produccion-compras', {
        sucursal: RP,
        productos: p2,
      });
      expect(p.total).toBe(5);
      const pr = await leer('produccion-compras', {
        sucursal: RP,
        presentaciones: pre1,
      });
      expect(pr.total).toBe(11);
    });
  });
});
