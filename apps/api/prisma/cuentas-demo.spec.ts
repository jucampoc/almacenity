import { CUENTAS_DEMO, exigirEntornoDeDesarrollo, leerContrasenasDemo } from './cuentas-demo';

const LOCAL = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://usuario:clave@localhost:5432/almacenity',
};

function contrasenas(): Record<string, string> {
  return Object.fromEntries(
    CUENTAS_DEMO.map(function ({ variable }, indice) {
      return [variable, `clave-ficticia-${indice}`];
    }),
  );
}

describe('cuentas de la semilla de demostración', function () {
  it('usan correos únicos bajo .test y una variable de contraseña propia', function () {
    const correos = CUENTAS_DEMO.map(function ({ correo }) {
      return correo;
    });
    expect(new Set(correos).size).toBe(CUENTAS_DEMO.length);
    for (const correo of correos) {
      expect(correo).toMatch(/^[a-z]+@demo\.almacenity\.test$/);
    }
    expect(Object.keys(contrasenas())).toHaveLength(CUENTAS_DEMO.length);
  });

  it('en desarrollo y con todo local devuelve la conexión de migraciones si existe', function () {
    const migraciones = 'postgresql://otro:clave@127.0.0.1:5432/almacenity';
    expect(exigirEntornoDeDesarrollo(LOCAL)).toBe(LOCAL.DATABASE_URL);
    expect(
      exigirEntornoDeDesarrollo({
        ...LOCAL,
        DATABASE_URL_MIGRACIONES: migraciones,
        CENTRAL_ORIGEN: 'http://app.localhost:5173',
        PLATAFORMA_ORIGEN: 'http://admin.localhost:5173',
        DOMINIO_PUBLICO: 'localhost',
      }),
    ).toBe(migraciones);
  });

  it.each([
    ['sin NODE_ENV', { NODE_ENV: undefined }],
    ['en producción', { NODE_ENV: 'production' }],
    ['en pruebas', { NODE_ENV: 'test' }],
    ['sin base', { DATABASE_URL: undefined }],
    ['con una base remota', { DATABASE_URL: 'postgresql://u:clave@db.ejemplo.com/almacenity' }],
    ['con un servidor en la consulta', { DATABASE_URL: `${LOCAL.DATABASE_URL}?host=10.0.0.1` }],
    ['con la base e2e', { DATABASE_URL: 'postgresql://u:clave@localhost/almacenity_e2e' }],
    ['con migraciones remotas', { DATABASE_URL_MIGRACIONES: 'postgresql://u:clave@10.0.0.1/a' }],
    ['con un origen central público', { CENTRAL_ORIGEN: 'https://app.almacenity.com' }],
    ['con una plataforma pública', { PLATAFORMA_ORIGEN: 'https://admin.almacenity.com' }],
    ['con un dominio público', { DOMINIO_PUBLICO: 'almacenity.com' }],
  ])('%s se niega sin mostrar la conexión', function (_caso, cambios) {
    let mensaje = '';
    try {
      exigirEntornoDeDesarrollo({ ...LOCAL, ...cambios });
    } catch (error) {
      mensaje = (error as Error).message;
    }
    expect(mensaje).not.toBe('');
    expect(mensaje).not.toContain('clave@');
  });

  it('exige una contraseña válida y distinta por cuenta, sin mostrarlas', function () {
    const entorno = contrasenas();
    const [primera, segunda] = CUENTAS_DEMO;
    expect(leerContrasenasDemo(entorno).size).toBe(CUENTAS_DEMO.length);
    expect(function () {
      leerContrasenasDemo({ ...entorno, [primera.variable]: '' });
    }).toThrow(`Faltan en apps/api/.env: ${primera.variable} (`);
    for (const contrasena of ['corta', 'x'.repeat(73)]) {
      expect(function () {
        leerContrasenasDemo({ ...entorno, [primera.variable]: contrasena });
      }).toThrow(`${primera.variable} debe tener entre 8 y 72 caracteres.`);
    }
    expect(function () {
      leerContrasenasDemo({ ...entorno, [segunda.variable]: entorno[primera.variable] });
    }).toThrow(`${segunda.variable} repite la contraseña de ${primera.variable}`);
  });
});
