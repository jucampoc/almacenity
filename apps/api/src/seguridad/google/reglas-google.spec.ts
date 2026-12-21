import {
  cookieDeIntento,
  generarSecretosIntento,
  generarSecretosRegistroGoogle,
  hashDeEstado,
  leerCredencialesGoogle,
  leerNavegador,
  nonceDe,
  referenciaDeIntento,
  verificadorPkceDe,
} from './reglas-google';

const ORIGEN = 'https://app.almacenity.com';
const VALIDAS = {
  clienteId: '123-abc.apps.googleusercontent.com',
  secreto: 'secreto-ficticio',
  retorno: `${ORIGEN}/api/seguridad/google/retorno`,
};

describe('reglas de Google', function () {
  it('acepta solo la configuración completa y con el retorno exacto del origen central', function () {
    expect(leerCredencialesGoogle(VALIDAS, ORIGEN)).toEqual(VALIDAS);
    expect(leerCredencialesGoogle(VALIDAS, null)).toBeNull();
    for (const cambio of [
      { clienteId: '' },
      { clienteId: 'otro-formato' },
      { secreto: ' ' },
      { secreto: 'con espacio' },
      { retorno: undefined },
      { retorno: `${VALIDAS.retorno}/` },
      { retorno: 'https://otro.com/api/seguridad/google/retorno' },
      { retorno: 'http://app.almacenity.com/api/seguridad/google/retorno' },
    ]) {
      expect(leerCredencialesGoogle({ ...VALIDAS, ...cambio }, ORIGEN)).toBeNull();
    }
  });

  it('deriva nonce y PKCE del secreto del navegador, distintos entre sí y por intento', function () {
    const uno = generarSecretosIntento(4);
    const otro = generarSecretosIntento(4);
    expect(nonceDe(uno.navegador)).toBe(nonceDe(uno.navegador));
    const valores = [uno, otro].flatMap(function ({ estado, navegador }) {
      return [estado, navegador, nonceDe(navegador), verificadorPkceDe(navegador)];
    });
    expect(new Set(valores).size).toBe(8);
    expect(verificadorPkceDe(uno.navegador)).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('lee la empresa del navegador y rechaza estados y cookies con otro formato', function () {
    const { estado, navegador } = generarSecretosIntento(4);
    expect(leerNavegador(navegador)).toMatchObject({ empresaId: 4, secreto: navegador });
    expect(leerNavegador(null)).toBeNull();
    expect(leerNavegador('4.corto')).toBeNull();
    expect(hashDeEstado(estado)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashDeEstado('otro')).toBeNull();
    expect(hashDeEstado([estado])).toBeNull();
  });

  it('genera un navegador de registro Google sin empresa y lo distingue de un intento de cuenta', function () {
    const secretos = generarSecretosRegistroGoogle();
    expect(leerNavegador(secretos.navegador)).toMatchObject({
      empresaId: null,
      secreto: secretos.navegador,
      registro: true,
    });
  });

  it('la cookie es __Host-, HttpOnly, Secure y Lax, y se puede cerrar', function () {
    const referencia = referenciaDeIntento('a'.repeat(64));
    expect(cookieDeIntento(referencia, true, 'valor')).toBe(
      `__Host-almacenity_google_${referencia}=valor; Path=/; HttpOnly; SameSite=Lax; Max-Age=600; Secure`,
    );
    expect(cookieDeIntento(referencia, true, '')).toContain(
      '=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
    );
    expect(cookieDeIntento(referencia, false, 'valor')).not.toMatch(/Secure|__Host-/);
  });
});
