import { Inject, Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { DB_CONNECTION, type Database } from '../../database/database.tokens';
import type { DB } from '../../database/schema';
import { buscarSucursalUsuario } from '../sucursales/buscar-sucursal-usuario';
import { aNumero } from '../sincronizacion/dinero';
import type { OrigenUbicacion } from './ubicacion-origen';

export type TipoCliente = 'cliente' | 'prospecto';
export type TipoFiltro = TipoCliente | 'todos';

export interface ClienteResumen {
  id: string;
  nombre: string;
  telefono: string;
  tipo: TipoCliente;
  tipoNegocio: string | null;
  sucursalCodigo: string;
}

export interface OverridePrecio {
  presentacionId: string;
  precio: number;
  vigenteDesde: string;
}

export interface ClienteDetalle {
  id: string;
  nombre: string;
  /**
   * `null` solo en un prospecto que nacio en la app (T-40): el vendedor captura
   * la ubicacion, no la direccion. El administrador lo completa al convertirlo
   * en cliente — un `cliente` sin domicilio lo frena
   * `ck_cliente_domicilio_obligatorio`.
   */
  domicilio: string | null;
  telefono: string;
  encargado: string | null;
  factura: boolean;
  tipo: TipoCliente;
  tipoNegocioId: string | null;
  /**
   * `null` solo en un prospecto que nacio en la app (T-40): el precio es del
   * administrador a proposito, no del vendedor. Ver
   * `ck_cliente_lista_precio_obligatoria`.
   */
  listaPrecioId: string | null;
  pctComision: number | null;
  plazoCreditoDias: number | null;
  lat: number | null;
  lng: number | null;
  /**
   * T-72 (D3): de donde salio la coordenada (`'gps'`, `'geocodificada'`,
   * `'manual'`), o `null` si no hay. El portal pinta la etiqueta con esto.
   */
  ubicacionOrigen: OrigenUbicacion | null;
  comentarios: string | null;
  sucursalId: string;
  sucursalCodigo: string;
  /**
   * ¿Tiene foto del lugar? (T-40)
   *
   * Un booleano y **no** el nombre del archivo a proposito: ese nombre es la
   * clave de idempotencia de la operacion del push, y el portal no tiene por que
   * conocer las claves internas de la sincronizacion. Lo unico que necesita
   * saber es si hay algo que pedirle a `GET /clientes/:id/foto` — si no, no
   * dibuja hueco.
   */
  tieneFoto: boolean;
  /** Cuando la recibio el servidor, en ISO. `null` si no hay foto. */
  fotoSubidaEn: string | null;
  overridesPrecio: OverridePrecio[];
  /**
   * T-74 (D14): ISO de la primera nota viva del cliente, `null` si nunca le
   * han vendido. Lo fija el servidor al proyectar la venta.
   */
  primeraVentaEn: string | null;
}

/** Los campos de `cliente` que escriben `crear()`/`actualizar()`, en snake_case (columnas). */
export interface DatosClienteBase {
  nombre: string;
  domicilio: string;
  telefono: string;
  encargado: string | null;
  factura: boolean;
  tipo_negocio_id: string | null;
  lista_precio_id: string;
  pct_comision: number | null;
  plazo_credito_dias: number | null;
  lat: number | null;
  lng: number | null;
  /** T-72: lo calcula `origenAlGuardar`; la base exige nulo si y solo si `lat` es nula. */
  ubicacion_origen: OrigenUbicacion | null;
  comentarios: string | null;
}

/**
 * Lo que escribe `actualizar()`. T-72: sin `lat`/`lng`/`ubicacion_origen`, la
 * coordenada de la fila no se toca (el formulario no la cambio).
 */
export type CambiosCliente =
  DatosClienteBase | Omit<DatosClienteBase, 'lat' | 'lng' | 'ubicacion_origen'>;

interface FilaResumen {
  id: string;
  nombre: string;
  telefono: string;
  tipo: string;
  tipo_negocio_nombre: string | null;
  codigo: string;
}

function aResumen(fila: FilaResumen): ClienteResumen {
  return {
    id: fila.id,
    nombre: fila.nombre,
    telefono: fila.telefono,
    tipo: fila.tipo as TipoCliente,
    tipoNegocio: fila.tipo_negocio_nombre,
    sucursalCodigo: fila.codigo,
  };
}

interface FilaDetalle {
  id: string;
  nombre: string;
  domicilio: string | null;
  telefono: string;
  encargado: string | null;
  factura: boolean;
  tipo: string;
  tipo_negocio_id: string | null;
  lista_precio_id: string | null;
  pct_comision: string | null;
  plazo_credito_dias: number | null;
  lat: string | null;
  lng: string | null;
  ubicacion_origen: string | null;
  comentarios: string | null;
  sucursal_id: string;
  codigo: string;
  foto_archivo: string | null;
  foto_subida_en: Date | null;
  primera_venta_en: Date | null;
}

interface FilaOverride {
  presentacion_id: string;
  precio: string;
  vigente_desde: string;
}

function aDetalle(
  fila: FilaDetalle,
  overrides: FilaOverride[],
): ClienteDetalle {
  return {
    id: fila.id,
    nombre: fila.nombre,
    domicilio: fila.domicilio,
    telefono: fila.telefono,
    encargado: fila.encargado,
    factura: fila.factura,
    tipo: fila.tipo as TipoCliente,
    tipoNegocioId: fila.tipo_negocio_id,
    listaPrecioId: fila.lista_precio_id,
    pctComision: aNumero(fila.pct_comision),
    plazoCreditoDias: fila.plazo_credito_dias,
    lat: aNumero(fila.lat),
    lng: aNumero(fila.lng),
    // El check de la base garantiza que solo llega uno de los tres o null.
    ubicacionOrigen: fila.ubicacion_origen as OrigenUbicacion | null,
    comentarios: fila.comentarios,
    sucursalId: fila.sucursal_id,
    sucursalCodigo: fila.codigo,
    tieneFoto: fila.foto_archivo !== null,
    fotoSubidaEn: fila.foto_subida_en?.toISOString() ?? null,
    overridesPrecio: overrides.map((o) => ({
      presentacionId: o.presentacion_id,
      precio: aNumero(o.precio) ?? 0,
      vigenteDesde: o.vigente_desde,
    })),
    primeraVentaEn: fila.primera_venta_en?.toISOString() ?? null,
  };
}

const COLUMNAS_RESUMEN = [
  'cliente.id',
  'cliente.nombre',
  'cliente.telefono',
  'cliente.tipo',
  'tipo_negocio.nombre as tipo_negocio_nombre',
  'sucursal.codigo',
] as const;

const COLUMNAS_DETALLE = [
  'cliente.id',
  'cliente.nombre',
  'cliente.domicilio',
  'cliente.telefono',
  'cliente.encargado',
  'cliente.factura',
  'cliente.tipo',
  'cliente.tipo_negocio_id',
  'cliente.lista_precio_id',
  'cliente.pct_comision',
  'cliente.plazo_credito_dias',
  'cliente.lat',
  'cliente.lng',
  'cliente.ubicacion_origen',
  'cliente.comentarios',
  'cliente.primera_venta_en',
  'cliente.sucursal_id',
  'sucursal.codigo',
  // T-40: no viajan al portal tal cual (`aDetalle` los convierte en `tieneFoto`
  // y `fotoSubidaEn`); se leen aqui para no hacer una consulta de mas solo para
  // saber si hay que dibujar la miniatura.
  'cliente.foto_archivo',
  'cliente.foto_subida_en',
] as const;

@Injectable()
export class ClientesRepository {
  constructor(@Inject(DB_CONNECTION) private readonly db: Database) {}

  async listar(tipo: TipoFiltro): Promise<ClienteResumen[]> {
    let query = this.db
      .selectFrom('cliente')
      .innerJoin('sucursal', 'sucursal.id', 'cliente.sucursal_id')
      .leftJoin('tipo_negocio', 'tipo_negocio.id', 'cliente.tipo_negocio_id')
      .select(COLUMNAS_RESUMEN)
      .where('cliente.deleted_at', 'is', null);
    if (tipo !== 'todos') {
      query = query.where('cliente.tipo', '=', tipo);
    }
    const filas = await query
      .orderBy('sucursal.codigo')
      .orderBy('cliente.nombre')
      .execute();
    return filas.map(aResumen);
  }

  async listarPorCodigoSucursal(
    codigo: string,
    tipo: TipoFiltro,
  ): Promise<ClienteResumen[]> {
    let query = this.db
      .selectFrom('cliente')
      .innerJoin('sucursal', 'sucursal.id', 'cliente.sucursal_id')
      .leftJoin('tipo_negocio', 'tipo_negocio.id', 'cliente.tipo_negocio_id')
      .select(COLUMNAS_RESUMEN)
      .where('cliente.deleted_at', 'is', null)
      .where('sucursal.codigo', '=', codigo);
    if (tipo !== 'todos') {
      query = query.where('cliente.tipo', '=', tipo);
    }
    const filas = await query.orderBy('cliente.nombre').execute();
    return filas.map(aResumen);
  }

  /**
   * El detalle completo: campos base + overrides VIGENTES (mismo `DISTINCT
   * ON` que `PreciosRepository.listarVigentes` de T-18, sin `sucursal_id`
   * porque el cliente ya pertenece a una sola) .
   * Dos consultas en vez de un solo `LEFT JOIN` gigante: los overrides son
   * una coleccion (0..N filas), y mezclarlas con la fila de
   * `cliente` en un solo `SELECT` obligaria a deduplicar en memoria.
   */
  async obtener(id: string): Promise<ClienteDetalle | undefined> {
    const fila = await this.db
      .selectFrom('cliente')
      .innerJoin('sucursal', 'sucursal.id', 'cliente.sucursal_id')
      .select(COLUMNAS_DETALLE)
      .where('cliente.id', '=', id)
      .where('cliente.deleted_at', 'is', null)
      .executeTakeFirst();

    if (!fila) return undefined;

    const overrides = await sql<FilaOverride>`
      select distinct on (presentacion_id)
        presentacion_id, precio, vigente_desde::text as vigente_desde
      from cliente_precio
      where cliente_id = ${id}
        and deleted_at is null
        and vigente_desde <= current_date
      order by presentacion_id, vigente_desde desc
    `.execute(this.db);

    return aDetalle(fila, overrides.rows);
  }

  /**
   * ¿Existe ese tipo de negocio y sigue vivo? (T-40)
   *
   * Se consulta en vez de dejar que reviente la llave foranea porque un `23503`
   * dentro de la transaccion del `push` la aborta entera, y para entonces ya no
   * se puede distinguir **que** falto ni responder un rechazo con motivo. Aqui
   * es una lectura barata con la misma `trx`, antes de escribir nada.
   *
   * Filtra `deleted_at` a proposito: un tipo de negocio dado de baja no se puede
   * asignar, aunque la fila siga existiendo (el portal nunca borra fisico).
   */
  async tipoNegocioVigente(
    tipoNegocioId: string,
    trx: Transaction<DB>,
  ): Promise<boolean> {
    const fila = await trx
      .selectFrom('tipo_negocio')
      .select('id')
      .where('id', '=', tipoNegocioId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    return fila !== undefined;
  }

  /**
   * Inserta un prospecto que nacio en la app (T-40), **dentro de la transaccion
   * de quien llama**.
   *
   * No abre la suya: el prospecto tiene que entrar o salir **junto con** la fila
   * del buzon de `sync_operacion` (ADR-0009 §2.3). Mismo patron que
   * `VentasRepository` de T-16.
   *
   * Sin `lista_precio_id`, sin `pct_comision`
   * y sin `plazo_credito_dias`: son decisiones del administrador, no del
   * vendedor, y los dos primeros ahora aceptan nulo solo para un prospecto
   * (`ck_cliente_domicilio_obligatorio`, `ck_cliente_lista_precio_obligatoria`).
   * El `domicilio` llega desde T-72 cuando el vendedor lo escribio (obligatorio
   * en la tablet sin GPS).
   *
   * `lat`/`lng` van como texto y no como numero, igual que en `crear()`: el
   * driver `pg` quiere `numeric` en texto y pasar por un `number` es la puerta a
   * un redondeo que nadie pidio.
   */
  async insertarProspecto(
    datos: {
      id: string;
      nombre: string;
      telefono: string;
      encargado: string | null;
      tipoNegocioId: string | null;
      comentarios: string | null;
      domicilio: string | null;
      lat: number | null;
      lng: number | null;
      sucursalId: string;
    },
    trx: Transaction<DB>,
  ): Promise<{ id: string }> {
    return trx
      .insertInto('cliente')
      .values({
        id: datos.id,
        nombre: datos.nombre,
        // T-72 (D2): la direccion que escribio el vendedor, o null.
        domicilio: datos.domicilio,
        telefono: datos.telefono,
        encargado: datos.encargado,
        // El default de la columna es `false`, pero se escribe explicito: que un
        // prospecto no lleve factura es una decision, no una omision.
        factura: false,
        tipo: 'prospecto',
        tipo_negocio_id: datos.tipoNegocioId,
        lista_precio_id: null,
        comentarios: datos.comentarios,
        lat: datos.lat?.toString() ?? null,
        lng: datos.lng?.toString() ?? null,
        // T-72 (D2): la coordenada de un alta de la app solo puede ser del GPS.
        ubicacion_origen: datos.lat !== null ? 'gps' : null,
        sucursal_id: datos.sucursalId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
  }

  /**
   * Alta: cliente y overrides de precio en una sola
   * transaccion (D4 del spec) -- mismo criterio que
   * `ProductosRepository.crear` de T-10 (producto + presentaciones juntos).
   * `cliente_id` es nuevo en esta transaccion, asi que
   * `uq_cliente_precio_vigencia` no puede chocar todavia: a diferencia de `actualizar()` (Task 7), aqui no hace
   * falta `on conflict`.
   */
  async crear(
    datos: DatosClienteBase & {
      tipo: TipoCliente;
      sucursal_id: string;
      altaUsuarioId: string;
    },
    overridesPrecio: { presentacionId: string; precio: number }[],
    vigenteDesde: string,
  ): Promise<ClienteDetalle> {
    const id = await this.db.transaction().execute(async (trx) => {
      const cliente = await trx
        .insertInto('cliente')
        .values({
          nombre: datos.nombre,
          domicilio: datos.domicilio,
          telefono: datos.telefono,
          encargado: datos.encargado,
          factura: datos.factura,
          tipo: datos.tipo,
          tipo_negocio_id: datos.tipo_negocio_id,
          lista_precio_id: datos.lista_precio_id,
          pct_comision: datos.pct_comision?.toString() ?? null,
          plazo_credito_dias: datos.plazo_credito_dias,
          lat: datos.lat?.toString() ?? null,
          lng: datos.lng?.toString() ?? null,
          ubicacion_origen: datos.ubicacion_origen,
          comentarios: datos.comentarios,
          sucursal_id: datos.sucursal_id,
          // T-51: solo un CLIENTE tiene alta; un prospecto la tendra al convertirse.
          alta_cliente_en: datos.tipo === 'cliente' ? sql<Date>`now()` : null,
          alta_cliente_usuario_id:
            datos.tipo === 'cliente' ? datos.altaUsuarioId : null,
        })
        .returning('id')
        .executeTakeFirstOrThrow();

      if (overridesPrecio.length > 0) {
        await trx
          .insertInto('cliente_precio')
          .values(
            overridesPrecio.map((o) => ({
              cliente_id: cliente.id,
              presentacion_id: o.presentacionId,
              precio: o.precio.toString(),
              vigente_desde: vigenteDesde,
            })),
          )
          .execute();
      }

      return cliente.id;
    });

    // Fuera de la transaccion: `obtener()` ya sabe leer los overrides,
    // y reusarlo evita duplicar esa lectura dentro de la transaccion.
    return (await this.obtener(id))!;
  }

  /**
   * Edición: datos base + overrides, todo en una transaccion. A diferencia de
   * `crear()`, aqui SI puede haber conflicto (el cliente ya existe), asi que
   * los overrides usan `on conflict` en vez de un `insert` liso.
   */
  async actualizar(
    id: string,
    cambios: CambiosCliente,
    overridesPrecio: { presentacionId: string; precio: number | null }[],
    vigenteDesde: string,
  ): Promise<ClienteDetalle> {
    await this.db.transaction().execute(async (trx) => {
      await trx
        .updateTable('cliente')
        .set({
          nombre: cambios.nombre,
          domicilio: cambios.domicilio,
          telefono: cambios.telefono,
          encargado: cambios.encargado,
          factura: cambios.factura,
          tipo_negocio_id: cambios.tipo_negocio_id,
          lista_precio_id: cambios.lista_precio_id,
          pct_comision: cambios.pct_comision?.toString() ?? null,
          plazo_credito_dias: cambios.plazo_credito_dias,
          ...('lat' in cambios
            ? {
                lat: cambios.lat?.toString() ?? null,
                lng: cambios.lng?.toString() ?? null,
                ubicacion_origen: cambios.ubicacion_origen,
              }
            : {}),
          comentarios: cambios.comentarios,
        })
        .where('id', '=', id)
        .executeTakeFirstOrThrow();

      for (const override of overridesPrecio) {
        if (override.precio === null) {
          // Da de baja TODAS las filas activas de este par (cliente,
          // presentacion), no solo la de HOY: `vigenteDesde` en todo este
          // sistema es siempre "hoy" (el formulario no ofrece programar un
          // cambio a futuro), asi que nunca deberia haber mas de una fila
          // simultaneamente activa para el mismo par. Si el override se
          // guardo en un dia anterior, esa fila vieja sigue con
          // `deleted_at is null` y `obtener()` (que lee
          // `vigente_desde <= current_date`) la volveria a mostrar aunque el
          // usuario acabe de "quitarla" -- limpiar solo la fila de hoy dejaba
          // ese caso sin forma de borrarse desde la UI.
          await trx
            .updateTable('cliente_precio')
            .set({ deleted_at: new Date() })
            .where('cliente_id', '=', id)
            .where('presentacion_id', '=', override.presentacionId)
            .where('deleted_at', 'is', null)
            .execute();
          continue;
        }

        await trx
          .insertInto('cliente_precio')
          .values({
            cliente_id: id,
            presentacion_id: override.presentacionId,
            precio: override.precio.toString(),
            vigente_desde: vigenteDesde,
          })
          .onConflict((oc) =>
            oc.constraint('uq_cliente_precio_vigencia').doUpdateSet({
              precio: (override.precio as number).toString(),
              // uq_cliente_precio_vigencia (a diferencia de
              // uq_vehiculo_nombre_sucursal de T-11) tampoco excluye
              // `deleted_at`: la fila de HOY que el bloque de arriba
              // acaba de dar de baja sigue ocupando (cliente_id,
              // presentacion_id, vigente_desde). Sin resetear
              // `deleted_at` aqui, un alta-baja-alta el mismo dia deja el
              // precio nuevo invisible para `obtener()` aunque el PATCH
              // responda 200.
              deleted_at: null,
            }),
          )
          .execute();
      }
    });

    return (await this.obtener(id))!;
  }

  async eliminar(id: string): Promise<void> {
    await this.db
      .updateTable('cliente')
      .set({ deleted_at: new Date() })
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
  }

  /**
   * Un solo sentido (Prospecto -> Cliente, nunca al reves): el servicio ya
   * verifico `tipo` antes, pero otra conversion simultanea pudo ganar: el
   * `UPDATE` exige `tipo = 'prospecto'` para no pisar la atribucion del
   * ganador. Devuelve `null` si ya no era prospecto (0 filas).
   */
  async convertirACliente(
    id: string,
    usuarioId: string,
  ): Promise<ClienteDetalle | null> {
    const res = await this.db
      .updateTable('cliente')
      // T-51: la fecha de alta como cliente es la de la conversion, no la del prospecto.
      .set({
        tipo: 'cliente',
        alta_cliente_en: sql<Date>`now()`,
        alta_cliente_usuario_id: usuarioId,
        // Un cliente nace con 7 dias de credito (el cliente, 2026-11-26); 0 se respeta.
        plazo_credito_dias: sql<number>`coalesce(plazo_credito_dias, 7)`,
      })
      .where('id', '=', id)
      .where('tipo', '=', 'prospecto')
      .executeTakeFirst();

    if (Number(res.numUpdatedRows) === 0) return null;
    return (await this.obtener(id))!;
  }

  /**
   * Lo minimo para geocodificar (T-72): domicilio, si ya tiene coordenada y de
   * que sucursal es (para el alcance del portal). `undefined` si no existe o
   * esta dado de baja.
   */
  async ubicacionDe(
    id: string,
  ): Promise<
    | { domicilio: string | null; lat: number | null; sucursalCodigo: string }
    | undefined
  > {
    const fila = await this.db
      .selectFrom('cliente')
      .innerJoin('sucursal', 'sucursal.id', 'cliente.sucursal_id')
      .select(['cliente.domicilio', 'cliente.lat', 'sucursal.codigo'])
      .where('cliente.id', '=', id)
      .where('cliente.deleted_at', 'is', null)
      .executeTakeFirst();
    if (!fila) return undefined;
    return {
      domicilio: fila.domicilio,
      lat: aNumero(fila.lat),
      sucursalCodigo: fila.codigo,
    };
  }

  /**
   * Anota la coordenada que dio Google (T-72, D5). Devuelve `false` si no
   * escribio nada.
   *
   * - `where lat is null`: si la oficina capturo una coordenada mientras Google
   *   respondia, gana la de la oficina. Es la unica proteccion contra esa
   *   carrera, y por eso vive en el `where` y no en una lectura previa.
   * - `updated_at = now()` explicito (el trigger tambien lo haria): es lo que
   *   hace que la coordenada baje sola en el siguiente pull incremental.
   */
  async guardarGeocodificada(
    id: string,
    lat: number,
    lng: number,
  ): Promise<boolean> {
    const res = await this.db
      .updateTable('cliente')
      .set({
        lat: lat.toString(),
        lng: lng.toString(),
        ubicacion_origen: 'geocodificada',
        updated_at: sql<Date>`now()`,
      })
      .where('id', '=', id)
      .where('lat', 'is', null)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    return Number(res.numUpdatedRows) > 0;
  }

  /** Delegado al helper compartido (D9 del plan, Task 2). */
  async buscarSucursalUsuario(
    usuarioId: string,
  ): Promise<{ id: string | null; codigo: string | null } | undefined> {
    return buscarSucursalUsuario(this.db, usuarioId);
  }
}
