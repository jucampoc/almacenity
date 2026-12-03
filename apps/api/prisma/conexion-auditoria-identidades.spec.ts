import {
  destinoDe,
  MENSAJE_SIN_URL,
  MENSAJE_URL_INVALIDA,
  motivoDeRechazo,
  VARIABLE_CONEXION,
  VARIABLES_EXCLUIDAS,
} from './conexion-auditoria-identidades';

const COPIA = 'postgresql://auditor:secreto-copia@127.0.0.1:5433/copia_auditoria';

describe('conexiones de la auditoría de identidades', function () {
  it('sin la variable propia no se conecta, aunque exista DATABASE_URL', function () {
    expect(
      motivoDeRechazo({ DATABASE_URL: 'postgresql://u:c@127.0.0.1:5432/almacenity' }, {}),
    ).toBe(MENSAJE_SIN_URL);
  });

  it('no lee su variable del archivo .env', function () {
    expect(motivoDeRechazo({}, { [VARIABLE_CONEXION]: COPIA })).toBe(MENSAJE_SIN_URL);
  });

  it.each(['no-es-url', 'mysql://u:c@127.0.0.1/base', 'http://127.0.0.1/base'])(
    'rechaza una cadena inválida: %s',
    function (url) {
      expect(motivoDeRechazo({ [VARIABLE_CONEXION]: url }, {})).toBe(MENSAJE_URL_INVALIDA);
    },
  );

  it.each(
    VARIABLES_EXCLUIDAS.map(function (variable) {
      return [variable];
    }),
  )('rechaza la misma base que %s, del entorno o del .env', function (variable) {
    const igual = 'postgresql://otro:otra@localhost/copia_auditoria';
    const enCopia = { [VARIABLE_CONEXION]: 'postgresql://a:b@127.0.0.1:5432/copia_auditoria' };

    for (const [entorno, archivo] of [
      [{ ...enCopia, [variable]: igual }, {}],
      [enCopia, { [variable]: igual }],
    ]) {
      const motivo = motivoDeRechazo(entorno, archivo);
      expect(motivo).toContain(variable);
      expect(motivo).not.toContain('a:b');
    }
  });

  it('acepta una copia distinta de todas las conexiones del proyecto', function () {
    const entorno = {
      [VARIABLE_CONEXION]: COPIA,
      DATABASE_URL: 'postgresql://u:c@127.0.0.1:5432/almacenity',
      DATABASE_URL_E2E: 'postgresql://u:c@127.0.0.1:5432/almacenity_e2e',
    };

    expect(motivoDeRechazo(entorno, {})).toBeNull();
  });

  it('los mensajes de rechazo nunca muestran la conexión ni la clave', function () {
    const entorno = {
      [VARIABLE_CONEXION]: COPIA,
      DATABASE_URL: 'postgresql://x:y@127.0.0.1:5433/copia_auditoria',
    };

    const motivo = motivoDeRechazo(entorno, {}) ?? '';
    expect(motivo).not.toContain('secreto-copia');
    expect(motivo).not.toContain('5433');
    expect(motivo).not.toContain('auditor:');
  });

  it('trata localhost, 127.0.0.1 y ::1 como el mismo servidor', function () {
    expect(destinoDe('postgresql://u@localhost/base')).toBe(
      destinoDe('postgres://v@127.0.0.1:5432/base'),
    );
    expect(destinoDe('postgresql://u@[::1]:5432/base')).toBe('local:5432/base');
  });
});
