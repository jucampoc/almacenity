import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import webpush from 'web-push';
import { ErrorProveedorPush, leerCredencialesVapid, ProveedorWebPush } from './proveedor-push';

const CLAVES = webpush.generateVAPIDKeys();
const CONTACTO = 'mailto:bodega@example.com';
const DESTINO = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
  p256dh: 'p',
  auth: 'a',
};

function configuracion(valores: Record<string, string>): ConfigService {
  return new ConfigService(valores);
}

function completa(): Record<string, string> {
  return {
    VAPID_CLAVE_PUBLICA: CLAVES.publicKey,
    VAPID_CLAVE_PRIVADA: CLAVES.privateKey,
    VAPID_CONTACTO: CONTACTO,
  };
}

describe('ProveedorWebPush', function () {
  const advertir = jest.fn();
  const registro = { warn: advertir } as unknown as Logger;

  afterEach(function () {
    jest.restoreAllMocks();
    advertir.mockReset();
  });

  describe('leerCredencialesVapid', function () {
    it('sin variables queda desactivado sin advertir', function () {
      expect(leerCredencialesVapid(configuracion({}), registro)).toBeNull();
      expect(advertir).not.toHaveBeenCalled();
    });

    it('con variables incompletas queda desactivado y advierte', function () {
      const valores = completa();
      delete valores.VAPID_CONTACTO;

      expect(leerCredencialesVapid(configuracion(valores), registro)).toBeNull();
      expect(advertir).toHaveBeenCalledTimes(1);
    });

    it('con claves inválidas queda desactivado y advierte', function () {
      const valores = { ...completa(), VAPID_CLAVE_PRIVADA: 'no-es-una-clave' };

      expect(leerCredencialesVapid(configuracion(valores), registro)).toBeNull();
      expect(advertir).toHaveBeenCalledTimes(1);
    });

    it('con claves válidas devuelve las credenciales', function () {
      expect(leerCredencialesVapid(configuracion(completa()), registro)).toEqual({
        subject: CONTACTO,
        publicKey: CLAVES.publicKey,
        privateKey: CLAVES.privateKey,
      });
    });
  });

  it('expone la clave pública y nunca la privada', function () {
    const proveedor = new ProveedorWebPush(configuracion(completa()));

    expect(proveedor.clavePublica()).toBe(CLAVES.publicKey);
    expect(JSON.stringify(proveedor.clavePublica())).not.toContain(CLAVES.privateKey);
  });

  it('envía con las credenciales VAPID, urgencia alta y TTL', async function () {
    const envio = jest.spyOn(webpush, 'sendNotification').mockResolvedValue({
      statusCode: 201,
      body: '',
      headers: {},
    });
    const proveedor = new ProveedorWebPush(configuracion(completa()));

    await proveedor.enviar(DESTINO, '{"titulo":"x"}');

    expect(envio).toHaveBeenCalledWith(
      { endpoint: DESTINO.endpoint, keys: { p256dh: 'p', auth: 'a' } },
      '{"titulo":"x"}',
      expect.objectContaining({
        vapidDetails: {
          subject: CONTACTO,
          publicKey: CLAVES.publicKey,
          privateKey: CLAVES.privateKey,
        },
        urgency: 'high',
        TTL: 43200,
      }),
    );
  });

  it('traduce el error del servicio push conservando el estado HTTP', async function () {
    jest
      .spyOn(webpush, 'sendNotification')
      .mockRejectedValue(new webpush.WebPushError('Gone', 410, {}, '', DESTINO.endpoint));
    const proveedor = new ProveedorWebPush(configuracion(completa()));

    await expect(proveedor.enviar(DESTINO, '{}')).rejects.toEqual(
      new ErrorProveedorPush(410, 'Gone'),
    );
    await expect(proveedor.enviar(DESTINO, '{}')).rejects.toMatchObject({ estado: 410 });
  });

  it('un error de red queda sin estado', async function () {
    jest.spyOn(webpush, 'sendNotification').mockRejectedValue(new Error('ECONNRESET'));
    const proveedor = new ProveedorWebPush(configuracion(completa()));

    await expect(proveedor.enviar(DESTINO, '{}')).rejects.toMatchObject({ estado: null });
  });

  it('sin configuración no intenta enviar', async function () {
    const envio = jest.spyOn(webpush, 'sendNotification');
    const proveedor = new ProveedorWebPush(configuracion({}));

    expect(proveedor.clavePublica()).toBeNull();
    await expect(proveedor.enviar(DESTINO, '{}')).rejects.toMatchObject({ estado: null });
    expect(envio).not.toHaveBeenCalled();
  });
});
