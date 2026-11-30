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
  const servicio = new ConfiguracionService(
    new ConfigService({ WHATSAPP_BODEGA: '+57 313 278 8496' }),
  );

  it('usa el número guardado en la empresa, normalizado', function () {
    expect(servicio.obtenerPublica({ id: 2, whatsapp: '+57 300 111 2233' })).toEqual({
      whatsappBodega: '573001112233',
    });
    expect(servicio.obtenerPublica({ id: 1, whatsapp: '+57 300 111 2233' })).toEqual({
      whatsappBodega: '573001112233',
    });
  });

  it('sin número propio, la empresa inicial usa WHATSAPP_BODEGA y las demás no tienen número', function () {
    expect(servicio.obtenerPublica({ id: 1, whatsapp: null })).toEqual({
      whatsappBodega: '573132788496',
    });
    expect(servicio.obtenerPublica({ id: 2, whatsapp: null })).toEqual({ whatsappBodega: null });
  });

  it('devuelve null si la empresa inicial no tiene número y la variable está vacía', function () {
    expect(
      new ConfiguracionService(new ConfigService({ WHATSAPP_BODEGA: '' })).obtenerPublica({
        id: 1,
        whatsapp: null,
      }),
    ).toEqual({ whatsappBodega: null });
  });
});
