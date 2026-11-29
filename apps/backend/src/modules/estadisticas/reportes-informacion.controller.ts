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

  @Get('opciones')
  @RequierePermiso('reportes.ver')
  opciones(
    @UsuarioActual() usuarioId: string,
    @Query() q: OpcionesReportesDto,
  ) {
    return this.reportes.opciones(usuarioId, q);
  }
}
