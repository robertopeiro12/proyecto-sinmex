import { Controller, Get, Query } from '@nestjs/common';
import { RequierePermiso } from '../auth/requiere-permiso.decorator';
import { UsuarioActual } from '../auth/usuario-actual.decorator';
import { AnalisisClienteService } from './analisis-cliente.service';
import { ConsultaAnalisisClienteDto } from './dto/analisis-cliente.dto';
import type { AnalisisCliente } from './reglas-analisis-cliente';

@Controller('analisis-cliente')
export class AnalisisClienteController {
  constructor(private readonly servicio: AnalisisClienteService) {}

  @Get()
  @RequierePermiso('analisis_cliente.ver')
  analisis(
    @UsuarioActual() usuarioId: string,
    @Query() q: ConsultaAnalisisClienteDto,
  ): Promise<AnalisisCliente> {
    return this.servicio.analisis(usuarioId, q);
  }
}
