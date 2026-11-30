import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { RequierePermiso } from '../auth/requiere-permiso.decorator';
import { UsuarioActual } from '../auth/usuario-actual.decorator';
import {
  ConsultaProcesosVehiculoDto,
  ConsultaUltimoKmDto,
  CrearKilometrajeDto,
  CrearMantenimientoDto,
  EditarKilometrajeDto,
  EditarMantenimientoDto,
} from './dto/proceso-vehiculo.dto';
import {
  ProcesosVehiculosService,
  type RegistroKilometraje,
  type RegistroMantenimiento,
  type RegistrosDelDia,
  type RespuestaUltimoKm,
} from './procesos-vehiculos.service';

// Operacion -> Procesos -> Kilometraje (pieza 2, PR B).
@Controller('procesos/kilometraje')
export class KilometrajeOficinaController {
  constructor(private readonly servicio: ProcesosVehiculosService) {}

  @Get()
  @RequierePermiso('proceso.kilometraje')
  listar(
    @UsuarioActual() usuarioId: string,
    @Query() q: ConsultaProcesosVehiculoDto,
  ): Promise<RegistrosDelDia<RegistroKilometraje>> {
    return this.servicio.listarKm(usuarioId, q);
  }

  @Get('ultimo')
  @RequierePermiso('proceso.kilometraje')
  ultimo(
    @UsuarioActual() usuarioId: string,
    @Query() q: ConsultaUltimoKmDto,
  ): Promise<RespuestaUltimoKm> {
    return this.servicio.ultimo(usuarioId, q);
  }

  @Post()
  @RequierePermiso('proceso.kilometraje')
  crear(
    @UsuarioActual() usuarioId: string,
    @Body() dto: CrearKilometrajeDto,
  ): Promise<RegistroKilometraje> {
    return this.servicio.crearKm(usuarioId, dto);
  }

  @Patch(':id')
  @RequierePermiso('proceso.kilometraje')
  editar(
    @UsuarioActual() usuarioId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditarKilometrajeDto,
  ): Promise<RegistroKilometraje> {
    return this.servicio.editarKm(usuarioId, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequierePermiso('proceso.kilometraje')
  async eliminar(
    @UsuarioActual() usuarioId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.servicio.eliminarKm(usuarioId, id);
  }
}

// Operacion -> Procesos -> Mantenimiento de Vehiculos (pieza 2, PR B).
@Controller('procesos/mantenimiento')
export class MantenimientoVehiculoController {
  constructor(private readonly servicio: ProcesosVehiculosService) {}

  @Get()
  @RequierePermiso('proceso.mantenimiento')
  listar(
    @UsuarioActual() usuarioId: string,
    @Query() q: ConsultaProcesosVehiculoDto,
  ): Promise<RegistrosDelDia<RegistroMantenimiento>> {
    return this.servicio.listarMantenimientos(usuarioId, q);
  }

  @Post()
  @RequierePermiso('proceso.mantenimiento')
  crear(
    @UsuarioActual() usuarioId: string,
    @Body() dto: CrearMantenimientoDto,
  ): Promise<RegistroMantenimiento> {
    return this.servicio.crearMantenimiento(usuarioId, dto);
  }

  @Patch(':id')
  @RequierePermiso('proceso.mantenimiento')
  editar(
    @UsuarioActual() usuarioId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditarMantenimientoDto,
  ): Promise<RegistroMantenimiento> {
    return this.servicio.editarMantenimiento(usuarioId, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequierePermiso('proceso.mantenimiento')
  async eliminar(
    @UsuarioActual() usuarioId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.servicio.eliminarMantenimiento(usuarioId, id);
  }
}
