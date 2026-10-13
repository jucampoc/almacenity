import { ConfigService } from '@nestjs/config';
import { ConfiguracionService, normalizarWhatsapp } from './configuracion.service';

describe('normalizarWhatsapp', function () {
  it.each([
    ['+573132788496', '573132788496'],
    ['+57 313 278 8496', '573132788496'],
    ['(57) 313-278-8496', '573132788496'],
    ['3132788496', '3132788496'],
    ['123456789012345', '123456789012345'],
  ])('%s queda como %s', function (entrada: string, esperado: string) {
    expect(normalizarWhatsapp(entrada)).toBe(esperado);
  });

  it.each([undefined, '', '   ', '313278849', '1234567890123456', 'sin número'])(
    '%p no es un número válido',
    function (entrada: string | undefined) {
      expect(normalizarWhatsapp(entrada)).toBeNull();
    },
  );
});

describe('ConfiguracionService', function () {
  it('devuelve el número de la bodega normalizado', function () {
    const servicio = new ConfiguracionService(
      new ConfigService({ WHATSAPP_BODEGA: '+57 313 278 8496' }),
    );

    expect(servicio.obtenerPublica()).toEqual({ whatsappBodega: '573132788496' });
  });

  it('devuelve null si la variable está vacía', function () {
    expect(
      new ConfiguracionService(new ConfigService({ WHATSAPP_BODEGA: '' })).obtenerPublica(),
    ).toEqual({ whatsappBodega: null });
  });
});
