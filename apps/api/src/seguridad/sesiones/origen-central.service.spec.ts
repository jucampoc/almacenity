import { ConfigService } from '@nestjs/config';
import { leerOrigenCentral, valorOrigenCentral } from './origen-central.service';
import {
  MENSAJE_ORIGEN_CENTRAL_INSEGURO,
  MENSAJE_ORIGEN_CENTRAL_INVALIDO,
} from './mensajes-sesiones';

describe('leerOrigenCentral', function () {
  it('fija localhost como origen central en desarrollo aunque CENTRAL_ORIGEN tenga un valor antiguo', function () {
    const configuracion = new ConfigService({
      NODE_ENV: 'development',
      CENTRAL_ORIGEN: 'http://app.localhost:5173',
    });

    expect(valorOrigenCentral(configuracion)).toBe('http://localhost:5173');
  });

  it('sin valor no hay origen central y las rutas de sesiones de cuentas no existen', function () {
    expect(leerOrigenCentral(undefined, true)).toBeNull();
    expect(leerOrigenCentral('', false)).toBeNull();
  });

  it('acepta un origen sin ruta y separa host y seguridad', function () {
    expect(leerOrigenCentral('https://app.almacenity.com', true)).toEqual({
      origen: 'https://app.almacenity.com',
      host: 'app.almacenity.com',
      seguro: true,
    });
  });

  it('rechaza rutas, credenciales y http en producción con mensajes propios', function () {
    expect(function () {
      return leerOrigenCentral('https://app.almacenity.com/panel', false);
    }).toThrow(MENSAJE_ORIGEN_CENTRAL_INVALIDO);
    expect(function () {
      return leerOrigenCentral('http://app.almacenity.com', true);
    }).toThrow(MENSAJE_ORIGEN_CENTRAL_INSEGURO);
  });
});
