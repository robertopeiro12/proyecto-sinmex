import { depsDePrueba, snapshotDePrueba } from '../pruebas-apoyo';
import { crearRepositorioCatalogos } from './catalogos';
import { crearRepositorioJornadas } from './jornadas';
import {
  crearRepositorioMantenimientos,
  ErrorMantenimiento,
} from './mantenimientos';
import type { MantenimientoVehiculoPull } from '@/sincronizacion/contrato';

function montar() {
  const deps = depsDePrueba();
  const catalogos = crearRepositorioCatalogos(deps);
  catalogos.guardarSnapshot(snapshotDePrueba());
  return {
    deps,
    catalogos,
    jornadas: crearRepositorioJornadas(deps),
    mantenimientos: crearRepositorioMantenimientos(deps, { catalogos }),
  };
}

const bajado = (n: number, extra: Partial<MantenimientoVehiculoPull> = {}): MantenimientoVehiculoPull => ({
  id: `srv-${n}`,
  vehiculo_id: 'veh-1',
  fecha: `2026-07-${String(n).padStart(2, '0')}`,
  comentario: `servidor ${n}`,
  autor: 'Berta Ruiz',
  registrado_en: `2026-07-${String(n).padStart(2, '0')}T18:00:00.000Z`,
  ...extra,
});

describe('repositorio de mantenimientos', () => {
  it('sin jornada de hoy no graba', () => {
    const { mantenimientos } = montar();
    expect(() => mantenimientos.registrar({ vendedorId: 'ven-1', comentario: 'balatas' })).toThrow(
      ErrorMantenimiento,
    );
  });

  it('graba recortado, con el vehiculo de la jornada, pendiente de subir', () => {
    const { mantenimientos, jornadas, deps } = montar();
    jornadas.abrir({ vendedorId: 'ven-1', vehiculoId: 'veh-1', kmInicial: 10 });
    const c = mantenimientos.registrar({ vendedorId: 'ven-1', comentario: '  balatas  ' });
    expect(c).toMatchObject({
      vehiculoId: 'veh-1',
      comentario: 'balatas',
      fecha: deps.reloj.hoy(),
      autor: 'Abraham Perez',
      syncEstado: 'pendiente',
    });
    expect(mantenimientos.pendientesDeSincronizar()).toHaveLength(1);
  });

  it('con el dia cerrado si graba', () => {
    const { mantenimientos, jornadas } = montar();
    const j = jornadas.abrir({ vendedorId: 'ven-1', vehiculoId: 'veh-1', kmInicial: 10 });
    jornadas.cerrar(j.id, 20);
    expect(mantenimientos.registrar({ vendedorId: 'ven-1', comentario: 'ruido' }).comentario).toBe('ruido');
  });

  it.each([['   '], ['x'.repeat(501)]])('rechaza un comentario invalido', (texto) => {
    const { mantenimientos, jornadas } = montar();
    jornadas.abrir({ vendedorId: 'ven-1', vehiculoId: 'veh-1', kmInicial: 10 });
    expect(() => mantenimientos.registrar({ vendedorId: 'ven-1', comentario: texto })).toThrow(
      ErrorMantenimiento,
    );
  });

  it('recientes junta bajados y propios, los 10 mas nuevos y sin otro vehiculo', () => {
    const { mantenimientos, jornadas, deps } = montar();
    jornadas.abrir({ vendedorId: 'ven-1', vehiculoId: 'veh-1', kmInicial: 10 });
    mantenimientos.aplicarBajados([
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => bajado(n)),
      bajado(9, { vehiculo_id: 'veh-2', id: 'otro' }),
    ]);
    for (const t of ['a', 'b', 'c', 'd']) mantenimientos.registrar({ vendedorId: 'ven-1', comentario: t });
    const r = mantenimientos.recientesDeVehiculo('veh-1');
    expect(r).toHaveLength(10);
    // Los propios son de hoy (MOMENTO), mas nuevos que los del servidor.
    expect(r.slice(0, 4).map((c) => c.syncEstado)).toEqual(['pendiente', 'pendiente', 'pendiente', 'pendiente']);
    expect(r.slice(4).map((c) => c.id)).toEqual(['srv-8', 'srv-7', 'srv-6', 'srv-5', 'srv-4', 'srv-3']);
    expect(r[4]).toMatchObject({ autor: 'Berta Ruiz', syncEstado: null });
    expect(r.some((c) => c.id === 'otro')).toBe(false);
  });

  it('un propio que ya subio y tambien vino bajado sale una vez', () => {
    const { mantenimientos, jornadas } = montar();
    jornadas.abrir({ vendedorId: 'ven-1', vehiculoId: 'veh-1', kmInicial: 10 });
    const c = mantenimientos.registrar({ vendedorId: 'ven-1', comentario: 'balatas' });
    mantenimientos.marcarSincronizada(c.id);
    mantenimientos.aplicarBajados([bajado(1, { id: c.id, comentario: 'balatas', autor: 'Abraham Perez' })]);
    expect(mantenimientos.recientesDeVehiculo('veh-1').filter((x) => x.id === c.id)).toHaveLength(1);
  });

  it('aplicarBajados reemplaza la copia y cuenta 0 si no cambio nada', () => {
    const { mantenimientos } = montar();
    expect(mantenimientos.aplicarBajados([bajado(1), bajado(2)])).toBe(2);
    expect(mantenimientos.aplicarBajados([bajado(1), bajado(2)])).toBe(0);
    expect(mantenimientos.aplicarBajados([bajado(2)])).toBe(1);
    expect(mantenimientos.recientesDeVehiculo('veh-1').map((c) => c.id)).toEqual(['srv-2']);
  });
});
