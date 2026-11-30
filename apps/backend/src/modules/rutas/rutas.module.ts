import { Module } from '@nestjs/common';
import { CortesVendedorRepository } from './cortes-vendedor.repository';
import { CortesVendedorService } from './cortes-vendedor.service';
import { MantenimientosVehiculoRepository } from './mantenimientos-vehiculo.repository';
import { MantenimientosVehiculoService } from './mantenimientos-vehiculo.service';
import { JornadasRepository } from './jornadas.repository';
import { JornadasService } from './jornadas.service';
import { MotivosVisitaController } from './motivos-visita.controller';
import { MotivosVisitaRepository } from './motivos-visita.repository';
import { MotivosVisitaService } from './motivos-visita.service';
import { NotasNoCobradasRepository } from './notas-no-cobradas.repository';
import { NotasNoCobradasService } from './notas-no-cobradas.service';
import { NotasAsignadasController } from './notas-asignadas.controller';
import { NotasAsignadasRepository } from './notas-asignadas.repository';
import { NotasAsignadasService } from './notas-asignadas.service';
import { NotasRutaRepository } from './notas-ruta.repository';
import {
  KilometrajeOficinaController,
  MantenimientoVehiculoController,
} from './procesos-vehiculos.controller';
import { ProcesosVehiculosRepository } from './procesos-vehiculos.repository';
import { ProcesosVehiculosService } from './procesos-vehiculos.service';
import { RutasDiariasController } from './rutas-diarias.controller';
import { RutasDiariasRepository } from './rutas-diarias.repository';
import { RutasDiariasService } from './rutas-diarias.service';
import { RELOJ_RUTAS } from './reloj';
import { RutasSemanalesController } from './rutas-semanales.controller';
import { RutasSemanalesRepository } from './rutas-semanales.repository';
import { RutasSemanalesService } from './rutas-semanales.service';
import { VehiculosController } from './vehiculos.controller';
import { VehiculosRepository } from './vehiculos.repository';
import { VehiculosService } from './vehiculos.service';
import { VisitasRepository } from './visitas.repository';
import { VisitasService } from './visitas.service';

// Vehiculos vive aqui y no en un `modules/vehiculos/` nuevo: el CLAUDE.md fija
// que los modulos usan los slugs del vault, y `Vehículo.md` declara
// `modulo: rutas` (D1).
//
// T-38: exporta `JornadasService` para que sincronizacion/ proyecte la jornada
// que sube la tablet (ADR-0009); la dependencia va de sincronizacion hacia
// aqui, nunca al reves. T-37 hace lo mismo con `RutasDiariasService` y el
// `ruta-alta`.
//
// T-39: el catalogo de motivos de visita vive aqui porque la visita es de Rutas (ADR-0009).
// `NotasNoCobradasService` se exporta para que sincronizacion/ proyecte el "no cobre".
// T-39: `VisitasService` se exporta para que sincronizacion/ proyecte la visita.
// Rediseño pieza 6: `CortesVendedorService`, para que proyecte el corte del vendedor.
// Operacion -> Procesos -> Kilometraje y Mantenimiento de Vehiculos (pieza 2, PR B).
@Module({
  controllers: [
    VehiculosController,
    RutasDiariasController,
    RutasSemanalesController,
    NotasAsignadasController,
    MotivosVisitaController,
    KilometrajeOficinaController,
    MantenimientoVehiculoController,
  ],
  providers: [
    VehiculosService,
    VehiculosRepository,
    JornadasService,
    JornadasRepository,
    RutasDiariasService,
    RutasDiariasRepository,
    RutasSemanalesService,
    RutasSemanalesRepository,
    NotasRutaRepository,
    NotasAsignadasService,
    NotasAsignadasRepository,
    // "Hoy" de Tijuana sale de este reloj; las pruebas lo fijan.
    { provide: RELOJ_RUTAS, useValue: () => new Date() },
    MotivosVisitaService,
    MotivosVisitaRepository,
    VisitasService,
    VisitasRepository,
    NotasNoCobradasService,
    NotasNoCobradasRepository,
    CortesVendedorService,
    CortesVendedorRepository,
    ProcesosVehiculosService,
    ProcesosVehiculosRepository,
    MantenimientosVehiculoService,
    MantenimientosVehiculoRepository,
  ],
  // Operacion -> Procesos: `NotasRutaRepository` es la unica regla de "nota con
  // saldo"; el resumen del cliente (`inventario/`) la reutiliza.
  exports: [
    NotasRutaRepository,
    JornadasService,
    RutasDiariasService,
    VisitasService,
    NotasNoCobradasService,
    CortesVendedorService,
    MantenimientosVehiculoService,
  ],
})
export class RutasModule {}
