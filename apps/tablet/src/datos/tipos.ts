/**
 * Tipos de la capa de datos local.
 *
 * Son el reflejo 1:1 de las filas de SQLite, sin adornos: los booleanos viajan
 * como `0 | 1` y las fechas como texto ISO, tal cual estan guardados. La
 * traduccion a tipos "bonitos" es responsabilidad de quien los presente.
 */

/** SQLite no tiene booleano. */
export type Booleano = 0 | 1;

/** Fecha `AAAA-MM-DD` en la zona horaria de la tablet (Tijuana). */
export type FechaISO = string;

/** Timestamp ISO-8601 completo. */
export type MomentoISO = string;

/** Estado de sincronizacion de una entidad capturada offline. Ver T-07. */
export type SyncEstado = 'pendiente' | 'enviando' | 'sincronizado' | 'error';

export interface Sucursal {
  id: string;
  codigo: string;
  nombre: string;
  activa: Booleano;
  sincronizado_en: MomentoISO;
}

export interface Vendedor {
  id: string;
  login: string;
  nombre: string;
  sucursal_id: string;
  activo: Booleano;
  /**
   * Las 2 letras de este vendedor dentro del [[Folios|folio]] (5o segmento).
   *
   * **Lo asigna el servidor y baja en el pull.** La tablet no lo deriva de
   * `nombre` aunque podria: dos vendedores con las mismas iniciales chocarian y
   * la tablet no puede detectarlo, porque solo baja su propia ficha y no ve a
   * sus companeros. `null` mientras no haya sincronizado nunca — y sin el no se
   * puede emitir folio. Ver T-14 y ADR-0007.
   */
  folio_segmento: string | null;
  /**
   * T-27 (D7): el control de inventario de su sucursal (0/1). Prendido, no se
   * vende con una carga pendiente de hoy ni se deja una presentacion en
   * negativo. Baja en el pull; el login sin red no lo pisa.
   */
  control_inventario: Booleano;
  /**
   * T-27 pieza 2 (D4): piezas de consumo propio que puede registrar en un dia
   * (el de su sucursal; 0 = no se ofrece). Baja en el pull; el login sin red no
   * lo pisa.
   */
  consumo_diario_max: number;
  sincronizado_en: MomentoISO;
}

export interface Vehiculo {
  id: string;
  nombre: string;
  sucursal_id: string;
  activo: Booleano;
  sincronizado_en: MomentoISO;
}

export interface Producto {
  id: string;
  nombre: string;
  activo: Booleano;
  sincronizado_en: MomentoISO;
}

export interface Presentacion {
  id: string;
  producto_id: string;
  volumen: string;
  activo: Booleano;
  sincronizado_en: MomentoISO;
}

/**
 * Giro del negocio. Catalogo que baja del `pull` (T-40), no cuelga de sucursal.
 *
 * Es el desplegable de la pantalla de prospectos. Se guarda como catalogo y no
 * como texto libre por la misma razon que en el portal (T-12): un giro escrito a
 * mano en una tablet al sol no sirve para agrupar nada despues.
 */
export interface TipoNegocio {
  id: string;
  nombre: string;
  activo: Booleano;
  sincronizado_en: MomentoISO;
}

/**
 * Motivo de merma (rediseño pieza 4). Catalogo global que baja del pull; trae
 * tambien los de almacen: la tablet ofrece los activos con su bandera.
 */
export interface MotivoMerma {
  id: string;
  nombre: string;
  /** `1` = se ofrece en la merma del cliente. */
  aplica_cliente: Booleano;
  /** `1` = se ofrece en la merma del vehiculo (`merma_trayecto`). */
  aplica_vehiculo: Booleano;
  /** `0` = dado de baja en el portal: ya no se ofrece ni se acepta al grabar. */
  activo: Booleano;
  sincronizado_en: MomentoISO;
}

/** Motivo de una visita sin venta. Catalogo global que baja del pull (T-39). */
export interface MotivoVisita {
  id: string;
  nombre: string;
  /** `1` = la tablet no deja guardar la visita sin foto. */
  exige_foto: Booleano;
  /** `1` = la tablet no deja guardar la visita sin el nombre de quien atendio. */
  exige_atendio: Booleano;
  /** `0` = dado de baja en el portal: ya no se ofrece. */
  activo: Booleano;
  sincronizado_en: MomentoISO;
}

/**
 * Un campo de egreso (T-30, D6): el catalogo de la pantalla Gastos. Baja en el
 * pull como `campos_egreso`; la baja viaja como `activo: 0`.
 */
export interface CampoEgreso {
  id: string;
  nombre: string;
  /** `produccion` | `operacion` | `financiero` (D1). Sin check local: ver la migracion 015. */
  tipo: string;
  /** `1` = la pantalla Gastos lo ofrece ("Se usa en la app"). */
  se_usa_en_app: Booleano;
  /** `0` = dado de baja en el portal: ya no se ofrece. */
  activo: Booleano;
  sincronizado_en: MomentoISO;
}

export type TipoCliente = 'cliente' | 'prospecto';

/** De donde salio la coordenada del cliente (T-72, D3). Baja en el pull; la tablet aun no la muestra. */
export type OrigenUbicacion = 'gps' | 'geocodificada' | 'manual';

export interface Cliente {
  id: string;
  nombre: string;
  /**
   * `null` en un prospecto que dio de alta un vendedor desde la app (T-40): lo
   * sustituye la ubicacion (`lat`/`lng`). El administrador lo completa en el
   * portal al convertirlo en cliente, asi que un `tipo = 'cliente'` que baje del
   * `pull` siempre lo trae.
   */
  domicilio: string | null;
  telefono: string;
  encargado: string | null;
  tipo: TipoCliente;
  pct_comision: number | null;
  plazo_credito_dias: number | null;
  /**
   * T-74 (D14): cuando el servidor proyecto su primera nota (ISO), o `null`.
   * Decide, con `tipo`, si le aplica la promocion de bienvenida al prospecto.
   */
  primera_venta_en: MomentoISO | null;
  lat: number | null;
  lng: number | null;
  sucursal_id: string;
  /**
   * `0` = dado de baja en el portal.
   *
   * La baja llega como **bandera y no como ausencia**: el snapshot se aplica
   * con upsert, asi que una fila que desapareciera se quedaria aqui para
   * siempre. Ver la migracion `002-sincronizacion.ts`.
   */
  activo: Booleano;
  /**
   * Saldo a favor en centavos (T-20, D5): el que manda el pull mas el excedente
   * de los cobros locales. Solo se muestra; usarlo es del portal.
   */
  saldo_favor_centavos: number;
  /**
   * T-39 (D9): cuando el SERVIDOR recibio la foto del cliente, tal como baja en
   * el pull. `null` = no tiene foto (o el servidor es anterior a T-39).
   */
  foto_subida_en: MomentoISO | null;
  /**
   * T-72 (D3): de donde salio la coordenada, tal como baja en el pull. `null`
   * sin coordenada o con un servidor anterior. El espejo local de un prospecto
   * con GPS nace en `'gps'`.
   */
  ubicacion_origen: OrigenUbicacion | null;
  /**
   * El `foto_subida_en` de la copia que esta tablet ya bajo a su cache (no viene
   * del pull). Si es menor que `foto_subida_en`, la ficha la vuelve a bajar.
   */
  foto_cache_subida_en: MomentoISO | null;
  sincronizado_en: MomentoISO;
}

export interface ClientePrecio {
  id: string;
  cliente_id: string;
  presentacion_id: string;
  /** En centavos: ver la nota sobre dinero en `001-esquema-inicial.ts`. */
  precio_centavos: number;
  vigente_desde: FechaISO;
  activo: Booleano;
  sincronizado_en: MomentoISO;
}

export type StatusNotaPendiente = 'pendiente' | 'abonado';

/**
 * Nota por cobrar de un cliente, precargada desde el portal.
 *
 * Es lo que el vendedor selecciona al cobrar o abonar en campo. Baja con los
 * catalogos; la tablet no la crea (T-16 creara ventas, y esas se vuelven notas
 * pendientes solo despues de sincronizar).
 */
export interface NotaPendiente {
  id: string;
  cliente_id: string;
  folio: string;
  /** `null` si no hubo nota de papel (lo normal; ver migracion 009). */
  num_nota: string | null;
  fecha: FechaISO;
  status: StatusNotaPendiente;
  monto_total_centavos: number;
  saldo_centavos: number;
  /**
   * `AbonoNota[]` en JSON (T-20): los del pull mas los cobrados sin red. Se lee
   * con `leerAbonos`, que tolera un texto corrupto.
   */
  abonos_json: string;
  /**
   * Rediseño pieza 7: `NotaPendientePull.detalle` en JSON, tal cual llego en el
   * pull (migracion 024), para reimprimir. `null` si el servidor no lo mando.
   */
  detalle_json: string | null;
  activo: Booleano;
  sincronizado_en: MomentoISO;
}

export type MetodoPago = 'efectivo' | 'transferencia' | 'cheque';

/**
 * Metodo de un abono que baja del servidor (T-21): ademas de los del cobro,
 * `saldo_favor` cuando la oficina aplico saldo a favor a la nota. La tablet no
 * cobra con saldo a favor; solo lo muestra.
 */
export type MetodoPagoAbono = MetodoPago | 'saldo_favor';

/** Un abono de una nota, para mostrar los pagos previos (T-20). */
export interface AbonoNota {
  fecha_pago: FechaISO;
  monto_centavos: number;
  metodo_pago: MetodoPagoAbono;
}

/**
 * Un cobro grabado en la tablet (T-20). Ver las migraciones `008-cobranzas.ts`
 * y `010-cobranza-sin-folio.ts`: **sin folio** desde T-21.
 *
 * No guarda el reparto: lo recalcula el servidor. No se edita.
 */
export interface Cobranza {
  /** uuid v4 generado al grabar. Es la clave de idempotencia del push. */
  id: string;
  /** Dia de trabajo (`reloj.hoy()`), el de `fecha_operacion`. */
  fecha: FechaISO;
  cliente_id: string;
  vendedor_id: string;
  sucursal_id: string;
  /** La nota que eligio el vendedor (id del servidor, bajado en el pull). */
  venta_nota_id: string;
  monto_centavos: number;
  metodo_pago: MetodoPago;
  fecha_pago: FechaISO;
  grabada_en: MomentoISO;
  sync_estado: SyncEstado;
  /** Motivo con el que el servidor lo rechazo, si `sync_estado = 'error'`. */
  sync_error: string | null;
  sincronizado_en: MomentoISO | null;
  /**
   * JSON `LineaReparto[]` (`cobranzas-reglas.ts`): `[{ venta_nota_id, monto_centavos,
   * saldo_despues_centavos }]`, a que notas fue el cobro y en cuanto la dejo. Solo
   * lo escribe la tablet al grabar el cobro (el pull nunca toca `cobranza`);
   * `'[]'` en los cobros viejos.
   */
  reparto_json: string;
}

export type EstadoJornada = 'abierta' | 'cerrada';

export interface Jornada {
  id: string;
  fecha: FechaISO;
  vendedor_id: string;
  vehiculo_id: string;
  km_inicial: number;
  km_final: number | null;
  abierta_en: MomentoISO;
  cerrada_en: MomentoISO | null;
  estado: EstadoJornada;
  sync_estado: SyncEstado;
  actualizado_local_en: MomentoISO;
  sincronizado_en: MomentoISO | null;
  /** Motivo por el que el servidor la rechazo, si `sync_estado = 'error'`. */
  sync_error: string | null;
}

export type ContadoCredito = 'contado' | 'credito';

/** Desde la tablet solo estos dos: el numero de factura lo asigna el portal (T-19). */
export type FacturaVenta = 'N/A' | 'pendiente';

/**
 * Una venta grabada en la tablet (T-16). Ver la migracion `004-ventas.ts`.
 *
 * No lleva `status`: lo decide el servidor al proyectarla. Y no se edita: una
 * vez grabada, solo cambia su estado de sincronizacion.
 */
export interface Venta {
  /** uuid v4 generado al grabar. Es la clave de idempotencia del push. */
  id: string;
  /** Dia de trabajo (`reloj.hoy()`), el mismo del folio y de `fecha_operacion`. */
  fecha: FechaISO;
  cliente_id: string;
  vendedor_id: string;
  sucursal_id: string;
  folio: string;
  /** `null` si no hubo nota de papel (lo normal; ver migracion 009). */
  num_nota: string | null;
  contado_credito: ContadoCredito;
  factura: FacturaVenta;
  comentarios: string | null;
  /** Suma de cantidad x precio; las piezas de promocion no suman. */
  monto_total_centavos: number;
  grabada_en: MomentoISO;
  sync_estado: SyncEstado;
  /** Motivo con el que el servidor la rechazo, si `sync_estado = 'error'`. */
  sync_error: string | null;
  sincronizado_en: MomentoISO | null;
  /**
   * T-73: ruta local del JPG de la firma del cliente
   * (`documentDirectory/firmas/firma-<id>.jpg`). `null` en ventas anteriores a
   * la migracion 016 y en las grabadas desde el rediseno pieza 2, que ya no
   * piden firma: solo las ventas viejas con firma por subir la tienen.
   */
  firma_local: string | null;
  /** Quien firmo; `null` si no lo dijo (D2). */
  firma_nombre: string | null;
  /** Cuando recibio la imagen el SERVIDOR. `null` = todavia no esta arriba ("firma por subir"). */
  firma_subida_en: MomentoISO | null;
  /** Ultimo motivo por el que la firma no subio. Se limpia al subir. */
  firma_error: string | null;
  /** `1` = no recuperable (la venta se elimino en el portal, 413, 415, archivo perdido): no se reintenta. */
  firma_descartada: Booleano;
  /**
   * Rediseno pieza 2 (migracion 020): quien atendio al vendedor, recortado,
   * de 1 a 80. `null` solo en ventas anteriores a la 020.
   */
  atendio_nombre: string | null;
  /**
   * Rediseno pieza 2 (migracion 020): lo que pago el cliente al recibir una
   * venta a credito, `0 < abono < monto_total_centavos`. `null` = sin abono
   * (siempre en contado).
   */
  abono_centavos: number | null;
}

export interface VentaLinea {
  venta_id: string;
  presentacion_id: string;
  cantidad: number;
  cantidad_promocion: number;
  /** El del catalogo local al grabar; 0 solo en lineas de pura promocion. */
  precio_centavos: number;
}

/** Quien puso al cliente en la ruta (T-37): el portal o el vendedor. */
export type OrigenRuta = 'oficina' | 'vendedor';

/**
 * Estado de sincronizacion de una fila de `ruta`. Femenino a proposito, como
 * lo escribe el spec y la migracion 011 (las demas tablas dicen `sincronizado`).
 */
export type SyncEstadoRuta = 'sincronizada' | 'pendiente' | 'error';

/**
 * Una fila de la ruta del dia (T-37, D15). La escribe el pull; un alta local
 * del vendedor nace `pendiente`, con `clave` y `origen = 'vendedor'`.
 */
export interface Ruta {
  /** Id del servidor, o uuid local mientras es un alta pendiente. */
  id: string;
  cliente_id: string;
  fecha: FechaISO;
  /** El del servidor: el orden de la ruta (el vendedor ya no lo cambia; `ruta_orden_local` quedo sin uso). */
  orden: number;
  origen: OrigenRuta;
  /** `0` = la oficina lo quito de la ruta. La pantalla decide si se ve (D16). */
  activo: Booleano;
  sync_estado: SyncEstadoRuta;
  /** Motivo con el que el servidor la rechazo, si `sync_estado = 'error'`. */
  sync_error: string | null;
  /** Clave de idempotencia de un alta local (= su id); `null` en las del servidor. */
  clave: string | null;
  /** Cuando bajo. En un alta pendiente, cuando se capturo (va como `ocurrido_en`). */
  sincronizado_en: MomentoISO;
  /** Recado de la oficina para el vendedor (<= 200); `null` si no hay. */
  recado: string | null;
}

/** Lo que la oficina pide para venderle al cliente de una nota asignada. */
export type CondicionVenta = 'ninguna' | 'liquidar' | 'abonar';

/** Nombre de ruta y vehiculo del dia (espejo de `RutaDiaPull`). */
export interface RutaDia {
  id: string;
  fecha: FechaISO;
  nombre_ruta: string | null;
  vehiculo_id: string | null;
  activo: Booleano;
  sincronizado_en: MomentoISO;
}

/** Nota por cobrar que la oficina asigno al vendedor (espejo de `NotaAsignadaPull`). */
export interface NotaAsignada {
  id: string;
  venta_nota_id: string;
  fecha: FechaISO;
  condicion_venta: CondicionVenta;
  activo: Booleano;
  sincronizado_en: MomentoISO;
}

/** Comentario "continuar sin cobrar" sobre una nota asignada; sube con el push. */
export interface NotaNoCobrada {
  /** uuid generado al guardar. Es la clave de idempotencia del push. */
  id: string;
  venta_nota_id: string;
  cliente_id: string;
  vendedor_id: string;
  /** Dia de trabajo (`reloj.hoy()`). */
  fecha: FechaISO;
  /** Recortado, 1 a 300 caracteres. */
  comentario: string;
  registrado_en: MomentoISO;
  sync_estado: SyncEstado;
  sync_error: string | null;
  sincronizado_en: MomentoISO | null;
}

/* T-74: promociones por regla. Espejo de `PromocionPull`, con `se_repite` como entero de SQLite. */
export type AudienciaPromocion = 'todos' | 'cliente' | 'prospecto';
export type CompraPromocion = 'cualquiera' | 'producto' | 'presentacion';
export type RegaloPromocion = 'mismo' | 'producto' | 'presentacion';

export interface Promocion {
  id: string;
  audiencia: AudienciaPromocion;
  cliente_id: string | null;
  compra_tipo: CompraPromocion;
  compra_producto_id: string | null;
  compra_presentacion_id: string | null;
  compra_cantidad: number;
  regalo_tipo: RegaloPromocion;
  regalo_producto_id: string | null;
  regalo_presentacion_id: string | null;
  regalo_cantidad: number;
  se_repite: Booleano;
  /** `0` = desactivada o dada de baja en el portal: se conserva, no se aplica. */
  activo: Booleano;
  sincronizado_en: MomentoISO;
}

/** Un regalo de una venta local (T-74, D12). Sube en `datos.regalos`. */
export interface VentaPromocion {
  id: string;
  venta_id: string;
  promocion_id: string;
  presentacion_id: string;
  cantidad: number;
  /** La frase tal como la vio el vendedor al vender. */
  texto: string;
}
/**
 * Prospecto que el vendedor dio de alta en ruta (T-40).
 *
 * > [!info] No es una fila de `cliente`, y eso es deliberado
 * > `cliente` es el espejo de lo que manda el portal. Un prospecto capturado
 * > aqui tiene el `id` que genero la tablet; el servidor le dara **otro** uuid al
 * > proyectarlo, y en el siguiente `pull` bajara como un cliente mas. Guardarlo
 * > en `cliente` dejaria dos filas para el mismo negocio sin nada que las
 * > relacione. Ver `006-prospectos.ts`.
 *
 * `id` es tambien su clave de idempotencia en el push. **No lleva folio**: no es
 * una nota que nadie firme.
 */
export interface Prospecto {
  id: string;
  fecha: FechaISO;
  vendedor_id: string;
  sucursal_id: string;
  nombre: string;
  telefono: string;
  /**
   * Obligatorio desde T-69, pero la columna local sigue siendo nullable
   * (migracion 006): una fila capturada antes de T-69 puede traer `null`, y el
   * servidor la rechazaria por operacion (`datos-invalidos`).
   */
  encargado: string;
  tipo_negocio_id: string | null;
  comentarios: string | null;
  /** Las dos o ninguna. `null` si el vendedor nego el permiso o no hubo GPS. */
  lat: number | null;
  lng: number | null;
  /**
   * T-72 (D1): la "Dirección del negocio". Obligatoria al capturar sin GPS
   * (`validarAltaProspecto`); `null` con GPS si no se escribio, y en filas
   * anteriores a la migracion 014.
   */
  domicilio: string | null;
  /**
   * Ruta local de la foto del lugar, ya comprimida. `null` si el vendedor no
   * tomo foto — que es un prospecto **completo**, no uno a medias.
   *
   * El archivo vive en la cache del equipo y sube por un canal aparte del push,
   * despues de que el prospecto fue aceptado. Ver `src/fotos/`.
   */
  foto_uri: string | null;
  /**
   * Cuando la recibio el SERVIDOR, tal como lo devolvio. `null` = todavia no
   * esta arriba.
   *
   * Es el reloj de alla y no el de la tablet a proposito: es el unico dato que
   * confirma que la foto llego al otro lado.
   */
  foto_subida_en: MomentoISO | null;
  /** Ultimo motivo por el que la foto no subio. Se limpia al subir. */
  foto_error: string | null;
  /**
   * `1` = no recuperable, se deja de reintentar.
   *
   * Son los tres fallos que **no se arreglan reintentando**: el servidor
   * responde 413 si la foto pasa de 2 MB, 415 si el contenido no es un JPEG de
   * verdad, y el archivo local pudo desaparecer con una limpieza de cache.
   * Mandar los mismos bytes otra vez da la misma respuesta, asi que sin esta
   * bandera la tablet reintentaria para siempre. Un fallo de red **si** se
   * reintenta.
   */
  foto_descartada: Booleano;
  grabado_en: MomentoISO;
  sync_estado: SyncEstado;
  /** Motivo por el que el servidor lo rechazo, si `sync_estado = 'error'`. */
  sync_error: string | null;
  sincronizado_en: MomentoISO | null;
}

/**
 * Una visita sin venta grabada en la tablet (T-39). Ver `013-visitas.ts`.
 *
 * `id` es la clave de idempotencia y el id de la fila en el servidor. No se
 * edita ni se borra, igual que la venta: solo cambia su sincronizacion y su foto.
 */
export interface Visita {
  id: string;
  /** Dia de trabajo (`reloj.hoy()`), el de `fecha_operacion`. */
  fecha: FechaISO;
  cliente_id: string;
  vendedor_id: string;
  sucursal_id: string;
  motivo_visita_id: string;
  /** Copia del nombre del motivo al guardar: se pinta sin join. */
  motivo_nombre: string;
  /** Cuando la guardo el vendedor. Viaja como `ocurrido_en` y `datos.visitada_en`. */
  visitada_en: MomentoISO;
  observaciones: string | null;
  atendio: string | null;
  /** Las dos o ninguna. Sin ellas, `direccion_texto` no es nula. */
  lat: number | null;
  lng: number | null;
  precision_m: number | null;
  direccion_texto: string | null;
  /** Ruta local de la foto ya comprimida, o `null`. */
  foto_local: string | null;
  /** Cuando la recibio el SERVIDOR. `null` = todavia no esta arriba. */
  foto_subida_en: MomentoISO | null;
  foto_error: string | null;
  /** `1` = no recuperable (413, 415, archivo perdido): no se reintenta. */
  foto_descartada: Booleano;
  sync_estado: SyncEstado;
  sync_error: string | null;
  sincronizado_en: MomentoISO | null;
}

/** Un gasto de la ruta (T-30/T-31, D8): lo que el vendedor pago con la cobranza del dia. */
export interface Gasto {
  id: string;
  /** Dia de trabajo (`reloj.hoy()`), el de `fecha_operacion`. */
  fecha: FechaISO;
  vendedor_id: string;
  sucursal_id: string;
  campo_egreso_id: string;
  /** Copia del nombre del campo al guardar: se pinta sin join. */
  campo_nombre: string;
  /** Entero > 0. */
  monto_centavos: number;
  comentario: string | null;
  /** Cuando lo guardo el vendedor. Viaja como `ocurrido_en` y `datos.registrado_en`. */
  registrado_en: MomentoISO;
  /** Ruta local de la foto del ticket ya comprimida, o `null`. */
  foto_local: string | null;
  /** Cuando la recibio el SERVIDOR. `null` = todavia no esta arriba. */
  foto_subida_en: MomentoISO | null;
  foto_error: string | null;
  /** `1` = no recuperable (413, 415, archivo perdido): no se reintenta. */
  foto_descartada: Booleano;
  sync_estado: SyncEstado;
  sync_error: string | null;
  sincronizado_en: MomentoISO | null;
}

/** Estado de una carga (T-27). Sin check en SQLite: ver la migracion 017. */
export type EstadoCarga = 'pendiente' | 'aceptada' | 'rechazada';

/**
 * Una carga (la de la manana o una recarga) que produccion registro en el
 * portal (T-27). La escribe el pull o la respuesta del servidor; la tablet no
 * crea cargas ni cambia sus lineas.
 */
export interface Carga {
  id: string;
  vendedor_id: string;
  fecha: FechaISO;
  numero: number;
  estado: EstadoCarga;
  motivo_rechazo: string | null;
  version: number;
  respondida_en: MomentoISO | null;
  activo: Booleano;
  /** Cuando la tablet escribio la fila (pull o respuesta). */
  actualizado_en: MomentoISO;
}

export interface CargaDetalle {
  carga_id: string;
  presentacion_id: string;
  piezas: number;
  /**
   * Rediseno pieza 3: si el vendedor acepto el renglon. Nulo mientras la carga
   * esta pendiente y en las respondidas antes de la pieza 3: en una `aceptada`
   * cuenta como aceptado (`renglonAceptado`).
   */
  aceptada: 0 | 1 | null;
}

/**
 * T-27 pieza 2: los movimientos que no son venta (D1, D3). El rediseño (pieza 4)
 * suma el cambio fisico con un cliente: lo recibido regresa al inventario.
 */
export type TipoMovimiento = 'merma_cliente' | 'merma_trayecto' | 'consumo' | 'cambio';

/** `recibido` = entra a la camioneta (lo danado que devuelve el cliente); `entregado` = sale. */
export type SentidoMovimiento = 'recibido' | 'entregado';

/** Un movimiento de inventario (T-27 pieza 2). No se edita ni se borra en la app (D6). */
export interface Movimiento {
  id: string;
  /** Dia de trabajo (`reloj.hoy()`), el de `fecha_operacion`. */
  fecha: FechaISO;
  vendedor_id: string;
  /** Solo en la merma del cliente y el cambio. */
  cliente_id: string | null;
  tipo: TipoMovimiento;
  comentario: string | null;
  /** Rediseño pieza 4: solo en las mermas; `null` en las de antes de la 022. */
  motivo_merma_id: string | null;
  /** Copia del nombre del motivo al grabar. */
  motivo_nombre: string | null;
  /** Cuando lo guardo el vendedor. Viaja como `ocurrido_en` y `datos.registrado_en`. */
  registrado_en: MomentoISO;
  sync_estado: SyncEstado;
  sync_error: string | null;
  sincronizado_en: MomentoISO | null;
}

export interface MovimientoLinea {
  movimiento_id: string;
  presentacion_id: string;
  sentido: SentidoMovimiento;
  piezas: number;
}

/**
 * Un comentario de Mantenimiento Vehiculos tal como lo muestra la pantalla:
 * capturado en esta tablet (`syncEstado` con su estado de subida) o bajado del
 * servidor (`syncEstado: null`).
 */
export interface ComentarioVehiculo {
  id: string;
  vehiculoId: string;
  fecha: FechaISO;
  comentario: string;
  autor: string;
  registradoEn: MomentoISO;
  syncEstado: SyncEstado | null;
  /** Motivo del rechazo del servidor, si `syncEstado = 'error'`. */
  syncError: string | null;
}
