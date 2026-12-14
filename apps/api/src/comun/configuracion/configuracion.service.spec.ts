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
    expect(
      servicio.obtenerPublica({
        id: 2,
        whatsapp: '+57 300 111 2233',
        estadoOperativo: 'activa',
        codigoEmpresa: null,
      }),
    ).toEqual({
      whatsappBodega: '573001112233',
      comprasDisponibles: true,
      compraCentral: false,
    });
    expect(
      servicio.obtenerPublica({
        id: 1,
        whatsapp: '+57 300 111 2233',
        estadoOperativo: 'activa',
        codigoEmpresa: null,
      }),
    ).toEqual({
      whatsappBodega: '573001112233',
      comprasDisponibles: true,
      compraCentral: false,
    });
  });

  it('sin número propio, la empresa inicial usa WHATSAPP_BODEGA y las demás no tienen número', function () {
    expect(
      servicio.obtenerPublica({
        id: 1,
        whatsapp: null,
        estadoOperativo: 'activa',
        codigoEmpresa: null,
      }),
    ).toEqual({
      whatsappBodega: '573132788496',
      comprasDisponibles: true,
      compraCentral: false,
    });
    expect(
      servicio.obtenerPublica({
        id: 2,
        whatsapp: null,
        estadoOperativo: 'activa',
        codigoEmpresa: null,
      }),
    ).toEqual({
      whatsappBodega: null,
      comprasDisponibles: true,
      compraCentral: false,
    });
  });

  it('devuelve null si la empresa inicial no tiene número y la variable está vacía', function () {
    expect(
      new ConfiguracionService(new ConfigService({ WHATSAPP_BODEGA: '' })).obtenerPublica({
        id: 1,
        whatsapp: null,
        estadoOperativo: 'activa',
        codigoEmpresa: null,
      }),
    ).toEqual({ whatsappBodega: null, comprasDisponibles: true, compraCentral: false });
  });

  it('con la empresa suspendida conserva el número y desactiva las compras (15j)', function () {
    expect(
      servicio.obtenerPublica({
        id: 2,
        whatsapp: '+57 300 111 2233',
        estadoOperativo: 'suspendida',
        codigoEmpresa: 'tienda',
      }),
    ).toEqual({
      whatsappBodega: '573001112233',
      comprasDisponibles: false,
      compraCentral: false,
    });
  });

  it('ofrece la compra central solo con CENTRAL_ORIGEN, código de empresa y la empresa operativa', function () {
    const central = new ConfiguracionService(
      new ConfigService({ CENTRAL_ORIGEN: 'https://app.ejemplo.test' }),
    );
    expect(
      central.obtenerPublica({
        id: 2,
        whatsapp: null,
        estadoOperativo: 'activa',
        codigoEmpresa: 'tienda',
      }).compraCentral,
    ).toBe(true);
    expect(
      central.obtenerPublica({
        id: 2,
        whatsapp: null,
        estadoOperativo: 'activa',
        codigoEmpresa: null,
      }).compraCentral,
    ).toBe(false);
    expect(
      central.obtenerPublica({
        id: 2,
        whatsapp: null,
        estadoOperativo: 'suspendida',
        codigoEmpresa: 'tienda',
      }).compraCentral,
    ).toBe(false);
    expect(
      servicio.obtenerPublica({
        id: 2,
        whatsapp: null,
        estadoOperativo: 'activa',
        codigoEmpresa: 'tienda',
      }).compraCentral,
    ).toBe(false);
  });
});
