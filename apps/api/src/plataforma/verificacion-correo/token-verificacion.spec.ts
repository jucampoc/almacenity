import crypto from 'node:crypto';
import {
  calcularHashToken,
  esFormatoDeHash,
  esFormatoDeToken,
  generarTokenVerificacion,
  hashesCoinciden,
  LONGITUD_TOKEN_VERIFICACION,
} from './token-verificacion';

describe('token de verificación', function () {
  let comparar: jest.SpyInstance;

  beforeEach(function () {
    comparar = jest.spyOn(crypto, 'timingSafeEqual');
  });

  afterEach(function () {
    comparar.mockRestore();
  });

  it('genera tokens base64url de 32 bytes que no se repiten', function () {
    const tokens = Array.from({ length: 1000 }, function () {
      return generarTokenVerificacion();
    });

    expect(new Set(tokens).size).toBe(tokens.length);
    for (const token of tokens) {
      expect(token).toHaveLength(LONGITUD_TOKEN_VERIFICACION);
      expect(esFormatoDeToken(token)).toBe(true);
      expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    }
  });

  it('el hash es SHA-256 en hexadecimal en minúsculas, como exige la tabla', function () {
    expect(calcularHashToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    const token = generarTokenVerificacion();
    const hash = calcularHashToken(token);

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(esFormatoDeHash(hash)).toBe(true);
    expect(calcularHashToken(token)).toBe(hash);
    expect(hash).not.toContain(token);
    expect(calcularHashToken(generarTokenVerificacion())).not.toBe(hash);
  });

  it('reconoce el formato del token', function () {
    expect(esFormatoDeToken('a'.repeat(43))).toBe(true);
    expect(esFormatoDeToken('a'.repeat(42))).toBe(false);
    expect(esFormatoDeToken('a'.repeat(44))).toBe(false);
    expect(esFormatoDeToken(`${'a'.repeat(42)}=`)).toBe(false);
    expect(esFormatoDeToken(`${'a'.repeat(42)}+`)).toBe(false);
  });

  it('compara hashes con timingSafeEqual sobre los 32 bytes', function () {
    const hash = calcularHashToken(generarTokenVerificacion());
    const otro = calcularHashToken(generarTokenVerificacion());

    expect(hashesCoinciden(hash, hash)).toBe(true);
    expect(hashesCoinciden(hash, otro)).toBe(false);
    expect(comparar).toHaveBeenCalledTimes(2);
    for (const [primero, segundo] of comparar.mock.calls as [Buffer, Buffer][]) {
      expect(primero).toHaveLength(32);
      expect(segundo).toHaveLength(32);
    }
  });

  it.each([
    ['más corto', 'a'.repeat(63)],
    ['más largo', 'a'.repeat(65)],
    ['vacío', ''],
    ['en mayúsculas', 'A'.repeat(64)],
    ['con caracteres no hexadecimales', 'g'.repeat(64)],
  ])('rechaza un hash %s sin llegar a comparar', function (_caso, recibido) {
    const hash = 'a'.repeat(64);

    expect(hashesCoinciden(hash, recibido)).toBe(false);
    expect(hashesCoinciden(recibido, hash)).toBe(false);
    expect(comparar).not.toHaveBeenCalled();
  });
});
