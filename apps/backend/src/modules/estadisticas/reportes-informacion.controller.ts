import { Controller, Get, Query } from '@nestjs/common';
import { RequierePermiso } from '../auth/requiere-permiso.decorator';
import { UsuarioActual } from '../auth/usuario-actual.decorator';
import {
  ConsultaCorteDto,
  ConsultaReportesDto,
  OpcionesReportesDto,
} from './dto/reportes.dto';
import { ReportesService } from './reportes.service';

/** Reportes fijos del Módulo de Información (Información → Reportes): `reportes.ver`. */
@Controller('reportes/informacion')
export class ReportesInformacionController {
  constructor(private readonly reportes: ReportesService) {}

  @Get('ventas-general')
  @RequierePermiso('reportes.ver')
  ventasGeneral(
    @UsuarioActual() usuarioId: string,
    @Query() q: ConsultaReportesDto,
  ) {
    return this.reportes.ventasGeneral(usuarioId, q);
  }

  @Get('ventas-producto')
  @RequierePermiso('reportes.ver')
  ventasProducto(
    @UsuarioActual() usuarioId: string,
    @Query() q: ConsultaReportesDto,
  ) {
    return this.reportes.ventasProducto(usuarioId, q);
  }

  @Get('ventas-cliente')
  @RequierePermiso('reportes.ver')
  ventasCliente(
    @UsuarioActual() usuarioId: string,
    @Query() q: ConsultaReportesDto,
  ) {
    return this.reportes.ventasCliente(usuarioId, q);
  }

  @Get('cobranza')
  @RequierePermiso('reportes.ver')
  cobranza(
    @UsuarioActual() usuarioId: string,
    @Query() q: ConsultaReportesDto,
  ) {
    return this.reportes.cobranza(usuarioId, q);
  }

  @Get('cuentas-por-cobrar')
  @RequierePermiso('reportes.ver')
  cuentasPorCobrar(
    @UsuarioActual() usuarioId: string,
    @Query() q: ConsultaCorteDto,
  ) {
    return this.reportes.cuentasPorCobrar(usuarioId, q);
  }

  @Get('cuentas-por-cobrar-detallado')
  @RequierePermiso('reportes.ver')
  cuentasPorCobrarDetallado(
    @UsuarioActual() usuarioId: string,
    @Query() q: ConsultaCorteDto,
  ) {
    return this.reportes.cuentasPorCobrarDetallado(usuarioId, q);
  }

  @Get('cuentas-perdidas')
  @RequierePermiso('reportes.ver')
  cuentasPerdidas(
    @UsuarioActual() usuarioId: string,
    @Query() q: ConsultaReportesDto,
  ) {
    return this.reportes.cuentasPerdidas(usuarioId, q);
  }

  @Get('merma')
  @RequierePermiso('reportes.ver')
  merma(@UsuarioActual() usuarioId: string, @Query() q: ConsultaReportesDto) {
    return this.reportes.merma(usuarioId, q);
  }

  @Get('retiro-merma')
  @RequierePermiso('reportes.ver')
  retiroMerma(
    @UsuarioActual() usuarioId: string,
    @Query() q: ConsultaReportesDto,
  ) {
    return this.reportes.retiroMerma(usuarioId, q);
  }

  @Get('promociones')
  @RequierePermiso('reportes.ver')
  promociones(
    @UsuarioActual() usuarioId: string,
    @Query() q: ConsultaReportesDto,
  ) {
    return this.reportes.promociones(usuarioId, q);
  }

  @Get('consumo')
  @RequierePermiso('reportes.ver')
  consumo(@UsuarioActual() usuarioId: string, @Query() q: ConsultaReportesDto) {
    return this.reportes.consumo(usuarioId, q);
  }

  @Get('produccion-compras')
  @RequierePermiso('reportes.ver')
  produccionCompras(
    @UsuarioActual() usuarioId: string,
    @Query() q: ConsultaReportesDto,
  ) {
    return this.reportes.produccionCompras(usuarioId, q);
  }

  @Get('prospectos')
  @RequierePermiso('reportes.ver')
  prospectos(
    @UsuarioActual() usuarioId: string,
    @Query() q: ConsultaReportesDto,
  ) {
    return this.reportes.prospectos(usuarioId, q);
  }

  @Get('clientes')
  @RequierePermiso('reportes.ver')
  clientes(
    @UsuarioActual() usuarioId: string,
    @Query() q: ConsultaReportesDto,
  ) {
    return this.reportes.clientes(usuarioId, q);
  }

  @Get('kilometraje')
  @RequierePermiso('reportes.ver')
  kilometraje(
    @UsuarioActual() usuarioId: string,
    @Query() q: ConsultaReportesDto,
  ) {
    return this.reportes.kilometraje(usuarioId, q);
  }

  @Get('mantenimiento-vehiculos')
  @RequierePermiso('reportes.ver')
  mantenimientoVehiculos(
    @UsuarioActual() usuarioId: string,
    @Query() q: ConsultaReportesDto,
  ) {
    return this.reportes.mantenimientoVehiculos(usuarioId, q);
  }

  @Get('opciones')
  @RequierePermiso('reportes.ver')
  opciones(
    @UsuarioActual() usuarioId: string,
    @Query() q: OpcionesReportesDto,
  ) {
    return this.reportes.opciones(usuarioId, q);
  }
}
