import {
  esHostDePlataforma,
  leerOrigenPlataforma,
  MENSAJE_ORIGEN_PLATAFORMA_INSEGURO,
  MENSAJE_ORIGEN_PLATAFORMA_INVALIDO,
} from './origen-plataforma';

describe('leerOrigenPlataforma', function () {
  it('sin valor deja la plataforma deshabilitada', function () {
    expect(leerOrigenPlataforma(undefined, false)).toBeNull();
    expect(leerOrigenPlataforma('  ', true)).toBeNull();
  });

  it('acepta un origen https y uno http fuera de producción', function () {
    expect(leerOrigenPlataforma('https://Admin.Almacenity.co/', true)).toEqual({
      origen: 'https://admin.almacenity.co',
      host: 'admin.almacenity.co',
      seguro: true,
    });
    expect(leerOrigenPlataforma('http://admin.localhost:5173', false)).toEqual({
      origen: 'http://admin.localhost:5173',
      host: 'admin.localhost',
      seguro: false,
    });
  });

  it.each([
    'admin.almacenity.co',
    'ftp://admin.almacenity.co',
    'https://usuario:clave@admin.almacenity.co',
    'https://admin.almacenity.co/ruta',
    'https://admin.almacenity.co?a=1',
    'https://admin.almacenity.co#x',
  ])('rechaza "%s" sin repetir el valor', function (valor) {
    expect(function () {
      leerOrigenPlataforma(valor, false);
    }).toThrow(MENSAJE_ORIGEN_PLATAFORMA_INVALIDO);
  });

  it('en producción exige https', function () {
    expect(function () {
      leerOrigenPlataforma('http://admin.almacenity.co', true);
    }).toThrow(MENSAJE_ORIGEN_PLATAFORMA_INSEGURO);
  });
});

describe('esHostDePlataforma', function () {
  const origen = leerOrigenPlataforma('https://admin.almacenity.co', true);

  it('solo reconoce el host reservado, sin distinguir mayúsculas ni el punto final', function () {
    expect(esHostDePlataforma(origen, 'ADMIN.almacenity.co.')).toBe(true);
    expect(esHostDePlataforma(origen, 'principal.almacenity.co')).toBe(false);
    expect(esHostDePlataforma(origen, 'almacenity.co')).toBe(false);
    expect(esHostDePlataforma(origen, 'admin.almacenity.co.evil.co')).toBe(false);
    expect(esHostDePlataforma(origen, undefined)).toBe(false);
    expect(esHostDePlataforma(null, 'admin.almacenity.co')).toBe(false);
  });
});
