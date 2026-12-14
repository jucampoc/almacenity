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
      compraCentral: 'no_configurada',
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
      compraCentral: 'no_configurada',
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
      compraCentral: 'no_configurada',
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
      compraCentral: 'no_configurada',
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
    ).toEqual({ whatsappBodega: null, comprasDisponibles: true, compraCentral: 'no_configurada' });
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
      compraCentral: 'no_configurada',
    });
  });

  const COMPLETA = {
    CENTRAL_ORIGEN: 'https://app.ejemplo.test',
    DOMINIO_PUBLICO: 'ejemplo.test',
    LIMITES_CUENTAS_INICIO_SESION_POR_IP: '10',
    LIMITES_CUENTAS_INICIO_SESION_POR_OPERACION: '10',
  };

  function estado(variables: Record<string, string>, cambios: object = {}) {
    return new ConfiguracionService(new ConfigService(variables)).obtenerPublica({
      id: 2,
      whatsapp: null,
      estadoOperativo: 'activa',
      codigoEmpresa: 'tienda',
      ...cambios,
    }).compraCentral;
  }

  it('con todo configurado ofrece la compra central y sin dominio central no aplica (D169)', function () {
    expect(estado(COMPLETA)).toBe('disponible');
    expect(estado({ ...COMPLETA, CENTRAL_ORIGEN: '' })).toBe('no_configurada');
  });

  it.each([
    'DOMINIO_PUBLICO',
    'LIMITES_CUENTAS_INICIO_SESION_POR_IP',
    'LIMITES_CUENTAS_INICIO_SESION_POR_OPERACION',
  ])('con el dominio central y sin %s falla cerrada (D169)', function (variable) {
    expect(estado({ ...COMPLETA, [variable]: '' })).toBe('no_disponible');
  });

  it('con el dominio central, sin código o suspendida, falla cerrada (D169)', function () {
    expect(estado(COMPLETA, { codigoEmpresa: null })).toBe('no_disponible');
    expect(estado(COMPLETA, { estadoOperativo: 'suspendida' })).toBe('no_disponible');
  });
});
