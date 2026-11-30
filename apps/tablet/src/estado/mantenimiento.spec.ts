import {
  MAX_COMENTARIO,
  pastillaComentario,
  puedeGrabarComentario,
  validarComentario,
} from './mantenimiento';

describe('Mantenimiento Vehiculos: captura', () => {
  it('vacio o solo espacios no es valido y no regaña', () => {
    expect(validarComentario('')).toEqual({ ok: false, motivo: null });
    expect(validarComentario('   ')).toEqual({ ok: false, motivo: null });
  });

  it('recorta y acepta hasta 300', () => {
    expect(MAX_COMENTARIO).toBe(300);
    expect(validarComentario('  balatas ')).toEqual({ ok: true, comentario: 'balatas' });
    expect(validarComentario('x'.repeat(300)).ok).toBe(true);
  });

  it('301 dice el tope', () => {
    expect(validarComentario('x'.repeat(301))).toEqual({ ok: false, motivo: 'Máximo 300 caracteres.' });
  });

  it('Grabar solo con comentario valido, jornada y sin otro guardado en curso', () => {
    expect(puedeGrabarComentario({ valido: true, hayJornada: true, guardando: false })).toBe(true);
    expect(puedeGrabarComentario({ valido: false, hayJornada: true, guardando: false })).toBe(false);
    expect(puedeGrabarComentario({ valido: true, hayJornada: false, guardando: false })).toBe(false);
    expect(puedeGrabarComentario({ valido: true, hayJornada: true, guardando: true })).toBe(false);
  });

  it('pastilla de subida; ninguna para lo bajado del servidor', () => {
    expect(pastillaComentario({ syncEstado: 'pendiente', syncError: null })).toEqual({
      texto: 'por subir',
      estado: 'pendiente',
      detalle: null,
    });
    expect(pastillaComentario({ syncEstado: 'enviando', syncError: null })?.texto).toBe('por subir');
    expect(pastillaComentario({ syncEstado: 'sincronizado', syncError: null })).toMatchObject({
      texto: 'subido',
      estado: 'listo',
    });
    expect(pastillaComentario({ syncEstado: 'error', syncError: 'vehiculo-inexistente' })).toMatchObject({
      texto: 'rechazado',
      estado: 'error',
    });
    expect(pastillaComentario({ syncEstado: null, syncError: null })).toBeNull();
  });
});
