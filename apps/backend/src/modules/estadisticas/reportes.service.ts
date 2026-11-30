import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { hoyEnTijuana } from '../sincronizacion/operaciones';
import {
  normalizarSucursalPedida,
  resolverAlcance,
} from '../sucursales/alcance-sucursal';
import type {
  ConsultaCorteDto,
  ConsultaReportesDto,
  OpcionesReportesDto,
} from './dto/reportes.dto';
import { esFechaSoportada, validarRango } from './reglas-kilometraje';
import {
  ADMINISTRACION,
  aplicarTope,
  cobranzaPorDia,
  diasVencidos,
  resumenCxc,
  interpretarPersona,
  listaIds,
  TOPE_EXCEL,
  topeDe,
  ventasEnGeneral,
  ventasPorCliente,
  ventasPorProducto,
  type BloqueGeneral,
  type DiaCobranza,
  type ResumenCxc,
  type ConsultaReporte,
  type NotaPorCliente,
  type RenglonProducto,
  type Total,
} from './reglas-reportes';
import {
  LECTURA_MERMA,
  ReportesOperacionRepository,
} from './reportes-operacion.repository';
import {
  consumoResumido,
  mermaPorRegistro,
  totalCuentasPerdidas,
  type RenglonCliente,
  type RenglonCuentaPerdida,
  type RenglonProspecto,
  type RenglonConsumoDetallado,
  type RenglonConsumoResumido,
  type RenglonMerma,
  type RenglonProduccionCompras,
  type RenglonPromocion,
  type RenglonRetiro,
} from './reglas-reportes-operacion';
import {
  diasTranscurridos,
  resumenKilometraje,
  type RenglonKmDetallado,
  type RenglonKmResumido,
  type RenglonMantenimiento,
} from './reglas-reportes-vehiculos';
import { ReportesVehiculosRepository } from './reportes-vehiculos.repository';
import {
  ReportesRepository,
  type OpcionesReportes,
} from './reportes.repository';

/** Lo que reutilizan las Tareas 3–5: valida, resuelve el alcance e interpreta filtros. */
@Injectable()
export class ReportesService {
  constructor(
    private readonly repo: ReportesRepository,
    private readonly operacion: ReportesOperacionRepository,
    private readonly vehiculos: ReportesVehiculosRepository,
  ) {}

  /** `null` = todas las sucursales del usuario General. */
  private async codigoDelAlcance(
    usuarioId: string,
    sucursal: string | undefined,
  ): Promise<string | null> {
    // El guard valida la firma del token, no que el usuario siga existiendo.
    const usuario = await this.repo.buscarSucursalUsuario(usuarioId);
    if (!usuario) throw new UnauthorizedException('Sesión inválida.');
    const alcance = resolverAlcance(
      usuario.codigo,
      normalizarSucursalPedida(sucursal),
    );
    return alcance.tipo === 'una' ? alcance.codigo : null;
  }

  async consulta(
    usuarioId: string,
    dto: ConsultaReportesDto,
  ): Promise<ConsultaReporte> {
    const error = validarRango(dto.desde, dto.hasta);
    if (error) throw new BadRequestException(error);
    if (dto.hasta > hoyEnTijuana())
      throw new BadRequestException('La fecha no puede ser futura.');

    const vendedor = dto.vendedor?.trim() || null;
    if (vendedor !== null && vendedor !== 'administracion' && !isUUID(vendedor))
      throw new BadRequestException('El vendedor no es válido.');

    return {
      desde: dto.desde,
      hasta: dto.hasta,
      sucursalCodigo: await this.codigoDelAlcance(usuarioId, dto.sucursal),
      vendedor: vendedor === null ? null : vendedor.toLowerCase(),
      persona: interpretarPersona(dto.persona),
      clienteId: dto.cliente?.toLowerCase() ?? null,
      vehiculoId: dto.vehiculo?.toLowerCase() ?? null,
      presentaciones: listaIds(dto.presentaciones),
      productos: listaIds(dto.productos),
      causas: listaIds(dto.causas),
      excel: dto.excel === '1',
    };
  }

  async ventasGeneral(
    usuarioId: string,
    dto: ConsultaReportesDto,
  ): Promise<{
    desde: string;
    hasta: string;
    bloques: BloqueGeneral[];
    tope: number | null;
  }> {
    const c = await this.consulta(usuarioId, dto);
    const [sumas, nombres] = await Promise.all([
      this.repo.sumasVentas(c),
      this.repo.nombresSucursales(),
    ]);
    const todas = c.sucursalCodigo === null;
    const bloques = ventasEnGeneral(sumas, nombres, todas);
    // Con Todas, el bloque TODAS repite los renglones de las sucursales: el
    // tope cuenta solo los de cada sucursal.
    const { tope } = aplicarTope(
      (todas ? bloques.slice(1) : bloques).flatMap((b) => b.renglones),
      c.excel,
    );
    return {
      desde: c.desde,
      hasta: c.hasta,
      bloques:
        tope === null ? bloques : bloques.map((b) => ({ ...b, renglones: [] })),
      tope,
    };
  }

  async ventasProducto(
    usuarioId: string,
    dto: ConsultaReportesDto,
  ): Promise<{
    desde: string;
    hasta: string;
    dias: RenglonProducto[];
    totalRango: RenglonProducto[];
    total: Total;
    tope: number | null;
  }> {
    const c = await this.consulta(usuarioId, dto);
    const sumas = await this.repo.sumasVentas(c);
    const r = ventasPorProducto(sumas, c.sucursalCodigo === null);
    const { renglones, tope } = aplicarTope(r.dias, c.excel);
    return {
      desde: c.desde,
      hasta: c.hasta,
      dias: renglones,
      totalRango: r.totalRango,
      total: r.total,
      tope,
    };
  }

  async ventasCliente(
    usuarioId: string,
    dto: ConsultaReportesDto,
  ): Promise<{
    desde: string;
    hasta: string;
    tamanos: string[];
    notas: NotaPorCliente[];
    total: { piezasPorTamano: Record<string, number>; montoCentavos: number };
    tope: number | null;
  }> {
    const c = await this.consulta(usuarioId, dto);
    const lineas = await this.repo.lineasVentas(c);
    // Más líneas de las que se leen: la última nota podría venir cortada. No
    // se agrupa a medias; se pide acotar.
    if (lineas.length > TOPE_EXCEL) {
      return {
        desde: c.desde,
        hasta: c.hasta,
        tamanos: [],
        notas: [],
        total: { piezasPorTamano: {}, montoCentavos: 0 },
        tope: topeDe(c.excel),
      };
    }
    const r = ventasPorCliente(lineas);
    const { renglones, tope } = aplicarTope(r.notas, c.excel);
    return {
      desde: c.desde,
      hasta: c.hasta,
      tamanos: r.tamanos,
      notas: renglones,
      total: r.total,
      tope,
    };
  }

  /** Valida la fecha de cierre y resuelve el alcance (Cuentas por Cobrar). */
  async consultaCorte(
    usuarioId: string,
    dto: ConsultaCorteDto,
  ): Promise<{
    fecha: string;
    sucursalCodigo: string | null;
    clienteId: string | null;
    soloVencidas: boolean;
    excel: boolean;
  }> {
    if (!esFechaSoportada(dto.fecha))
      throw new BadRequestException('La fecha no es una fecha válida.');
    if (dto.fecha > hoyEnTijuana())
      throw new BadRequestException('La fecha no puede ser futura.');
    return {
      fecha: dto.fecha,
      sucursalCodigo: await this.codigoDelAlcance(usuarioId, dto.sucursal),
      clienteId: dto.cliente?.toLowerCase() ?? null,
      soloVencidas: dto.vencidas === '1',
      excel: dto.excel === '1',
    };
  }

  async cobranza(
    usuarioId: string,
    dto: ConsultaReportesDto,
  ): Promise<{
    desde: string;
    hasta: string;
    sucursal: string;
    dias: DiaCobranza[];
    total: Omit<DiaCobranza, 'fecha'>;
  }> {
    const c = await this.consulta(usuarioId, dto);
    const [movs, nombres] = await Promise.all([
      this.repo.movimientosCobranza(c.desde, c.hasta, c.sucursalCodigo),
      this.repo.nombresSucursales(),
    ]);
    const r = cobranzaPorDia(movs);
    return {
      desde: c.desde,
      hasta: c.hasta,
      sucursal:
        c.sucursalCodigo === null
          ? 'Todas'
          : (nombres[c.sucursalCodigo] ?? c.sucursalCodigo),
      dias: r.dias,
      total: r.total,
    };
  }

  async cuentasPorCobrar(
    usuarioId: string,
    dto: ConsultaCorteDto,
  ): Promise<{ fecha: string; filas: ResumenCxc[]; total: ResumenCxc }> {
    const c = await this.consultaCorte(usuarioId, dto);
    const [notas, nombres] = await Promise.all([
      this.repo.notasConSaldoAl(c.fecha, c.sucursalCodigo),
      this.repo.nombresSucursales(),
    ]);
    const r = resumenCxc(notas, c.fecha, nombres, c.sucursalCodigo === null);
    return { fecha: c.fecha, filas: r.filas, total: r.total };
  }

  async cuentasPorCobrarDetallado(
    usuarioId: string,
    dto: ConsultaCorteDto,
  ): Promise<{
    fecha: string;
    resumen: { filas: ResumenCxc[]; total: ResumenCxc };
    notas: {
      fecha: string;
      sucursalCodigo: string;
      folio: string;
      cliente: string;
      vendedor: string;
      diasCredito: number | null;
      saldoCentavos: number;
      diasVencidos: number | null;
    }[];
    totalSaldoCentavos: number;
    tope: number | null;
  }> {
    const c = await this.consultaCorte(usuarioId, dto);
    const [todas, nombres] = await Promise.all([
      this.repo.notasConSaldoAl(c.fecha, c.sucursalCodigo),
      this.repo.nombresSucursales(),
    ]);
    // El resumen ignora `cliente` y `vencidas`; la lista, no.
    const resumen = resumenCxc(
      todas,
      c.fecha,
      nombres,
      c.sucursalCodigo === null,
    );
    const notas = todas
      .filter((n) => c.clienteId === null || n.clienteId === c.clienteId)
      .map((n) => ({
        fecha: n.fecha,
        sucursalCodigo: n.sucursalCodigo,
        folio: n.folio,
        cliente: n.cliente,
        vendedor: n.vendedor ?? ADMINISTRACION,
        diasCredito: n.plazoDias,
        saldoCentavos: n.saldoCentavos,
        diasVencidos: diasVencidos(n.fecha, n.plazoDias, c.fecha),
      }))
      .filter(
        (n) =>
          !c.soloVencidas || (n.diasVencidos !== null && n.diasVencidos > 0),
      );
    const { renglones, tope } = aplicarTope(notas, c.excel);
    return {
      fecha: c.fecha,
      resumen,
      notas: renglones,
      totalSaldoCentavos: notas.reduce((s, n) => s + n.saldoCentavos, 0),
      tope,
    };
  }

  /** Tope, total y respuesta común de los reportes de producto. */
  private respuesta<T extends { cantidad: number }>(
    c: ConsultaReporte,
    filas: T[],
  ) {
    const { renglones, tope } = aplicarTope(filas, c.excel);
    return {
      desde: c.desde,
      hasta: c.hasta,
      renglones,
      total: filas.reduce((s, f) => s + f.cantidad, 0),
      tope,
    };
  }

  async merma(usuarioId: string, dto: ConsultaReportesDto) {
    const c = await this.consulta(usuarioId, dto);
    const lineas = await this.operacion.merma(c, dto.recibida === '1');
    // Llegó al límite de lectura: el último registro podría venir cortado.
    if (lineas.length > LECTURA_MERMA) {
      return {
        desde: c.desde,
        hasta: c.hasta,
        renglones: [] as RenglonMerma[],
        total: 0,
        tope: topeDe(c.excel),
      };
    }
    return this.respuesta<RenglonMerma>(c, mermaPorRegistro(lineas));
  }

  async retiroMerma(usuarioId: string, dto: ConsultaReportesDto) {
    const c = await this.consulta(usuarioId, dto);
    return this.respuesta<RenglonRetiro>(c, await this.operacion.retiros(c));
  }

  async promociones(usuarioId: string, dto: ConsultaReportesDto) {
    const c = await this.consulta(usuarioId, dto);
    const tipo =
      dto.tipoCliente === 'cliente' || dto.tipoCliente === 'prospecto'
        ? dto.tipoCliente
        : null;
    return this.respuesta<RenglonPromocion>(
      c,
      await this.operacion.promociones(c, tipo),
    );
  }

  async consumo(usuarioId: string, dto: ConsultaReportesDto) {
    const c = await this.consulta(usuarioId, dto);
    const detallado = dto.vista === 'detallado';
    const lineas = await this.operacion.consumo(c, detallado);
    if (detallado) {
      return this.respuesta<RenglonConsumoDetallado>(
        c,
        lineas.map(({ volumen: _v, ...resto }) => (void _v, resto)),
      );
    }
    return this.respuesta<RenglonConsumoResumido>(
      c,
      consumoResumido(
        lineas.map((l) => ({
          fecha: l.fecha,
          sucursalCodigo: l.sucursalCodigo,
          volumen: l.volumen,
          piezas: l.cantidad,
        })),
      ),
    );
  }

  async produccionCompras(usuarioId: string, dto: ConsultaReportesDto) {
    const c = await this.consulta(usuarioId, dto);
    return this.respuesta<RenglonProduccionCompras>(
      c,
      await this.operacion.produccionCompras(c),
    );
  }

  async cuentasPerdidas(usuarioId: string, dto: ConsultaReportesDto) {
    const c = await this.consulta(usuarioId, dto);
    const filas = await this.operacion.cuentasPerdidas(c);
    const { renglones, tope } = aplicarTope<RenglonCuentaPerdida>(
      filas,
      c.excel,
    );
    return {
      desde: c.desde,
      hasta: c.hasta,
      renglones,
      total: totalCuentasPerdidas(filas),
      tope,
    };
  }

  /** Prospectos y Clientes: sin `total`, solo renglones y tope. */
  private lista<T>(c: ConsultaReporte, filas: T[]) {
    const { renglones, tope } = aplicarTope(filas, c.excel);
    return { desde: c.desde, hasta: c.hasta, renglones, tope };
  }

  async prospectos(usuarioId: string, dto: ConsultaReportesDto) {
    const c = await this.consulta(usuarioId, dto);
    return this.lista<RenglonProspecto>(c, await this.operacion.prospectos(c));
  }

  async clientes(usuarioId: string, dto: ConsultaReportesDto) {
    const c = await this.consulta(usuarioId, dto);
    return this.lista<RenglonCliente>(c, await this.operacion.clientes(c));
  }

  /** Resumido (por vehículo) o Detallado (por registro), app y portal. */
  async kilometraje(usuarioId: string, dto: ConsultaReportesDto) {
    const c = await this.consulta(usuarioId, dto);
    const dias = diasTranscurridos(c.desde, c.hasta);
    const detallado = dto.vista === 'detallado';
    const filas = await this.vehiculos.kilometraje(c, detallado);
    if (detallado) {
      const renglones: RenglonKmDetallado[] = filas.map(
        ({ vehiculoId: _v, ...f }) => (
          void _v,
          { ...f, recorridosDecimas: f.kmFinalDecimas - f.kmInicialDecimas }
        ),
      );
      return { ...this.lista(c, renglones), dias };
    }
    // Más registros de los que se leen: el resumen saldría a medias.
    if (filas.length > TOPE_EXCEL)
      return {
        desde: c.desde,
        hasta: c.hasta,
        renglones: [] as RenglonKmResumido[],
        tope: topeDe(c.excel),
        dias,
      };
    const anteriores = await this.vehiculos.anteriores(c);
    return {
      ...this.lista(c, resumenKilometraje(filas, anteriores, c.desde, c.hasta)),
      dias,
    };
  }

  async mantenimientoVehiculos(usuarioId: string, dto: ConsultaReportesDto) {
    const c = await this.consulta(usuarioId, dto);
    return this.lista<RenglonMantenimiento>(
      c,
      await this.vehiculos.mantenimientos(c),
    );
  }

  async opciones(
    usuarioId: string,
    dto: OpcionesReportesDto,
  ): Promise<OpcionesReportes> {
    return this.repo.opciones(
      await this.codigoDelAlcance(usuarioId, dto.sucursal),
    );
  }
}
