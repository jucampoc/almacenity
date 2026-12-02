import { hashearContrasena } from '../../../prisma/aprovisionamiento-operadores';
import { normalizarCorreoOperador, verificarContrasenaOperador } from './contrasena-operador';

const FRASE = 'una frase larga para la plataforma';

describe('verificarContrasenaOperador', function () {
  let hash: string;

  beforeAll(async function () {
    hash = await hashearContrasena(FRASE);
  });

  it('acepta la contraseña correcta del hash del script de aprovisionamiento', async function () {
    expect(await verificarContrasenaOperador(FRASE, hash)).toBe(true);
  });

  it('normaliza con NFKC igual que el aprovisionamiento', async function () {
    const conAncho = await hashearContrasena('ｆｒａｓｅ de prueba suficientemente larga');

    expect(
      await verificarContrasenaOperador('frase de prueba suficientemente larga', conAncho),
    ).toBe(true);
  });

  it('rechaza una contraseña distinta', async function () {
    expect(await verificarContrasenaOperador(`${FRASE}.`, hash)).toBe(false);
  });

  it.each([
    null,
    '',
    '$argon2i$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    '$argon2id$v=19$m=999999999,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    'texto',
  ])('con el hash %p no acepta nada', async function (valor) {
    expect(await verificarContrasenaOperador(FRASE, valor)).toBe(false);
  });
});

describe('normalizarCorreoOperador', function () {
  it('aplica NFC, recorta y pasa a minúsculas como el aprovisionamiento', function () {
    expect(normalizarCorreoOperador('  Ana@Almacenity.CO ')).toBe('ana@almacenity.co');
  });
});
