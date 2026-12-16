import { ServiceUnavailableException } from '@nestjs/common';
import { BuzonLocalCorreo } from '../../comun/correo/buzon-local-correo';
import {
  CorreoNoConfigurado,
  ErrorCorreoTransaccional,
} from '../../comun/correo/correo-transaccional';
import {
  AvisoNoEnviado,
  EnvioEnlacesService,
  ResultadoAvisoIncierto,
} from './envio-enlaces.service';
import { MENSAJE_ENVIO_NO_DISPONIBLE } from './mensajes-enlaces';

const TOKEN = 'TokenSecretoDePrueba_0123456789abcdefghijkl';

describe('EnvioEnlacesService', function () {
  it('envía al buzón local el mensaje con el enlace del propósito', async function () {
    const buzon = new BuzonLocalCorreo('test');
    await new EnvioEnlacesService(buzon).enviar({
      proposito: 'restablecimiento_contrasena',
      destinatario: 'ana@bodega.co',
      base: 'https://app.almacenity.com/cuenta/restablecer',
      token: TOKEN,
    });
    const [mensaje] = buzon.mensajes();
    expect(mensaje.destinatario).toBe('ana@bodega.co');
    expect(mensaje.texto).toContain(`https://app.almacenity.com/cuenta/restablecer#${TOKEN}`);
    expect(mensaje.asunto).not.toContain(TOKEN);
  });

  it('un aviso lleva la clave de idempotencia fuera del texto, y sin clave no la inventa', async function () {
    const buzon = new BuzonLocalCorreo('test');
    const envio = new EnvioEnlacesService(buzon);
    await envio.avisar('perfil_vinculado', 'ana@bodega.co', 'clave-estable');
    await envio.avisar('perfil_vinculado', 'ana@bodega.co');
    const [conClave, sinClave] = buzon.mensajes();
    expect(conClave.claveIdempotencia).toBe('clave-estable');
    expect(`${conClave.asunto}${conClave.texto}`).not.toContain('clave-estable');
    expect(sinClave).not.toHaveProperty('claveIdempotencia');
    expect(sinClave.texto).toBe(conClave.texto);
  });

  it.each([
    [new ErrorCorreoTransaccional('detalle del proveedor', 90), 90],
    [new ErrorCorreoTransaccional('detalle del proveedor'), undefined],
  ])('un aviso rechazado conserva solo el Retry-After', async function (causa, segundos) {
    const buzon = new BuzonLocalCorreo('test');
    jest.spyOn(buzon, 'enviar').mockRejectedValue(causa);
    await expect(
      new EnvioEnlacesService(buzon).avisar('perfil_separado', 'ana@bodega.co', 'clave'),
    ).rejects.toMatchObject({
      message: MENSAJE_ENVIO_NO_DISPONIBLE,
      reintentarEnSegundos: segundos,
    });
  });

  it('un error que no es una respuesta del proveedor deja el resultado incierto', async function () {
    const buzon = new BuzonLocalCorreo('test');
    jest.spyOn(buzon, 'enviar').mockRejectedValue(new Error('conexión cortada'));
    const envio = new EnvioEnlacesService(buzon);
    const error: unknown = await envio
      .avisar('perfil_separado', 'ana@bodega.co', 'clave')
      .catch(function (fallo: unknown) {
        return fallo;
      });
    expect(error).toBeInstanceOf(ResultadoAvisoIncierto);
    expect((error as Error).message).toBe(MENSAJE_ENVIO_NO_DISPONIBLE);
  });

  it('el buzón local no ofrece consulta: no se inventa esa capacidad', async function () {
    const envio = new EnvioEnlacesService(new BuzonLocalCorreo('test'));
    expect(envio.admiteConsulta()).toBe(false);
    await expect(envio.consultar('clave')).resolves.toBe('desconocido');
  });

  it('con un doble que admite consulta entrega su resultado y traduce sus errores', async function () {
    const consultar = jest
      .fn()
      .mockResolvedValueOnce('aceptado')
      .mockRejectedValueOnce(new ErrorCorreoTransaccional('detalle', 90))
      .mockRejectedValueOnce(new Error('conexión cortada'));
    const envio = new EnvioEnlacesService(
      Object.assign(new BuzonLocalCorreo('test'), { consultar }),
    );
    expect(envio.admiteConsulta()).toBe(true);
    await expect(envio.consultar('clave')).resolves.toBe('aceptado');
    expect(consultar).toHaveBeenCalledWith('clave');
    await expect(envio.consultar('clave')).rejects.toBeInstanceOf(AvisoNoEnviado);
    await expect(envio.consultar('clave')).rejects.toBeInstanceOf(ResultadoAvisoIncierto);
  });

  it('si el envío falla responde 503 genérico sin el token, el enlace ni el destinatario', async function () {
    const error = (await new EnvioEnlacesService(new CorreoNoConfigurado())
      .enviar({
        proposito: 'invitacion_empleado',
        destinatario: 'ana@bodega.co',
        base: 'https://app.almacenity.com/cuenta/invitacion',
        token: TOKEN,
      })
      .catch(function (fallo: unknown) {
        return fallo;
      })) as ServiceUnavailableException;
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(error.message).toBe(MENSAJE_ENVIO_NO_DISPONIBLE);
    const serializado = JSON.stringify(error.getResponse());
    expect(serializado).not.toContain(TOKEN);
    expect(serializado).not.toContain('ana@bodega.co');
  });
});
