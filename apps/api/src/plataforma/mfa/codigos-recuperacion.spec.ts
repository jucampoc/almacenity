import { createHash } from 'node:crypto';
import {
  CANTIDAD_CODIGOS_RECUPERACION,
  generarCodigosRecuperacion,
  hashDeCodigoRecuperacion,
  normalizarCodigoRecuperacion,
} from './codigos-recuperacion';

describe('códigos de recuperación', function () {
  it('genera diez códigos distintos de 80 bits en grupos de cuatro', function () {
    const codigos = generarCodigosRecuperacion();

    expect(codigos).toHaveLength(CANTIDAD_CODIGOS_RECUPERACION);
    expect(new Set(codigos).size).toBe(CANTIDAD_CODIGOS_RECUPERACION);
    for (const codigo of codigos) {
      expect(codigo).toMatch(/^[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}$/);
    }
  });

  it('normaliza mayúsculas, espacios y guiones antes de calcular el hash', function () {
    const esperado = createHash('sha256').update('ABCDEFGHIJKLMNOP').digest('hex');

    expect(normalizarCodigoRecuperacion(' abcd-efgh ijkl-mnop ')).toBe('ABCDEFGHIJKLMNOP');
    expect(hashDeCodigoRecuperacion('abcd-efgh-ijkl-mnop')).toBe(esperado);
    expect(hashDeCodigoRecuperacion('ABCDEFGHIJKLMNO1')).toBeNull();
    expect(hashDeCodigoRecuperacion('corto')).toBeNull();
  });
});
