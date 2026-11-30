import { depsDePrueba } from '../pruebas-apoyo';
import { migraciones, versionEsquema } from './index';

describe('migracion 025: mantenimiento de vehiculos', () => {
  it('es la migracion 25 y deja la base al dia', () => {
    const deps = depsDePrueba();
    expect(migraciones[24]?.nombre).toBe('mantenimiento-vehiculo');
    expect(migraciones[24]?.version).toBe(25);
    expect(versionEsquema(deps.bd)).toBe(migraciones.length);
  });

  it('crea la tabla propia y la bajada', () => {
    const { bd } = depsDePrueba();
    const tablas = bd
      .getAllSync<{ name: string }>(
        `select name from sqlite_master where type = 'table' and name like 'mantenimiento_vehiculo%' order by name`,
      )
      .map((t) => t.name);
    expect(tablas).toEqual(['mantenimiento_vehiculo', 'mantenimiento_vehiculo_bajado']);
  });

  it('sync_estado solo admite los cuatro estados', () => {
    const { bd } = depsDePrueba();
    expect(() =>
      bd.runSync(
        `insert into mantenimiento_vehiculo (id, vendedor_id, vehiculo_id, fecha, comentario, registrado_en, sync_estado)
         values ('m1', 'ven-1', 'veh-1', '2026-11-30', 'x', '2026-11-30T10:00:00.000Z', 'inventado')`,
      ),
    ).toThrow();
  });
});
