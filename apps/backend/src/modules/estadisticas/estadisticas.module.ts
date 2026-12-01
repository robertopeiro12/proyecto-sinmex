import { Module } from '@nestjs/common';
import { ProduccionModule } from '../produccion/produccion.module';
import { AnalisisClienteController } from './analisis-cliente.controller';
import { AnalisisClienteRepository } from './analisis-cliente.repository';
import { AnalisisClienteService } from './analisis-cliente.service';
import { ReporteClientesNuevosRepository } from './reporte-clientes-nuevos.repository';
import { ReporteClientesNuevosService } from './reporte-clientes-nuevos.service';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { DetalleRepository } from './detalle.repository';
import { FlujoDiarioController } from './flujo-diario.controller';
import { FlujoDiarioRepository } from './flujo-diario.repository';
import { FlujoDiarioService } from './flujo-diario.service';
import { ReportesController } from './reporte-kilometraje.controller';
import { ReporteKilometrajeRepository } from './reporte-kilometraje.repository';
import { ReporteKilometrajeService } from './reporte-kilometraje.service';
import { ReportesInformacionController } from './reportes-informacion.controller';
import { ReportesOperacionRepository } from './reportes-operacion.repository';
import { ReportesRepository } from './reportes.repository';
import { ReportesService } from './reportes.service';
import { ReportesVehiculosRepository } from './reportes-vehiculos.repository';
import { ReporteVentasRepository } from './reporte-ventas.repository';
import { ReporteVentasService } from './reporte-ventas.service';

// "Estadisticas y Reportes" del vault. T-50 trae Kilometraje (lee `jornada`);
// T-49, Ventas (lee `venta_nota`);
// T-51, Clientes nuevos (lee `cliente`). Ninguno escribe nada.
@Module({
  imports: [ProduccionModule],
  controllers: [
    ReportesController,
    ReportesInformacionController,
    FlujoDiarioController,
    DashboardController,
    AnalisisClienteController,
  ],
  providers: [
    ReporteKilometrajeService,
    ReporteKilometrajeRepository,
    ReporteVentasService,
    ReportesService,
    ReportesRepository,
    ReportesOperacionRepository,
    ReportesVehiculosRepository,
    ReporteVentasRepository,
    ReporteClientesNuevosService,
    ReporteClientesNuevosRepository,
    FlujoDiarioService,
    DashboardService,
    FlujoDiarioRepository,
    DetalleRepository,
    AnalisisClienteService,
    AnalisisClienteRepository,
  ],
})
export class EstadisticasModule {}
