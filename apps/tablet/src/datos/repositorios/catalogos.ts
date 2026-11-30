import type { BaseDatos, ValorSQL } from '../base-datos';
import type { MantenimientoVehiculoPull } from '@/sincronizacion/contrato';
import { aplicarSnapshotMantenimientos } from './mantenimientos';
import type { DepsRepositorio } from './deps';
import { enTransaccion } from './deps';
import type {
  CampoEgreso,
  Cliente,
  ClientePrecio,
  FechaISO,
  MomentoISO,
  MotivoMerma,
  MotivoVisita,
  NotaAsignada,
  NotaPendiente,
  Presentacion,
  Promocion,
  Producto,
  RutaDia,
  Sucursal,
  TipoNegocio,
  Vehiculo,
  Vendedor,
} from '../tipos';
import { aplicarSnapshotCargas, type FilaCargaPull } from './cargas';
import { aplicarSnapshotRutas, type FilaRutaPull } from './rutas';

/**
 * Snapshot de catalogos tal como lo entrega el `pull` de T-07.
 * Cada fila llega **sin** `sincronizado_en`: lo pone el repositorio.
 *
 * Todas las colecciones son opcionales porque el pull es **incremental**: una
 * sincronizacion de media manana suele traer solo lo que cambio, y a veces
 * nada. Obligar a mandar listas vacias haria que quien llame se equivocara al
 * primer descuido.
 */
export interface SnapshotCatalogos {
  sucursales?: Omit<Sucursal, 'sincronizado_en'>[];
  /**
   * T-27: `control_inventario` (pieza 1) y `consumo_diario_max` (pieza 2) son
   * opcionales aqui: un servidor anterior no los manda y el login sin red no los
   * conoce. Ausentes, el upsert conserva lo que habia (0 y 1 en una fila nueva);
   * ver NO_BORRAR_CON_NULO.
   */
  vendedores?: (Omit<Vendedor, 'sincronizado_en' | 'control_inventario' | 'consumo_diario_max'> &
    Partial<Pick<Vendedor, 'control_inventario' | 'consumo_diario_max'>>)[];
  vehiculos?: Omit<Vehiculo, 'sincronizado_en'>[];
  productos?: Omit<Producto, 'sincronizado_en'>[];
  presentaciones?: Omit<Presentacion, 'sincronizado_en'>[];
  /**
   * `foto_subida_en` (T-39) y `ubicacion_origen` (T-72) son opcionales aqui (un
   * servidor anterior no los manda; el upsert escribe `null`) y
   * `foto_cache_subida_en` no viene nunca del pull.
   */
  clientes?: (Omit<
    Cliente,
    'sincronizado_en' | 'foto_subida_en' | 'foto_cache_subida_en' | 'ubicacion_origen'
  > &
    Partial<Pick<Cliente, 'foto_subida_en' | 'ubicacion_origen'>>)[];
  /** T-40. Coleccion nueva del `pull`: el desplegable de la pantalla de prospectos. */
  tiposNegocio?: Omit<TipoNegocio, 'sincronizado_en'>[];
  /** T-39. Coleccion nueva del pull: el catalogo de la pantalla de visita. Baja como bandera. */
  motivosVisita?: Omit<MotivoVisita, 'sincronizado_en'>[];
  /** Rediseño pieza 4. Coleccion nueva del pull: los motivos de merma. Baja como bandera. */
  motivosMerma?: Omit<MotivoMerma, 'sincronizado_en'>[];
  /** T-30/T-31. Coleccion nueva del pull: el catalogo de la pantalla Gastos. Baja como bandera. */
  camposEgreso?: Omit<CampoEgreso, 'sincronizado_en'>[];
  precios?: Omit<ClientePrecio, 'sincronizado_en'>[];
  /** `detalle_json` (rediseño pieza 7) es opcional: ausente, el upsert escribe `null`. */
  notas?: (Omit<NotaPendiente, 'sincronizado_en' | 'detalle_json'> &
    Partial<Pick<NotaPendiente, 'detalle_json'>>)[];
  /**
   * T-37. La ruta diaria del vendedor. Se aplica con su propia regla de fusion
   * (`aplicarSnapshotRutas`), no con el upsert generico.
   */
  rutas?: FilaRutaPull[];
  /** Ruta del dia (nombre y vehiculo). Ausente = no escribe nada. */
  rutasDia?: Omit<RutaDia, 'sincronizado_en'>[];
  /** Notas asignadas por la oficina; baja como bandera. Ausente = no escribe nada. */
  notasAsignadas?: Omit<NotaAsignada, 'sincronizado_en'>[];
  /**
   * Mantenimiento Vehiculos: los comentarios recientes de las unidades. Llega
   * completa y reemplaza la copia; ausente (servidor anterior) no toca nada.
   */
  mantenimientos?: MantenimientoVehiculoPull[];
  /** T-74. Coleccion nueva del pull; baja como bandera. */
  promociones?: Omit<Promocion, 'sincronizado_en'>[];
  /** T-27. La carga y las recargas del vendedor; regla propia (`aplicarSnapshotCargas`). */
  cargas?: FilaCargaPull[];
}

/** Una fila de la pantalla de venta: que se puede vender y a cuanto (T-16). */
export interface PresentacionParaVenta {
  presentacion_id: string;
  producto_nombre: string;
  volumen: string;
  /** Centavos, o `null` si el cliente no tiene precio: solo se puede regalar. */
  precio_centavos: number | null;
}

export type RepositorioCatalogos = ReturnType<typeof crearRepositorioCatalogos>;

/** Columnas de cada catalogo, en el orden en que se escriben. */
const COLUMNAS = {
  sucursal: ['id', 'codigo', 'nombre', 'activa'],
  vendedor: [
    'id',
    'login',
    'nombre',
    'sucursal_id',
    'activo',
    // T-14: lo asigna el servidor; la tablet lo refleja y lo usa al foliar.
    'folio_segmento',
    // T-27 (D7): la casilla de su sucursal. El login sin red no la pisa.
    'control_inventario',
    // T-27 pieza 2 (D4): el limite de consumo de su sucursal. El login sin red no lo pisa.
    'consumo_diario_max',
  ],
  vehiculo: ['id', 'nombre', 'sucursal_id', 'activo'],
  producto: ['id', 'nombre', 'activo'],
  tipo_negocio: ['id', 'nombre', 'activo'],
  motivo_visita: ['id', 'nombre', 'exige_foto', 'exige_atendio', 'activo'],
  motivo_merma: ['id', 'nombre', 'aplica_cliente', 'aplica_vehiculo', 'activo'],
  campo_egreso: ['id', 'nombre', 'tipo', 'se_usa_en_app', 'activo'],
  presentacion: ['id', 'producto_id', 'volumen', 'activo'],
  cliente: [
    'id',
    'nombre',
    'domicilio',
    'telefono',
    'encargado',
    'tipo',
    'pct_comision',
    'plazo_credito_dias',
    'primera_venta_en',
    'lat',
    'lng',
    'sucursal_id',
    'activo',
    // T-20 (D5): solo se muestra.
    'saldo_favor_centavos',
    // T-39 (D9): cuando el servidor recibio su foto. `foto_cache_subida_en` NO va: es de la tablet.
    'foto_subida_en',
    // T-72 (D3): de donde salio la coordenada. Se guarda; aun no se muestra.
    'ubicacion_origen',
  ],
  promocion: [
    'id', 'audiencia', 'cliente_id',
    'compra_tipo', 'compra_producto_id', 'compra_presentacion_id', 'compra_cantidad',
    'regalo_tipo', 'regalo_producto_id', 'regalo_presentacion_id', 'regalo_cantidad',
    'se_repite', 'activo',
  ],
  cliente_precio: [
    'id',
    'cliente_id',
    'presentacion_id',
    'precio_centavos',
    'vigente_desde',
    'activo',
  ],
  nota_pendiente: [
    'id',
    'cliente_id',
    'folio',
    'num_nota',
    'fecha',
    'status',
    'monto_total_centavos',
    'saldo_centavos',
    'activo',
    // T-20: los abonos previos, en JSON.
    'abonos_json',
    // Rediseño pieza 7: el detalle para reimprimir, en JSON tal cual llego.
    'detalle_json',
  ],
  ruta_dia: ['id', 'fecha', 'nombre_ruta', 'vehiculo_id', 'activo'],
  nota_asignada: ['id', 'venta_nota_id', 'fecha', 'condicion_venta', 'activo'],
} as const;

/**
 * Columnas que **no se pisan con `null`** al aplicar un snapshot.
 *
 * El upsert normal hace `columna = excluded.columna`, que es lo correcto para un
 * catalogo: el portal manda y lo que llega gana. Pero no todos los snapshots
 * vienen del `pull`.
 *
 * El caso concreto: un login **sin red** (re-autenticacion local, ADR-0005) hace
 * un upsert de identidad con lo unico que la sesion guardada conoce — id, login,
 * nombre y sucursal. **No conoce el `folio_segmento`**, porque ese lo asigna el
 * servidor. Si ese upsert lo pisara con `null`, el vendedor se quedaria sin
 * poder emitir [[Folios|folios]] hasta el siguiente `pull`... que un login
 * offline **nunca dispara**. Se quedaria sin operar en plena ruta.
 *
 * Asi que para estas columnas el upsert usa `coalesce(excluded.x, tabla.x)`: un
 * valor de verdad gana (el `pull` sigue mandando), pero un `null` no borra lo
 * que ya habia. Es la misma doctrina de ADR-0007: el segmento **se pina**, no se
 * recalcula ni se pierde por el camino.
 *
 * T-27: `vendedor.control_inventario` tiene el mismo problema y uno peor: es
 * `not null`. Un `null` del login sin red fallaria el `not null`, y un 0 apagaria
 * el control hasta el siguiente pull. Por eso cada columna lleva el valor (SQL
 * literal, de esta constante) con que nace una fila NUEVA que no lo trae.
 * T-27 pieza 2: `consumo_diario_max`, igual; nace en 1, el default del servidor.
 */
const NO_BORRAR_CON_NULO: Record<string, Record<string, string>> = {
  vendedor: { folio_segmento: 'null', control_inventario: '0', consumo_diario_max: '1' },
};

/**
 * Lectura de los catalogos precargados y escritura del snapshot que baja del
 * portal.
 *
 * Los catalogos son **de solo lectura para el vendedor**: el alta de clientes
 * ya no la hace el en la app (ver [[App Tablet]], seccion Prospectos). La unica
 * escritura es aplicar el snapshot que manda el portal.
 */
export function crearRepositorioCatalogos({ bd, reloj }: DepsRepositorio) {
  /**
   * Cuantas veces ha cambiado el catalogo en este arranque de la app.
   *
   * > [!bug] Esto arregla un bloqueo visto en dispositivo real (2026-08-23)
   * > Tras el primer login de una instalacion nueva, "Abrir el dia" decia
   * > **"Sin vehiculos en el catalogo local"** aunque el `pull` ya habia escrito
   * > el vehiculo en SQLite. La pantalla leia la lista con
   * > `useMemo(..., [datos, sucursalId])`, y **ninguna de esas dos cosas cambia
   * > cuando el pull escribe**: React no volvia a consultar nunca. El vendedor
   * > se quedaba atrapado en la pantalla bloqueante hasta reiniciar la app.
   *
   * SQLite no avisa a nadie cuando cambia, y React no puede adivinarlo. La
   * escritura tiene que **publicar la novedad**, y este contador es esa
   * publicacion: un numero que solo sube, que las pantallas meten en sus
   * dependencias y que `useSyncExternalStore` sabe observar.
   *
   * Se arregla **aqui y no en la pantalla** porque el defecto no es de esa
   * pantalla: es de todo el que consulte un catalogo mientras el pull corre.
   * Hoy son "Abrir el dia" y la lista de clientes; con el refresco automatico
   * de las 11:00/14:00 (T-44) sera **cualquier pantalla abierta**, que es el
   * caso normal y no la excepcion.
   */
  let version = 0;
  const oyentes = new Set<() => void>();

  /**
   * Publica la novedad. **Fuera de la transaccion, no dentro**: quien escucha
   * vuelve a consultar en cuanto le avisan, y desde dentro leeria un estado a
   * medio escribir. Sobre una copia del conjunto porque un oyente puede darse de
   * baja mientras se le avisa.
   */
  function avisar(): void {
    version += 1;
    for (const oyente of [...oyentes]) oyente();
  }

  return {
    /**
     * Version actual del catalogo. Sirve de dependencia de un `useMemo` y de
     * `getSnapshot` de `useSyncExternalStore`.
     *
     * Es un numero (no el contenido) a proposito: comparar dos enteros es
     * barato y estable, mientras que comparar dos listas recien leidas de
     * SQLite daria siempre "distinto" y volveria a pintar en cada render.
     */
    version(): number {
      return version;
    },

    /**
     * Avisa cuando el catalogo cambie. Devuelve como dejar de escuchar.
     *
     * La firma es la que espera `useSyncExternalStore` — a proposito, para que
     * la capa de React sea un cable y no una traduccion.
     */
    suscribir(oyente: () => void): () => void {
      oyentes.add(oyente);
      return () => {
        oyentes.delete(oyente);
      };
    },

    /**
     * Aplica el snapshot de catalogos recibido del portal.
     *
     * **Es un upsert, no un reemplazo.** La primera version de este metodo
     * borraba cada tabla antes de insertar, y una prueba lo tumbo: si el
     * vendedor ya abrio el dia, su `jornada` apunta a un vehiculo, un vendedor
     * y una sucursal, y borrarlos revienta la llave foranea. El refresco de
     * catalogos de media manana (11:00/14:00, ver [[Sincronizacion offline]])
     * ocurre justo cuando hay una jornada abierta, asi que ese caso es la norma
     * y no la excepcion.
     *
     * ### La purga: la baja llega como bandera (T-07)
     *
     * Una fila que **desaparece** del snapshot se queda aqui — con upsert no
     * puede ser de otra forma. Por eso el `pull` nunca omite lo dado de baja:
     * lo manda con `activo: 0`. El portal no borra fisico (`deleted_at`), asi
     * que una baja es un `update` y viaja por el mismo cursor incremental que
     * cualquier otro cambio. Aqui solo se refleja; las consultas filtran por
     * `activo = 1` y la operacion local que ya referenciaba esa fila sigue
     * intacta.
     *
     * Todo va en una sola transaccion: la tablet nunca queda con medio catalogo
     * si la bajada se corta a la mitad.
     *
     * ### Y avisa de que cambio
     *
     * Es la unica escritura del catalogo que publica la senal
     * (`marcarFotoDescargada`, T-39, no cambia nada que otra pantalla lea). Ver el comentario de `version` arriba.
     */
    guardarSnapshot(snapshot: SnapshotCatalogos): void {
      const ahora = reloj.ahora();

      const filasEscritas = enTransaccion(bd, () => {
        // Orden de llaves foraneas: sucursal -> vendedor/vehiculo/cliente,
        // producto -> presentacion -> cliente_precio -> nota_pendiente;
        // cliente -> ruta.
        return (
          upsert(bd, 'sucursal', COLUMNAS.sucursal, snapshot.sucursales, ahora) +
          upsert(bd, 'vendedor', COLUMNAS.vendedor, snapshot.vendedores, ahora) +
          upsert(bd, 'vehiculo', COLUMNAS.vehiculo, snapshot.vehiculos, ahora) +
          upsert(bd, 'producto', COLUMNAS.producto, snapshot.productos, ahora) +
          // Sin llaves foraneas hacia nadie, asi que su sitio en el orden es
          // indiferente; va junto a los demas catalogos de empresa.
          upsert(bd, 'tipo_negocio', COLUMNAS.tipo_negocio, snapshot.tiposNegocio, ahora) +
          // T-39: sin llaves foraneas hacia nadie; catalogo de empresa como tipo_negocio.
          upsert(bd, 'motivo_visita', COLUMNAS.motivo_visita, snapshot.motivosVisita, ahora) +
          // Rediseño pieza 4: catalogo de empresa como motivo_visita; nada del
          // snapshot lo referencia (solo `movimiento`, que escribe la tablet).
          upsert(bd, 'motivo_merma', COLUMNAS.motivo_merma, snapshot.motivosMerma, ahora) +
          // T-30/T-31: sin llaves foraneas hacia nadie; catalogo de empresa como motivo_visita.
          upsert(bd, 'campo_egreso', COLUMNAS.campo_egreso, snapshot.camposEgreso, ahora) +
          upsert(bd, 'presentacion', COLUMNAS.presentacion, snapshot.presentaciones, ahora) +
          upsert(bd, 'cliente', COLUMNAS.cliente, snapshot.clientes, ahora) +
          // T-37: despues de `cliente`, porque la fila de ruta lo referencia y un
          // cliente nuevo puede venir en este mismo snapshot. Regla de fusion en
          // `rutas.ts`; omite filas de clientes que la tablet no tiene.
          aplicarSnapshotRutas(bd, snapshot.rutas, ahora) +
          // T-74: sin llaves foraneas; va aqui por orden de lectura.
          upsert(bd, 'promocion', COLUMNAS.promocion, snapshot.promociones, ahora) +
          // T-27: sin llaves foraneas hacia los catalogos (ver la 017); regla de
          // fusion propia en `cargas.ts` (una respuesta no se deshace).
          aplicarSnapshotCargas(bd, snapshot.cargas, ahora) +
          upsert(bd, 'cliente_precio', COLUMNAS.cliente_precio, snapshot.precios, ahora) +
          upsert(bd, 'nota_pendiente', COLUMNAS.nota_pendiente, snapshot.notas, ahora) +
          // Solo las escribe el pull; sin llaves foraneas (la nota puede no estar aun).
          upsert(bd, 'ruta_dia', COLUMNAS.ruta_dia, snapshot.rutasDia, ahora) +
          upsert(bd, 'nota_asignada', COLUMNAS.nota_asignada, snapshot.notasAsignadas, ahora) +
          // Mantenimiento Vehiculos: sin llaves foraneas; se reemplaza entera.
          aplicarSnapshotMantenimientos(bd, snapshot.mantenimientos)
        );
      });

      // Un pull incremental que no trae nada (lo normal a media manana) no es un
      // cambio: avisar igual haria repintar todas las pantallas abiertas cada
      // vez que el refresco de las 11:00/14:00 no encuentre novedades.
      if (filasEscritas === 0) return;

      avisar();
    },

    /**
     * Avisa que cambio algo que las pantallas leen del catalogo, cuando lo
     * escribio otro repositorio (T-20: un cobro descuenta `nota_pendiente` y
     * suma al saldo a favor del cliente). Se llama despues del `commit`.
     */
    publicarCambio(): void {
      avisar();
    },

    /**
     * Tipos de negocio **activos**, para el desplegable de prospectos (T-40).
     *
     * Solo los activos: un giro que el portal dio de baja no se debe poder
     * asignar. Un prospecto ya capturado con ese giro **se conserva** — la fila
     * no se borra, solo deja de ofrecerse (politica de purga de T-07).
     */
    listarTiposNegocio(): TipoNegocio[] {
      return bd.getAllSync<TipoNegocio>(
        'select * from tipo_negocio where activo = 1 order by nombre',
      );
    },

    /** Un tipo de negocio por id, activo o no: para poder nombrar uno ya capturado. */
    obtenerTipoNegocio(id: string): TipoNegocio | null {
      return bd.getFirstSync<TipoNegocio>(
        'select * from tipo_negocio where id = $id',
        { $id: id },
      );
    },

    /** Motivos de visita **activos**, por nombre: las opciones de la pantalla (T-39). */
    listarMotivosVisita(): MotivoVisita[] {
      return bd.getAllSync<MotivoVisita>(
        'select * from motivo_visita where activo = 1 order by nombre',
      );
    },

    /**
     * Un motivo por id, activo o no. Uno dado de baja despues de elegirlo sigue
     * sirviendo para guardar la visita (D3: el servidor lo acepta).
     */
    obtenerMotivoVisita(id: string): MotivoVisita | null {
      return bd.getFirstSync<MotivoVisita>('select * from motivo_visita where id = $id', { $id: id });
    },

    /**
     * Motivos de merma **activos** que aplican a la merma del cliente o a la del
     * vehiculo, por nombre (rediseño pieza 4). Los que solo son de almacen no
     * salen.
     */
    listarMotivosMerma(aplica: 'cliente' | 'vehiculo'): MotivoMerma[] {
      const columna = aplica === 'cliente' ? 'aplica_cliente' : 'aplica_vehiculo';
      return bd.getAllSync<MotivoMerma>(
        `select * from motivo_merma where activo = 1 and ${columna} = 1 order by nombre`,
      );
    },

    /** Cuantos motivos de merma hay guardados (activos o no); 0 = el catalogo nunca bajo. */
    contarMotivosMerma(): number {
      return bd.getFirstSync<{ n: number }>('select count(*) as n from motivo_merma')?.n ?? 0;
    },

    /** Un motivo de merma por id, activo o no (`movimientos.registrar` decide si sirve). */
    obtenerMotivoMerma(id: string): MotivoMerma | null {
      return bd.getFirstSync<MotivoMerma>('select * from motivo_merma where id = $id', { $id: id });
    },

    /**
     * Campos de egreso **activos**, por nombre (T-30/T-31). Trae tambien los que
     * no tienen "Se usa en la app": filtrar es de `camposParaGasto`
     * (`src/estado/gasto.ts`), que es la regla con prueba.
     */
    listarCamposEgreso(): CampoEgreso[] {
      return bd.getAllSync<CampoEgreso>('select * from campo_egreso where activo = 1 order by nombre');
    },

    /**
     * Un campo por id, activo o no. Uno dado de baja (o sin la casilla) despues de
     * elegirlo sigue sirviendo para guardar el gasto (D5: el servidor lo acepta).
     */
    obtenerCampoEgreso(id: string): CampoEgreso | null {
      return bd.getFirstSync<CampoEgreso>('select * from campo_egreso where id = $id', { $id: id });
    },

    /**
     * La ficha ya bajo la foto del servidor a su cache (T-39, D9). Guarda el
     * `foto_subida_en` de esa copia: si el servidor recibe otra mas nueva, el
     * pull lo sube y la ficha vuelve a bajarla. No publica cambio: solo lo lee
     * la ficha que la bajo.
     */
    marcarFotoDescargada(clienteId: string, subidaEn: MomentoISO): void {
      bd.runSync('update cliente set foto_cache_subida_en = $subida where id = $id', {
        $subida: subidaEn,
        $id: clienteId,
      });
    },

    /**
     * El vehiculo que la oficina le asigno hoy al vendedor (`ruta_dia.vehiculo_id`
     * de la ruta viva de `reloj.hoy()`), o `null`. El pull solo baja las
     * `ruta_dia` del propio vendedor, asi que no hace falta filtrar por el.
     */
    vehiculoAsignadoHoy(): string | null {
      const fila = bd.getFirstSync<{ vehiculo_id: string | null }>(
        `select vehiculo_id from ruta_dia
          where fecha = $fecha and activo = 1 and vehiculo_id is not null
          limit 1`,
        { $fecha: reloj.hoy() },
      );
      return fila?.vehiculo_id ?? null;
    },

    /** Vehiculos activos de una sucursal, para la tarjeta de empezar ruta. */
    listarVehiculos(sucursalId: string): Vehiculo[] {
      return bd.getAllSync<Vehiculo>(
        `select * from vehiculo
         where sucursal_id = $sucursal_id and activo = 1
         order by nombre`,
        { $sucursal_id: sucursalId },
      );
    },

    /** Clientes (no prospectos) **activos** de una sucursal. */
    listarClientes(sucursalId: string): Cliente[] {
      return bd.getAllSync<Cliente>(
        `select * from cliente
         where sucursal_id = $sucursal_id and tipo = 'cliente' and activo = 1
         order by nombre`,
        { $sucursal_id: sucursalId },
      );
    },

    /** Prospectos activos de una sucursal (T-75, D6): la lista de la pantalla Prospectos (`listaProspectos`). */
    listarProspectos(sucursalId: string): Cliente[] {
      return bd.getAllSync<Cliente>(
        `select * from cliente
         where sucursal_id = $sucursal_id and tipo = 'prospecto' and activo = 1
         order by nombre`,
        { $sucursal_id: sucursalId },
      );
    },

    /**
     * Notas por cobrar de un cliente, para la pantalla de cobranza/abono.
     *
     * Solo las activas: una nota que el portal cancelo mientras el vendedor
     * estaba en ruta no se le debe poder cobrar.
     */
    notasPendientesDe(clienteId: string): NotaPendiente[] {
      return bd.getAllSync<NotaPendiente>(
        `select * from nota_pendiente
         where cliente_id = $cliente_id and activo = 1
         order by fecha`,
        { $cliente_id: clienteId },
      );
    },

    /**
     * El folio de una `nota_pendiente`, **este o no activa** (rediseño pieza 5):
     * un cobro que liquida la nota la retira (`activo = 0`) y el registro del
     * dia tiene que seguir diciendo "Cobro nota <folio>". `null` si no esta.
     */
    folioDeNota(ventaNotaId: string): string | null {
      return (
        bd.getFirstSync<{ folio: string }>('select folio from nota_pendiente where id = $id', { $id: ventaNotaId })
          ?.folio ?? null
      );
    },

    obtenerCliente(id: string): Cliente | null {
      return bd.getFirstSync<Cliente>('select * from cliente where id = $id', { $id: id });
    },

    obtenerVendedorPorLogin(login: string): Vendedor | null {
      return bd.getFirstSync<Vendedor>('select * from vendedor where login = $login', {
        $login: login,
      });
    },

    /**
     * Precio en centavos que aplica a un cliente para una presentacion en una
     * fecha. Toma el registro vigente mas reciente que no sea futuro, que es
     * como el portal historiza los precios (ver [[Lista de precios]]).
     */
    precioVigente(clienteId: string, presentacionId: string, fecha: FechaISO): number | null {
      const fila = bd.getFirstSync<{ precio_centavos: number }>(
        `select precio_centavos from cliente_precio
         where cliente_id = $cliente_id
           and presentacion_id = $presentacion_id
           and vigente_desde <= $fecha
           and activo = 1
         order by vigente_desde desc
         limit 1`,
        { $cliente_id: clienteId, $presentacion_id: presentacionId, $fecha: fecha },
      );
      return fila?.precio_centavos ?? null;
    },

    /**
     * Lo que se le puede vender a un cliente en `fecha`: cada presentacion
     * activa de un producto activo, con el precio que le aplica o `null` (T-16).
     *
     * Resuelve igual que `precioVigente()` (el registro vigente mas reciente que
     * no sea futuro), para todas las presentaciones de una vez: la pantalla de
     * venta pinta una fila por presentacion, y el repositorio de ventas pone el
     * precio de cada linea desde aqui y no desde la pantalla (D15).
     *
     * `null` no es "no se vende": una presentacion sin precio se puede regalar
     * como promocion (D13), por ejemplo a un prospecto, que no tiene lista.
     */
    presentacionesParaVenta(clienteId: string, fecha: FechaISO): PresentacionParaVenta[] {
      return bd.getAllSync<PresentacionParaVenta>(
        `select pr.id as presentacion_id,
                p.nombre as producto_nombre,
                pr.volumen,
                (select cp.precio_centavos
                   from cliente_precio cp
                  where cp.cliente_id = $cliente_id
                    and cp.presentacion_id = pr.id
                    and cp.vigente_desde <= $fecha
                    and cp.activo = 1
                  order by cp.vigente_desde desc
                  limit 1) as precio_centavos
           from presentacion pr
           join producto p on p.id = pr.producto_id
          where pr.activo = 1 and p.activo = 1
          order by p.nombre, pr.volumen`,
        { $cliente_id: clienteId, $fecha: fecha },
      );
    },

    /**
     * Cuando se bajo el snapshot mas viejo que hay en la base, o `null` si aun
     * no hay catalogos. Sirve para advertir que los datos precargados estan
     * viejos (ver "Datos precargados (frescura)" en [[Sincronizacion offline]]).
     */
    frescuraCatalogos(): string | null {
      const fila = bd.getFirstSync<{ mas_viejo: string | null }>(
        `select min(sincronizado_en) as mas_viejo from (
           select sincronizado_en from sucursal
           union all select sincronizado_en from vehiculo
           union all select sincronizado_en from cliente
           union all select sincronizado_en from cliente_precio
         )`,
      );
      return fila?.mas_viejo ?? null;
    },
  };
}

/**
 * `insert ... on conflict(id) do update`, generico sobre la lista de columnas.
 *
 * El nombre de tabla y las columnas se interpolan en el SQL, pero salen de la
 * constante `COLUMNAS` de este archivo — nunca de datos externos. Los **valores**
 * si van enlazados como parametros.
 *
 * Devuelve **cuantas filas escribio**, que es lo que le permite a
 * `guardarSnapshot` distinguir un pull con novedades de uno vacio.
 */
function upsert(
  bd: BaseDatos,
  tabla: string,
  columnas: readonly string[],
  filas: readonly Record<string, unknown>[] | undefined,
  sincronizadoEn: string,
): number {
  if (!filas || filas.length === 0) return 0;

  const todas = [...columnas, 'sincronizado_en'];
  const conservar = NO_BORRAR_CON_NULO[tabla] ?? {};
  const seConserva = (c: string) => Object.prototype.hasOwnProperty.call(conservar, c);
  const marcadores = todas
    .map((c) => (seConserva(c) ? `coalesce($${c}, ${conservar[c] ?? 'null'})` : `$${c}`))
    .join(', ');
  const asignaciones = todas
    .filter((c) => c !== 'id')
    .map((c) =>
      seConserva(c)
        ? // Un valor de verdad gana; un null no borra lo que ya habia. Se lee el
          // PARAMETRO y no `excluded`: en `excluded` ya va el valor con que nace
          // una fila nueva, y ese tampoco debe pisar al que existia.
          `${c} = coalesce($${c}, ${tabla}.${c})`
        : `${c} = excluded.${c}`,
    )
    .join(', ');

  const sql =
    `insert into ${tabla} (${todas.join(', ')}) values (${marcadores}) ` +
    `on conflict(id) do update set ${asignaciones}`;

  for (const fila of filas) {
    const params: Record<string, ValorSQL> = { $sincronizado_en: sincronizadoEn };
    for (const columna of columnas) {
      params[`$${columna}`] = (fila[columna] ?? null) as ValorSQL;
    }
    bd.runSync(sql, params);
  }

  return filas.length;
}
