import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { MENSAJES_SUSCRIPCION_PUSH } from '../mensajes-push';
import { esEndpointPush, GuardarSuscripcionPushDto } from './guardar-suscripcion-push.dto';

const P256DH = 'B'.repeat(87);
const AUTH = 'a'.repeat(22);

async function errores(datos: Record<string, unknown>): Promise<string[]> {
  const resultado = await validate(plainToInstance(GuardarSuscripcionPushDto, datos), {
    stopAtFirstError: true,
  });
  return resultado.flatMap(function (error) {
    return Object.values(error.constraints ?? {});
  });
}

describe('GuardarSuscripcionPushDto', function () {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
    'https://web.push.apple.com/abc',
  ])('acepta el endpoint %s', function (endpoint) {
    expect(esEndpointPush(endpoint)).toBe(true);
  });

  it.each([
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com:8443/fcm/send/abc',
    'https://usuario:clave@fcm.googleapis.com/abc',
    'https://fcm.googleapis.com.atacante.com/abc',
    'https://localhost/abc',
    'https://169.254.169.254/latest',
    'no es una url',
    42,
  ])('rechaza el endpoint %s', function (endpoint) {
    expect(esEndpointPush(endpoint)).toBe(false);
  });

  it('acepta una suscripción válida', async function () {
    await expect(
      errores({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p256dh: P256DH, auth: AUTH }),
    ).resolves.toEqual([]);
  });

  it('exige endpoint y claves con formato base64url', async function () {
    await expect(errores({})).resolves.toEqual([
      MENSAJES_SUSCRIPCION_PUSH.endpointObligatorio,
      MENSAJES_SUSCRIPCION_PUSH.p256dhObligatoria,
      MENSAJES_SUSCRIPCION_PUSH.authObligatoria,
    ]);
    await expect(
      errores({
        endpoint: 'https://example.com/abc',
        p256dh: 'corta',
        auth: 'con espacios no válidos',
      }),
    ).resolves.toEqual([
      MENSAJES_SUSCRIPCION_PUSH.endpointServicio,
      MENSAJES_SUSCRIPCION_PUSH.p256dhFormato,
      MENSAJES_SUSCRIPCION_PUSH.authFormato,
    ]);
  });
});
