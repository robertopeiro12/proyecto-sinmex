import { depsDePrueba, snapshotDePrueba, MOMENTO } from '../pruebas-apoyo';
import { crearRepositorioCatalogos } from './catalogos';
import { crearRepositorioJornadas } from './jornadas';
import { crearRepositorioRutas } from './rutas';

function conCatalogos() {
  const deps = depsDePrueba();
  const catalogos = crearRepositorioCatalogos(deps);
  catalogos.guardarSnapshot(snapshotDePrueba());
  return { deps, catalogos };
}

describe('repositorio de catalogos', () => {
  it('guarda el snapshot completo y lo deja consultable offline', () => {
    const { catalogos } = conCatalogos();

    expect(catalogos.listarClientes('suc-tj').map((c) => c.id)).toEqual(['cli-1']);
    expect(catalogos.obtenerCliente('cli-1')?.nombre).toBe('Abarrotes La Esquina');
    expect(catalogos.obtenerVendedorPorLogin('aperez')?.nombre).toBe('Abraham Perez');
  });

  it('sella cada fila con el momento de la bajada', () => {
    const { catalogos } = conCatalogos();
    expect(catalogos.obtenerCliente('cli-1')?.sincronizado_en).toBe(MOMENTO);
    expect(catalogos.frescuraCatalogos()).toBe(MOMENTO);
  });

  it('no lista prospectos como clientes de ruta', () => {
    const { catalogos } = conCatalogos();
    const ids = catalogos.listarClientes('suc-tj').map((c) => c.id);
    expect(ids).not.toContain('cli-2');
  });

  it('listarProspectos: solo tipo prospecto, activos, por nombre (T-75)', () => {
    const { deps, catalogos } = conCatalogos();
    expect(catalogos.listarProspectos('suc-tj').map((c) => c.id)).toEqual(['cli-2']);
    expect(catalogos.listarProspectos('suc-mx')).toEqual([]);
    deps.bd.runSync('update cliente set activo = 0 where id = $id', { $id: 'cli-2' });
    expect(catalogos.listarProspectos('suc-tj')).toEqual([]);
  });

  it('no lista vehiculos dados de baja', () => {
    const { catalogos } = conCatalogos();
    expect(catalogos.listarVehiculos('suc-tj').map((v) => v.id)).toEqual(['veh-1']);
  });

  it('no mezcla sucursales', () => {
    const { catalogos } = conCatalogos();
    expect(catalogos.listarClientes('suc-mx')).toEqual([]);
    expect(catalogos.listarVehiculos('suc-mx')).toEqual([]);
  });

  it('toma el precio vigente mas reciente que no sea futuro', () => {
    const { catalogos } = conCatalogos();

    // Hay precios desde 2026-01-01 (2500), 2026-08-01 (2800) y 2026-12-01 (3000).
    expect(catalogos.precioVigente('cli-1', 'pre-1', '2026-08-07')).toBe(2800);
    expect(catalogos.precioVigente('cli-1', 'pre-1', '2026-03-15')).toBe(2500);
    expect(catalogos.precioVigente('cli-1', 'pre-1', '2027-01-01')).toBe(3000);
  });

  it('devuelve null si no hay precio vigente para esa fecha o presentacion', () => {
    const { catalogos } = conCatalogos();
    expect(catalogos.precioVigente('cli-1', 'pre-1', '2025-12-31')).toBeNull();
    expect(catalogos.precioVigente('cli-1', 'pre-2', '2026-08-07')).toBeNull();
  });

  it('el segundo snapshot actualiza en vez de duplicar', () => {
    const { deps, catalogos } = conCatalogos();

    const segundo = snapshotDePrueba();
    segundo.clientes = [{ ...segundo.clientes![0]!, nombre: 'Abarrotes La Esquina S.A.' }];
    segundo.precios![1] = { ...segundo.precios![1]!, precio_centavos: 2900 };
    catalogos.guardarSnapshot(segundo);

    expect(catalogos.listarClientes('suc-tj')).toHaveLength(1);
    expect(catalogos.obtenerCliente('cli-1')?.nombre).toBe('Abarrotes La Esquina S.A.');
    expect(catalogos.precioVigente('cli-1', 'pre-1', '2026-08-07')).toBe(2900);
    expect(deps.bd.getAllSync<{ id: string }>('select id from cliente_precio')).toHaveLength(3);
  });

  it('un snapshot vacio no borra lo que ya habia (no deja al vendedor sin catalogo)', () => {
    const { catalogos } = conCatalogos();

    catalogos.guardarSnapshot({
      sucursales: [],
      vendedores: [],
      vehiculos: [],
      productos: [],
      presentaciones: [],
      clientes: [],
      precios: [],
    });

    expect(catalogos.listarClientes('suc-tj')).toHaveLength(1);
    expect(catalogos.listarVehiculos('suc-tj')).toHaveLength(1);
  });

  it('refrescar catalogos con la jornada abierta no rompe la llave foranea', () => {
    // Este es el caso del refresco de las 11:00/14:00: el vendedor ya abrio el
    // dia y su jornada apunta a sucursal, vendedor y vehiculo.
    const { deps, catalogos } = conCatalogos();
    const jornadas = crearRepositorioJornadas(deps);
    jornadas.abrir({ vendedorId: 'ven-1', vehiculoId: 'veh-1', kmInicial: 100 });

    expect(() => catalogos.guardarSnapshot(snapshotDePrueba())).not.toThrow();
    expect(jornadas.deHoy('ven-1')).not.toBeNull();
  });

  it('un snapshot que viola una llave foranea no deja la base a medias', () => {
    const { catalogos } = conCatalogos();

    const invalido = snapshotDePrueba();
    invalido.vehiculos = [
      { id: 'veh-9', nombre: 'Fantasma', sucursal_id: 'suc-inexistente', activo: 1 },
    ];

    expect(() => catalogos.guardarSnapshot(invalido)).toThrow();
    // La transaccion se revirtio entera: no quedo el vehiculo huerfano.
    expect(catalogos.listarVehiculos('suc-tj').map((v) => v.id)).toEqual(['veh-1']);
    expect(catalogos.listarClientes('suc-tj')).toHaveLength(1);
  });

  // ---------------------------------------------------------------- T-07

  describe('la baja llega como bandera, no como ausencia (T-07)', () => {
    it('un cliente dado de baja deja de listarse pero NO se borra', () => {
      // No se puede borrar: la operacion local (una jornada, una venta) puede
      // estar apuntandolo, y el snapshot se aplica con upsert justamente por
      // eso. Ver la migracion 002 y el contrato de sincronizacion.
      const { deps, catalogos } = conCatalogos();

      catalogos.guardarSnapshot({
        clientes: [{ ...snapshotDePrueba().clientes![0]!, activo: 0 }],
      });

      expect(catalogos.listarClientes('suc-tj')).toHaveLength(0);
      expect(catalogos.obtenerCliente('cli-1')).not.toBeNull();
      expect(deps.bd.getAllSync('select id from cliente')).toHaveLength(2);
    });

    it('un precio dado de baja deja de aplicarse y descubre el anterior', () => {
      const { catalogos } = conCatalogos();
      expect(catalogos.precioVigente('cli-1', 'pre-1', '2026-08-07')).toBe(2800);

      catalogos.guardarSnapshot({
        precios: [{ ...snapshotDePrueba().precios![1]!, activo: 0 }],
      });

      // Vuelve a valer el de 2026-01-01, que sigue activo.
      expect(catalogos.precioVigente('cli-1', 'pre-1', '2026-08-07')).toBe(2500);
    });
  });

  describe('notas pendientes por cobrar (T-07)', () => {
    it('bajan con el snapshot y se listan por cliente, mas viejas primero', () => {
      const { catalogos } = conCatalogos();
      const notas = catalogos.notasPendientesDe('cli-1');

      expect(notas.map((n) => n.id)).toEqual(['nota-1', 'nota-2']);
      expect(notas[0]!.saldo_centavos).toBe(15000);
      expect(notas[0]!.monto_total_centavos).toBe(25000);
      expect(notas[0]!.status).toBe('abonado');
    });

    it('una nota cerrada en el portal deja de poder cobrarse', () => {
      const { catalogos } = conCatalogos();

      catalogos.guardarSnapshot({
        notas: [{ ...snapshotDePrueba().notas![0]!, activo: 0 }],
      });

      expect(catalogos.notasPendientesDe('cli-1').map((n) => n.id)).toEqual(['nota-2']);
    });

    it('folioDeNota (pieza 5) lee el folio aunque la nota ya no este activa', () => {
      const { catalogos } = conCatalogos();
      expect(catalogos.folioDeNota('nota-1')).toBe('TJ260801AP01');

      catalogos.guardarSnapshot({
        notas: [{ ...snapshotDePrueba().notas![0]!, activo: 0 }],
      });
      expect(catalogos.folioDeNota('nota-1')).toBe('TJ260801AP01');
      expect(catalogos.folioDeNota('no-existe')).toBeNull();
    });

    it('guarda el detalle_json de la nota y una nota sin detalle lo deja en null (rediseño pieza 7)', () => {
      const { catalogos } = conCatalogos();
      expect(catalogos.notasPendientesDe('cli-1').map((n) => n.detalle_json)).toEqual([null, null]);

      const detalle = JSON.stringify({ lineas: [], promociones: [], creada_en: '2026-08-01T15:00:00.000Z' });
      catalogos.guardarSnapshot({
        notas: [{ ...snapshotDePrueba().notas![0]!, detalle_json: detalle }],
      });
      expect(catalogos.notasPendientesDe('cli-1').map((n) => n.detalle_json)).toEqual([detalle, null]);

      // Un pull de un servidor que no lo manda lo vuelve null: lo que guarda es lo que llego.
      catalogos.guardarSnapshot({ notas: [snapshotDePrueba().notas![0]!] });
      expect(catalogos.notasPendientesDe('cli-1')[0]!.detalle_json).toBeNull();
    });

    it('un cliente sin notas devuelve lista vacia, no null', () => {
      const { catalogos } = conCatalogos();
      expect(catalogos.notasPendientesDe('cli-2')).toEqual([]);
    });

    it('publicarCambio sube la version y avisa, para quien escribe fuera del snapshot (T-20)', () => {
      const { catalogos } = conCatalogos();
      const antes = catalogos.version();
      let avisos = 0;
      const dejar = catalogos.suscribir(() => {
        avisos += 1;
      });

      catalogos.publicarCambio();

      expect(catalogos.version()).toBe(antes + 1);
      expect(avisos).toBe(1);
      dejar();
    });

    it('guarda los abonos de cada nota y el saldo a favor del cliente (T-20)', () => {
      const { catalogos } = conCatalogos();
      expect(JSON.parse(catalogos.notasPendientesDe('cli-1')[0]!.abonos_json)).toEqual([
        { fecha_pago: '2026-08-03', monto_centavos: 10000, metodo_pago: 'efectivo' },
      ]);
      expect(catalogos.obtenerCliente('cli-1')?.saldo_favor_centavos).toBe(0);

      catalogos.guardarSnapshot({
        clientes: [{ ...snapshotDePrueba().clientes![0]!, saldo_favor_centavos: 4550 }],
      });
      expect(catalogos.obtenerCliente('cli-1')?.saldo_favor_centavos).toBe(4550);
    });
  });

  /**
   * El defecto bloqueante encontrado en dispositivo real el 2026-08-23: tras el
   * primer login de una instalacion nueva, "Abrir el dia" seguia diciendo "Sin
   * vehiculos en el catalogo local" aunque el `pull` ya habia escrito la fila.
   * Ver `40-Equipo/Bitacora/2026-08-23.md` en el vault.
   */
  describe('senal de cambio del catalogo', () => {
    it('la version arranca en cero y sube con cada snapshot con novedades', () => {
      const deps = depsDePrueba();
      const catalogos = crearRepositorioCatalogos(deps);

      expect(catalogos.version()).toBe(0);
      catalogos.guardarSnapshot(snapshotDePrueba());
      expect(catalogos.version()).toBe(1);
      catalogos.guardarSnapshot({ vehiculos: [snapshotDePrueba().vehiculos![0]!] });
      expect(catalogos.version()).toBe(2);
    });

    it('avisa a quien este suscrito, y deja de avisarle al darse de baja', () => {
      const { catalogos } = conCatalogos();
      const avisos: number[] = [];

      const dejarDeEscuchar = catalogos.suscribir(() => avisos.push(catalogos.version()));

      catalogos.guardarSnapshot({ vehiculos: [snapshotDePrueba().vehiculos![0]!] });
      catalogos.guardarSnapshot({ clientes: [snapshotDePrueba().clientes![0]!] });
      expect(avisos).toEqual([2, 3]);

      dejarDeEscuchar();
      catalogos.guardarSnapshot({ vehiculos: [snapshotDePrueba().vehiculos![0]!] });
      expect(avisos).toEqual([2, 3]);
    });

    it('un pull que no trae nada no despierta a nadie', () => {
      // El caso del refresco de media manana (T-44): lo normal es que no haya
      // novedades, y repintar todas las pantallas abiertas por nada seria peor
      // que no avisar.
      const { catalogos } = conCatalogos();
      const versionAntes = catalogos.version();
      let avisos = 0;
      catalogos.suscribir(() => (avisos += 1));

      catalogos.guardarSnapshot({});
      catalogos.guardarSnapshot({ vehiculos: [] });

      expect(avisos).toBe(0);
      expect(catalogos.version()).toBe(versionAntes);
    });

    /**
     * La reproduccion del defecto, sin dispositivo.
     *
     * `useMemo` en miniatura: recalcula solo si alguna dependencia cambio. Es
     * exactamente lo que hacia la pantalla, y basta para demostrar por que se
     * quedaba en blanco y por que la version lo arregla.
     */
    it('sin la version en las dependencias, la pantalla se queda con el catalogo vacio', () => {
      const deps = depsDePrueba();
      const catalogos = crearRepositorioCatalogos(deps);

      // Las dos pantallas hacen la MISMA consulta. Lo unico que las distingue
      // son las dependencias con las que la memorizan.
      const comoEstaba = memo(() => catalogos.listarVehiculos('suc-tj'));
      const conLaSenal = memo(() => catalogos.listarVehiculos('suc-tj'));

      const depsViejas = () => [catalogos, 'suc-tj'];
      const depsNuevas = () => [catalogos, 'suc-tj', catalogos.version()];

      // Primer render en una instalacion nueva: el pull todavia no ha bajado.
      expect(comoEstaba(depsViejas())).toEqual([]);
      expect(conLaSenal(depsNuevas())).toEqual([]);

      // El pull escribe el vehiculo en SQLite. La fila ya esta ahi...
      catalogos.guardarSnapshot(snapshotDePrueba());
      expect(catalogos.listarVehiculos('suc-tj').map((v) => v.id)).toEqual(['veh-1']);

      // ...pero con las dependencias de antes del arreglo —la capa de datos y
      // la sucursal, que no cambian nunca— la pantalla NO vuelve a consultar.
      // Este es el bloqueo: el vendedor no puede abrir el dia.
      expect(comoEstaba(depsViejas())).toEqual([]);

      // Con la version del catalogo en las dependencias, si.
      expect(conLaSenal(depsNuevas()).map((v) => v.id)).toEqual(['veh-1']);
    });
  });

  describe('tipos de negocio (T-40)', () => {
    it('lista solo los activos, por nombre', () => {
      const { catalogos } = conCatalogos();

      expect(catalogos.listarTiposNegocio().map((t) => t.nombre)).toEqual([
        'Abarrotes',
        'Taqueria',
      ]);
    });

    it('obtenerTipoNegocio devuelve tambien uno dado de baja', () => {
      // Hace falta para poder NOMBRAR el giro de un prospecto ya capturado: la
      // fila no se borra, solo deja de ofrecerse (politica de purga de T-07).
      const { catalogos } = conCatalogos();

      expect(catalogos.obtenerTipoNegocio('tn-3')).toMatchObject({
        nombre: 'Ciber (baja)',
        activo: 0,
      });
      expect(catalogos.obtenerTipoNegocio('no-existe')).toBeNull();
    });

    it('una baja posterior deja de ofrecerse sin borrar la fila', () => {
      const { catalogos } = conCatalogos();
      catalogos.guardarSnapshot({
        tiposNegocio: [{ id: 'tn-2', nombre: 'Taqueria', activo: 0 }],
      });

      expect(catalogos.listarTiposNegocio().map((t) => t.id)).toEqual(['tn-1']);
      expect(catalogos.obtenerTipoNegocio('tn-2')).toMatchObject({ activo: 0 });
    });
  });
});

/**
 * `useMemo` reducido a lo esencial, para poder probar en Node la regla de
 * invalidacion que en la app aplica React.
 *
 * No pretende imitar a React: solo su unica regla relevante aqui — el valor se
 * recalcula si y solo si alguna dependencia cambio de identidad.
 */
function memo<T>(calcular: () => T): (dependencias: unknown[]) => T {
  let anteriores: unknown[] | null = null;
  let valor: T;

  return (dependencias) => {
    const cambio =
      anteriores === null ||
      dependencias.length !== anteriores.length ||
      dependencias.some((d, i) => !Object.is(d, anteriores![i]));

    if (cambio) {
      anteriores = dependencias;
      valor = calcular();
    }
    return valor;
  };
}

describe('presentaciones para vender (T-16)', () => {
  it('lista cada presentacion activa con el precio vigente del cliente, o null', () => {
    const { catalogos } = conCatalogos();
    expect(catalogos.presentacionesParaVenta('cli-1', '2026-08-07')).toEqual([
      { presentacion_id: 'pre-1', producto_nombre: 'Jamaica', volumen: '1 L', precio_centavos: 2800 },
      { presentacion_id: 'pre-2', producto_nombre: 'Jamaica', volumen: '500 ml', precio_centavos: null },
    ]);
  });

  it('el precio es el vigente en la fecha pedida', () => {
    const { catalogos } = conCatalogos();
    const marzo = catalogos.presentacionesParaVenta('cli-1', '2026-03-15');
    expect(marzo.find((p) => p.presentacion_id === 'pre-1')?.precio_centavos).toBe(2500);
  });

  it('a un prospecto sin lista le ofrece todo sin precio (para regalar como promocion)', () => {
    const { catalogos } = conCatalogos();
    expect(
      catalogos.presentacionesParaVenta('cli-2', '2026-08-07').map((p) => p.precio_centavos),
    ).toEqual([null, null]);
  });

  it('no ofrece una presentacion dada de baja', () => {
    const { catalogos } = conCatalogos();
    catalogos.guardarSnapshot({
      presentaciones: [{ id: 'pre-2', producto_id: 'pro-1', volumen: '500 ml', activo: 0 }],
    });
    expect(
      catalogos.presentacionesParaVenta('cli-1', '2026-08-07').map((p) => p.presentacion_id),
    ).toEqual(['pre-1']);
  });

  it('no ofrece nada de un producto desactivado', () => {
    const { catalogos } = conCatalogos();
    catalogos.guardarSnapshot({ productos: [{ id: 'pro-1', nombre: 'Jamaica', activo: 0 }] });
    expect(catalogos.presentacionesParaVenta('cli-1', '2026-08-07')).toEqual([]);
  });
});

describe('guardarSnapshot con las promociones (T-74)', () => {
  it('escribe las promociones del snapshot y una baja llega como activo: 0', () => {
    const { deps, catalogos } = conCatalogos();
    const activos = () =>
      deps.bd.getAllSync<{ id: string; activo: number; se_repite: number }>(
        'select id, activo, se_repite from promocion order by id',
      );
    expect(activos()).toEqual([
      { id: 'promo-general', activo: 1, se_repite: 1 },
      { id: 'promo-prospecto', activo: 1, se_repite: 0 },
    ]);

    catalogos.guardarSnapshot({
      promociones: [{ ...snapshotDePrueba().promociones![0]!, activo: 0 }],
    });
    expect(activos().map((p) => [p.id, p.activo])).toEqual([
      ['promo-general', 0],
      ['promo-prospecto', 1],
    ]);
  });

  it('el cliente ya no escribe promocion y si primera_venta_en', () => {
    const { deps, catalogos } = conCatalogos();
    catalogos.guardarSnapshot({
      clientes: [
        { ...snapshotDePrueba().clientes![0]!, primera_venta_en: '2026-10-14T00:00:00.000Z' },
      ],
    });
    expect(
      deps.bd.getFirstSync('select promocion, primera_venta_en from cliente where id = $id', {
        $id: 'cli-1',
      }),
    ).toEqual({ promocion: 'ninguna', primera_venta_en: '2026-10-14T00:00:00.000Z' });
  });
});

describe('guardarSnapshot con la ruta del dia (T-37)', () => {
  const fila = {
    id: 'srv-1',
    cliente_id: 'cli-9',
    fecha: '2026-08-07',
    orden: 1,
    origen: 'oficina' as const,
    activo: 1 as const,
  };
  const clienteNuevo = () => ({
    ...snapshotDePrueba().clientes![0]!,
    id: 'cli-9',
    nombre: 'Cliente nuevo en el mismo pull',
  });

  it('aplica la ruta DESPUES de los clientes: un cliente nuevo y su fila pueden venir juntos', () => {
    const deps = depsDePrueba();
    const catalogos = crearRepositorioCatalogos(deps);
    const rutas = crearRepositorioRutas(deps, { catalogos });

    catalogos.guardarSnapshot({
      ...snapshotDePrueba(),
      clientes: [...(snapshotDePrueba().clientes ?? []), clienteNuevo()],
      rutas: [fila],
    });

    expect(rutas.delDia('ven-1', '2026-08-07').map((f) => f.id)).toEqual(['srv-1']);
  });

  it('el snapshot entero entra aunque una ruta apunte a un cliente desconocido (Review Focus 1)', () => {
    const deps = depsDePrueba();
    const catalogos = crearRepositorioCatalogos(deps);

    catalogos.guardarSnapshot({ ...snapshotDePrueba(), rutas: [fila] });

    expect(catalogos.obtenerCliente('cli-1')).not.toBeNull();
    expect(deps.bd.getAllSync('select id from ruta')).toEqual([]);
  });

  it('un pull que solo trae ruta avisa a las pantallas', () => {
    const { catalogos } = conCatalogos();
    const antes = catalogos.version();

    catalogos.guardarSnapshot({ rutas: [{ ...fila, cliente_id: 'cli-1' }] });

    expect(catalogos.version()).toBeGreaterThan(antes);
  });
});

describe('motivos de visita (T-39)', () => {
  it('lista solo los activos, por nombre, con sus casillas', () => {
    const { catalogos } = conCatalogos();
    expect(catalogos.listarMotivosVisita().map((m) => [m.nombre, m.exige_foto, m.exige_atendio])).toEqual([
      ['Cerrado', 1, 0],
      ['No estaba el encargado', 1, 1],
      ['Tenía producto', 0, 0],
    ]);
  });

  it('obtenerMotivoVisita encuentra tambien uno dado de baja (una visita guardada lo nombra)', () => {
    const { catalogos } = conCatalogos();
    expect(catalogos.obtenerMotivoVisita('mot-baja')).toMatchObject({ nombre: 'Vacaciones', activo: 0 });
    expect(catalogos.obtenerMotivoVisita('no-existe')).toBeNull();
  });

  it('la baja llega como bandera: el pull siguiente lo deja de ofrecer', () => {
    const { catalogos } = conCatalogos();
    catalogos.guardarSnapshot({
      motivosVisita: [{ id: 'mot-cerrado', nombre: 'Cerrado', exige_foto: 1, exige_atendio: 0, activo: 0 }],
    });
    expect(catalogos.listarMotivosVisita().map((m) => m.id)).not.toContain('mot-cerrado');
  });
});

describe('motivos de merma (rediseño pieza 4)', () => {
  it('lista los activos de cada bandera, por nombre; los de almacen no salen', () => {
    const { catalogos } = conCatalogos();
    expect(catalogos.listarMotivosMerma('cliente').map((m) => m.nombre)).toEqual(['Caducado', 'Reventado']);
    expect(catalogos.listarMotivosMerma('vehiculo').map((m) => m.nombre)).toEqual([
      'Golpe en el camino',
      'Reventado',
    ]);
  });

  it('obtenerMotivoMerma encuentra tambien uno dado de baja', () => {
    const { catalogos } = conCatalogos();
    expect(catalogos.obtenerMotivoMerma('mm-baja')).toMatchObject({ nombre: 'Derramado', activo: 0 });
    expect(catalogos.obtenerMotivoMerma('no-existe')).toBeNull();
  });

  it('la baja llega como bandera: el pull siguiente lo deja de ofrecer', () => {
    const { catalogos } = conCatalogos();
    catalogos.guardarSnapshot({
      motivosMerma: [{ id: 'mm-caducado', nombre: 'Caducado', aplica_cliente: 1, aplica_vehiculo: 0, activo: 0 }],
    });
    expect(catalogos.listarMotivosMerma('cliente').map((m) => m.id)).toEqual(['mm-reventado']);
  });
});

describe('foto del cliente (T-39, D9)', () => {
  it('el pull escribe foto_subida_en y no pisa la marca de la cache', () => {
    const { catalogos } = conCatalogos();
    const base = snapshotDePrueba().clientes![0]!;
    catalogos.guardarSnapshot({ clientes: [{ ...base, foto_subida_en: '2026-10-17T19:00:00.000Z' }] });
    catalogos.marcarFotoDescargada('cli-1', '2026-10-17T19:00:00.000Z');

    catalogos.guardarSnapshot({ clientes: [{ ...base, foto_subida_en: '2026-10-18T09:00:00.000Z' }] });
    expect(catalogos.obtenerCliente('cli-1')).toMatchObject({
      foto_subida_en: '2026-10-18T09:00:00.000Z',
      foto_cache_subida_en: '2026-10-17T19:00:00.000Z',
    });
  });

  it('un servidor anterior a T-39 no manda foto_subida_en: queda null', () => {
    const { catalogos } = conCatalogos();
    expect(catalogos.obtenerCliente('cli-1')?.foto_subida_en).toBeNull();
  });
});

describe('origen de la ubicacion del cliente (T-72, D3)', () => {
  it('el pull lo guarda', () => {
    const { catalogos } = conCatalogos();
    const base = snapshotDePrueba().clientes![0]!;
    catalogos.guardarSnapshot({ clientes: [{ ...base, ubicacion_origen: 'geocodificada' }] });
    expect(catalogos.obtenerCliente('cli-1')?.ubicacion_origen).toBe('geocodificada');
  });

  it('un servidor anterior a T-72 no lo manda: queda null', () => {
    const { catalogos } = conCatalogos();
    expect(catalogos.obtenerCliente('cli-1')?.ubicacion_origen).toBeNull();
  });
});

describe('campos de egreso (T-30/T-31, D6)', () => {
  it('lista los activos por nombre, con y sin la casilla', () => {
    const { catalogos } = conCatalogos();
    expect(catalogos.listarCamposEgreso().map((c) => [c.nombre, c.se_usa_en_app])).toEqual([
      ['Envases', 0],
      ['Gasolina', 1],
      ['Hielo', 1],
    ]);
  });

  it('obtenerCampoEgreso encuentra tambien uno dado de baja (un gasto guardado lo nombra)', () => {
    const { catalogos } = conCatalogos();
    expect(catalogos.obtenerCampoEgreso('ce-baja')).toMatchObject({ nombre: 'Celular', activo: 0 });
    expect(catalogos.obtenerCampoEgreso('no-existe')).toBeNull();
  });

  it('la casilla y la baja llegan en el pull siguiente', () => {
    const { catalogos } = conCatalogos();
    catalogos.guardarSnapshot({
      camposEgreso: [
        { id: 'ce-hielo', nombre: 'Hielo', tipo: 'operacion', se_usa_en_app: 0, activo: 1 },
        { id: 'ce-gasolina', nombre: 'Gasolina', tipo: 'operacion', se_usa_en_app: 1, activo: 0 },
      ],
    });
    expect(catalogos.obtenerCampoEgreso('ce-hielo')?.se_usa_en_app).toBe(0);
    expect(catalogos.listarCamposEgreso().map((c) => c.id)).not.toContain('ce-gasolina');
  });
});

describe('guardarSnapshot con ruta del dia y notas asignadas', () => {
  const rutaDia = {
    id: 'rd-1',
    fecha: '2026-08-07',
    nombre_ruta: 'Ruta Norte',
    vehiculo_id: null,
    activo: 1 as const,
  };
  const asignada = {
    id: 'na-1',
    venta_nota_id: 'nota-1',
    fecha: '2026-08-07',
    condicion_venta: 'liquidar' as const,
    activo: 1 as const,
  };

  it('guarda rutas_dia y notas_asignadas sellando sincronizado_en', () => {
    const { deps, catalogos } = conCatalogos();

    catalogos.guardarSnapshot({ rutasDia: [rutaDia], notasAsignadas: [asignada] });

    expect(deps.bd.getAllSync('select * from ruta_dia')).toEqual([
      { ...rutaDia, sincronizado_en: MOMENTO },
    ]);
    expect(deps.bd.getAllSync('select * from nota_asignada')).toEqual([
      { ...asignada, sincronizado_en: MOMENTO },
    ]);
  });

  it('un pull incremental con la asignacion en activo 0 la deja dada de baja', () => {
    const { deps, catalogos } = conCatalogos();
    catalogos.guardarSnapshot({ notasAsignadas: [asignada] });

    catalogos.guardarSnapshot({ notasAsignadas: [{ ...asignada, activo: 0 }] });

    expect(
      deps.bd.getAllSync('select id, activo from nota_asignada'),
    ).toEqual([{ id: 'na-1', activo: 0 }]);
  });

  it('un pull sin esas colecciones no borra lo guardado', () => {
    const { deps, catalogos } = conCatalogos();
    catalogos.guardarSnapshot({ rutasDia: [rutaDia], notasAsignadas: [asignada] });

    catalogos.guardarSnapshot({ ...snapshotDePrueba() });

    expect(deps.bd.getAllSync('select id from ruta_dia')).toHaveLength(1);
    expect(deps.bd.getAllSync('select id from nota_asignada')).toHaveLength(1);
  });
});

describe('vehiculoAsignadoHoy (rediseño, pieza 1)', () => {
  // `depsDePrueba()` vive el 2026-08-07.
  const HOY = '2026-08-07';
  const rutaDia = { id: 'rd1', fecha: HOY, nombre_ruta: 'Lunes 1', vehiculo_id: 'veh-1', activo: 1 as const };

  it('da el vehiculo de la ruta_dia viva de hoy', () => {
    const { catalogos } = conCatalogos();
    catalogos.guardarSnapshot({ rutasDia: [rutaDia] });
    expect(catalogos.vehiculoAsignadoHoy()).toBe('veh-1');
  });

  it('dada de baja, de ayer, sin vehiculo o sin ruta: null', () => {
    const { catalogos } = conCatalogos();
    expect(catalogos.vehiculoAsignadoHoy()).toBeNull();
    catalogos.guardarSnapshot({ rutasDia: [{ ...rutaDia, activo: 0 }] });
    expect(catalogos.vehiculoAsignadoHoy()).toBeNull();
    catalogos.guardarSnapshot({ rutasDia: [{ ...rutaDia, id: 'rd0', fecha: '2026-08-06' }] });
    expect(catalogos.vehiculoAsignadoHoy()).toBeNull();
    catalogos.guardarSnapshot({ rutasDia: [{ ...rutaDia, id: 'rd2', vehiculo_id: null }] });
    expect(catalogos.vehiculoAsignadoHoy()).toBeNull();
  });
});

describe('mantenimientos_vehiculo en el snapshot', () => {
  const fila = {
    id: 'm1',
    vehiculo_id: 'veh-1',
    fecha: '2026-08-06',
    comentario: 'balatas',
    autor: 'Berta Ruiz',
    registrado_en: '2026-08-06T18:00:00.000Z',
  };
  const contar = (bd: ReturnType<typeof depsDePrueba>['bd']) =>
    bd.getFirstSync<{ n: number }>('select count(*) as n from mantenimiento_vehiculo_bajado')?.n;

  it('la coleccion reemplaza la copia; vacia, la vacia', () => {
    const { deps, catalogos } = conCatalogos();
    catalogos.guardarSnapshot({ mantenimientos: [fila] });
    expect(contar(deps.bd)).toBe(1);
    catalogos.guardarSnapshot({ mantenimientos: [] });
    expect(contar(deps.bd)).toBe(0);
  });

  it('sin la coleccion (servidor anterior) no toca la copia', () => {
    const { deps, catalogos } = conCatalogos();
    catalogos.guardarSnapshot({ mantenimientos: [fila] });
    catalogos.guardarSnapshot({});
    expect(contar(deps.bd)).toBe(1);
  });

  it('la misma coleccion otra vez no avisa de un cambio', () => {
    const { catalogos } = conCatalogos();
    catalogos.guardarSnapshot({ mantenimientos: [fila] });
    const antes = catalogos.version();
    catalogos.guardarSnapshot({ mantenimientos: [fila] });
    expect(catalogos.version()).toBe(antes);
  });
});
