import { depsDePrueba, MOMENTO, snapshotDePrueba } from '@/datos/pruebas-apoyo';
import { crearRepositorioCatalogos } from '@/datos/repositorios/catalogos';
import { crearRepositorioJornadas } from '@/datos/repositorios/jornadas';
import { crearRepositorioMantenimientos } from '@/datos/repositorios/mantenimientos';

import { fuenteMantenimientos } from './fuente-mantenimientos';

function montar() {
  const deps = depsDePrueba();
  const catalogos = crearRepositorioCatalogos(deps);
  catalogos.guardarSnapshot(snapshotDePrueba());
  crearRepositorioJornadas(deps).abrir({ vendedorId: 'ven-1', vehiculoId: 'veh-1', kmInicial: 10 });
  const mantenimientos = crearRepositorioMantenimientos(deps, { catalogos });
  return { mantenimientos, fuente: fuenteMantenimientos(mantenimientos) };
}

describe('fuente de mantenimientos', () => {
  it('sin comentarios no hay nada que subir', () => {
    const { fuente } = montar();
    expect(fuente.tipo).toBe('mantenimiento-vehiculo');
    expect(fuente.pendientes()).toEqual([]);
  });

  it('arma el sobre exacto: clave = id, dia y hora de la captura, sin cliente ni folio', () => {
    const { mantenimientos, fuente } = montar();
    const c = mantenimientos.registrar({ vendedorId: 'ven-1', comentario: ' balatas ' });
    expect(fuente.pendientes()).toEqual([
      {
        clave: c.id,
        tipo: 'mantenimiento-vehiculo',
        fecha_operacion: '2026-08-07',
        ocurrido_en: MOMENTO,
        datos: { vehiculo_id: 'veh-1', comentario: 'balatas' },
      },
    ]);
  });

  it('marca sincronizada y error por clave', () => {
    const { mantenimientos, fuente } = montar();
    const a = mantenimientos.registrar({ vendedorId: 'ven-1', comentario: 'a' });
    const b = mantenimientos.registrar({ vendedorId: 'ven-1', comentario: 'b' });
    fuente.marcarSincronizada(a.id);
    fuente.marcarError(b.id, 'vehiculo-inexistente');
    expect(fuente.pendientes().map((o) => o.clave)).toEqual([b.id]);
  });
});
