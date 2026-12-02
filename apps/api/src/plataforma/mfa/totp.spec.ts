import {
  codificarBase32,
  codigoTotp,
  decodificarBase32,
  generarSecretoTotp,
  pasoDelCodigo,
  pasoDeTiempo,
  uriOtpauth,
} from './totp';

const SECRETO_RFC = codificarBase32(Buffer.from('12345678901234567890', 'ascii'));

describe('TOTP (RFC 6238, SHA-1, 6 dígitos, 30 s)', function () {
  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1111111111, '050471'],
    [1234567890, '005924'],
    [2000000000, '279037'],
  ])('en el segundo %p el código es %s', function (segundos, esperado) {
    expect(codigoTotp(SECRETO_RFC, pasoDeTiempo(segundos * 1000))).toBe(esperado);
  });

  it('base32 ida y vuelta, y un secreto de 160 bits', function () {
    const datos = Buffer.from('almacenity-plataforma');
    expect(decodificarBase32(codificarBase32(datos))).toEqual(datos);
    expect(generarSecretoTotp()).toMatch(/^[A-Z2-7]{32}$/);
    expect(function () {
      decodificarBase32('0189');
    }).toThrow();
  });

  it('acepta el paso anterior, el actual y el siguiente, y devuelve el paso exacto', function () {
    const ahora = 1111111111 * 1000;
    const actual = pasoDeTiempo(ahora);
    for (const diferencia of [-1, 0, 1]) {
      expect(pasoDelCodigo(SECRETO_RFC, codigoTotp(SECRETO_RFC, actual + diferencia), ahora)).toBe(
        actual + diferencia,
      );
    }
    expect(pasoDelCodigo(SECRETO_RFC, codigoTotp(SECRETO_RFC, actual + 2), ahora)).toBeNull();
    expect(pasoDelCodigo(SECRETO_RFC, codigoTotp(SECRETO_RFC, actual - 2), ahora)).toBeNull();
  });

  it.each(['', '12345', '1234567', 'abcdef', '12 34 5x'])(
    'rechaza el código mal formado %p',
    function (codigo) {
      expect(pasoDelCodigo(SECRETO_RFC, codigo, Date.now())).toBeNull();
    },
  );

  it('acepta espacios dentro del código', function () {
    const ahora = Date.now();
    const codigo = codigoTotp(SECRETO_RFC, pasoDeTiempo(ahora));
    expect(pasoDelCodigo(SECRETO_RFC, `${codigo.slice(0, 3)} ${codigo.slice(3)}`, ahora)).toBe(
      pasoDeTiempo(ahora),
    );
  });

  it('arma el URI otpauth con emisor, algoritmo, dígitos y periodo', function () {
    expect(uriOtpauth('user@example.invalid', 'TESTSECRET')).toBe(
      'otpauth://totp/Almacenity%20Plataforma%3Auser%40example.invalid?secret=TESTSECRET&issuer=Almacenity+Plataforma&algorithm=SHA1&digits=6&period=30',
    );
  });
});
