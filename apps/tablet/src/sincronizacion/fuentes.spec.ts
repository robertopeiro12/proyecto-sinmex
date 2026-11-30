import { depsDePrueba, snapshotDePrueba } from '@/datos/pruebas-apoyo';
import { crearRepositorioCatalogos } from '@/datos/repositorios/catalogos';
import { crearRepositorioCobranzas } from '@/datos/repositorios/cobranzas';
import { crearRepositorioCortes } from '@/datos/repositorios/cortes';
import { crearRepositorioVisitas } from '@/datos/repositorios/visitas';
import { crearRepositorioGastos } from '@/datos/repositorios/gastos';
import { crearRepositorioMantenimientos } from '@/datos/repositorios/mantenimientos';
import { crearRepositorioFolios } from '@/datos/repositorios/folios';
import { crearRepositorioJornadas } from '@/datos/repositorios/jornadas';
import { crearRepositorioMovimientos } from '@/datos/repositorios/movimientos';
import { crearRepositorioNotasAsignadas } from '@/datos/repositorios/notas-asignadas';
import { crearRepositorioProspectos } from '@/datos/repositorios/prospectos';
import { crearRepositorioRutas } from '@/datos/repositorios/rutas';
import { crearRepositorioVentas } from '@/datos/repositorios/ventas';

import { fuentesDelPush } from './fuentes';

// Copia tal cual la funcion `montar()` de `./pendientes.spec.ts` (arma los ocho repositorios).
function montar() {
  const deps = depsDePrueba();
  const catalogos = crearRepositorioCatalogos(deps);
  catalogos.guardarSnapshot(snapshotDePrueba());
  const folios = crearRepositorioFolios(deps);
  return {
    jornadas: crearRepositorioJornadas(deps),
    ventas: crearRepositorioVentas(deps, { catalogos, folios }),
    prospectos: crearRepositorioProspectos(deps, { catalogos }),
    cobranzas: crearRepositorioCobranzas(deps, { catalogos }),
    notasAsignadas: crearRepositorioNotasAsignadas(deps),
    visitas: crearRepositorioVisitas(deps, { catalogos }),
    gastos: crearRepositorioGastos(deps, { catalogos }),
    mantenimientos: crearRepositorioMantenimientos(deps, { catalogos }),
    movimientos: crearRepositorioMovimientos(deps, { catalogos }),
    cortes: crearRepositorioCortes(deps),
    rutas: crearRepositorioRutas(deps, { catalogos }),
  };
}

describe('fuentesDelPush (T-75, D3; T-30/T-31, D5; T-27 pieza 2; rediseño pieza 6)', () => {
  it('sube prospectos ANTES que ventas (T-75), notas no cobradas despues de cobranzas, visitas despues de ellas (T-39), gastos despues de visitas (T-30/T-31), mantenimientos despues de gastos, movimientos despues de ellos (T-27) y el corte despues de movimientos (pieza 6)', () => {
    const datos = montar();
    expect(fuentesDelPush(datos).map((f) => f.tipo)).toEqual([
      'jornada',
      'prospecto',
      'venta',
      'cobranza',
      'nota-no-cobrada',
      'visita',
      'gasto',
      'mantenimiento-vehiculo',
      'movimiento',
      'corte',
      'ruta-alta',
    ]);
  });
});
