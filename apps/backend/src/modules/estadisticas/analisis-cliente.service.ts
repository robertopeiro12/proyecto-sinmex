import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { hoyEnTijuana } from '../sincronizacion/operaciones';
import { AnalisisClienteRepository } from './analisis-cliente.repository';
import type { ConsultaAnalisisClienteDto } from './dto/analisis-cliente.dto';
import { armarAnalisis, type AnalisisCliente } from './reglas-analisis-cliente';
import { validarRango } from './reglas-kilometraje';
import { ReportesRepository } from './reportes.repository';

/** Información → Análisis de Cliente: la fotografía de un cliente en un rango. */
@Injectable()
export class AnalisisClienteService {
  constructor(
    private readonly repo: AnalisisClienteRepository,
    private readonly reportes: ReportesRepository,
  ) {}

  async analisis(
    usuarioId: string,
    dto: ConsultaAnalisisClienteDto,
  ): Promise<AnalisisCliente> {
    const error = validarRango(dto.desde, dto.hasta);
    if (error) throw new BadRequestException(error);
    if (dto.hasta > hoyEnTijuana())
      throw new BadRequestException('La fecha no puede ser futura.');

    // El guard valida la firma del token, no que el usuario siga existiendo.
    const usuario = await this.reportes.buscarSucursalUsuario(usuarioId);
    if (!usuario) throw new UnauthorizedException('Sesión inválida.');
    const cliente = await this.repo.cliente(dto.cliente.toLowerCase());
    // Otra sucursal, prospecto, dado de baja o inexistente: el mismo 404.
    if (
      !cliente ||
      (usuario.codigo !== null && usuario.codigo !== cliente.sucursalCodigo)
    )
      throw new NotFoundException('No existe ese cliente.');

    const r = { clienteId: cliente.id, desde: dto.desde, hasta: dto.hasta };
    const [lineas, diasEnRuta, diasDeCompra, notas] = await Promise.all([
      this.repo.lineas(r),
      this.repo.diasEnRuta(r),
      this.repo.diasDeCompra(r),
      this.reportes.notasConSaldoAl(dto.hasta, null, cliente.id),
    ]);
    return armarAnalisis({
      cliente: {
        id: cliente.id,
        nombre: cliente.nombre,
        sucursalCodigo: cliente.sucursalCodigo,
        diasCredito: cliente.diasCredito,
      },
      desde: dto.desde,
      hasta: dto.hasta,
      lineas,
      diasEnRuta,
      diasDeCompra,
      notas,
    });
  }
}
