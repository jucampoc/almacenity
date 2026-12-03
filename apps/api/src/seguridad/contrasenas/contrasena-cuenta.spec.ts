import { hash } from 'bcryptjs';
import {
  esHashBcrypt,
  hashearContrasenaCuenta,
  verificarContrasenaCuenta,
} from './contrasena-cuenta';

describe('contraseñas de cuentas', function () {
  it('genera hashes Argon2id con los parámetros de D76 y sal distinta en cada llamada', async function () {
    const primero = await hashearContrasenaCuenta('clave-segura-1');
    const segundo = await hashearContrasenaCuenta('clave-segura-1');

    expect(primero).toMatch(
      /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/,
    );
    expect(primero).not.toBe(segundo);
    expect(esHashBcrypt(primero)).toBe(false);
  });

  it('verifica un hash Argon2id sin pedir rehash', async function () {
    const guardado = await hashearContrasenaCuenta('clave-segura-1');

    await expect(verificarContrasenaCuenta('clave-segura-1', guardado)).resolves.toEqual({
      valida: true,
      requiereRehash: false,
    });
    await expect(verificarContrasenaCuenta('otra-clave', guardado)).resolves.toEqual({
      valida: false,
      requiereRehash: false,
    });
  });

  it('verifica un hash bcrypt heredado y pide rehash solo si la contraseña es correcta', async function () {
    const heredado = await hash('clave-heredada', 4);

    expect(esHashBcrypt(heredado)).toBe(true);
    await expect(verificarContrasenaCuenta('clave-heredada', heredado)).resolves.toEqual({
      valida: true,
      requiereRehash: true,
    });
    await expect(verificarContrasenaCuenta('equivocada', heredado)).resolves.toEqual({
      valida: false,
      requiereRehash: false,
    });
  });

  it('rechaza sin hash o con un formato desconocido', async function () {
    await expect(verificarContrasenaCuenta('cualquiera', null)).resolves.toEqual({
      valida: false,
      requiereRehash: false,
    });
    await expect(verificarContrasenaCuenta('cualquiera', 'texto-plano')).resolves.toEqual({
      valida: false,
      requiereRehash: false,
    });
  });

  it('normaliza la contraseña con NFKC antes de derivar', async function () {
    const guardado = await hashearContrasenaCuenta('Café-1');

    await expect(verificarContrasenaCuenta('Café-1', guardado)).resolves.toEqual({
      valida: true,
      requiereRehash: false,
    });
  });
});
