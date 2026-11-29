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
  ConsultaReportesDto,
  OpcionesReportesDto,
} from './dto/reportes.dto';
import { validarRango } from './reglas-kilometraje';
import {
  aplicarTope,
  interpretarPersona,
  listaIds,
  ventasEnGeneral,
  ventasPorCliente,
  ventasPorProducto,
  type BloqueGeneral,
  type ConsultaReporte,
  type NotaPorCliente,
  type RenglonProducto,
  type Total,
} from './reglas-reportes';
import {
  ReportesRepository,
  type OpcionesReportes,
} from './reportes.repository';

/** Lo que reutilizan las Tareas 3–5: valida, resuelve el alcance e interpreta filtros. */
@Injectable()
export class ReportesService {
  constructor(private readonly repo: ReportesRepository) {}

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
    const [lineas, nombres] = await Promise.all([
      this.repo.lineasVentas(c),
      this.repo.nombresSucursales(),
    ]);
    const bloques = ventasEnGeneral(lineas, nombres, c.sucursalCodigo === null);
    const { tope } = aplicarTope(
      bloques.flatMap((b) => b.renglones),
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
    const lineas = await this.repo.lineasVentas(c);
    const r = ventasPorProducto(lineas, c.sucursalCodigo === null);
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

  async opciones(
    usuarioId: string,
    dto: OpcionesReportesDto,
  ): Promise<OpcionesReportes> {
    return this.repo.opciones(
      await this.codigoDelAlcance(usuarioId, dto.sucursal),
    );
  }
}
