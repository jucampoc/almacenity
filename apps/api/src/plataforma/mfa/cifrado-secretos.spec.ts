import { randomBytes } from 'node:crypto';
import {
  cifrarSecreto,
  descifrarSecreto,
  leerClaveMfa,
  MENSAJE_CLAVE_MFA_INVALIDA,
} from './cifrado-secretos';

const FORMATO = /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{16,200}$/;

describe('cifrado de secretos TOTP', function () {
  const clave = randomBytes(32);
  const secreto = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

  it('cifra con un IV distinto cada vez, en el formato que exige la base, y descifra', function () {
    const primero = cifrarSecreto(clave, secreto, 7);
    const segundo = cifrarSecreto(clave, secreto, 7);

    expect(primero).toMatch(FORMATO);
    expect(primero).not.toBe(segundo);
    expect(primero).not.toContain(secreto);
    expect(descifrarSecreto(clave, primero, 7)).toBe(secreto);
  });

  it('no descifra con otro operador, otra clave o un texto alterado', function () {
    const cifrado = cifrarSecreto(clave, secreto, 7);
    const partes = cifrado.split('.');
    const alterado = [
      ...partes.slice(0, 3),
      `${partes[3].slice(0, -1)}${partes[3].endsWith('A') ? 'B' : 'A'}`,
    ].join('.');

    expect(function () {
      descifrarSecreto(clave, cifrado, 8);
    }).toThrow();
    expect(function () {
      descifrarSecreto(randomBytes(32), cifrado, 7);
    }).toThrow();
    expect(function () {
      descifrarSecreto(clave, alterado, 7);
    }).toThrow();
    expect(function () {
      descifrarSecreto(clave, 'v2.a.b.c', 7);
    }).toThrow();
  });

  it('lee una clave de 32 bytes en base64 y rechaza cualquier otra sin repetirla', function () {
    const texto = clave.toString('base64');
    expect(leerClaveMfa(texto)).toEqual(clave);
    expect(leerClaveMfa(undefined)).toBeNull();
    expect(leerClaveMfa('  ')).toBeNull();
    for (const invalida of [randomBytes(16).toString('base64'), 'no es base64 ###']) {
      expect(function () {
        leerClaveMfa(invalida);
      }).toThrow(MENSAJE_CLAVE_MFA_INVALIDA);
    }
  });
});
