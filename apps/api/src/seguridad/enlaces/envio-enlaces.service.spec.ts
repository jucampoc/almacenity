import { ServiceUnavailableException } from '@nestjs/common';
import { ServicioEnPausaException } from '../../comun/filtros/servicio-en-pausa.exception';
import { CorreoSalienteService } from '../../comun/correo/correo-saliente.service';
import type { PlazosCorreoRepository } from '../../comun/correo/plazos-correo.repository';
import { BuzonLocalCorreo } from '../../comun/correo/buzon-local-correo';
import {
  CorreoNoConfigurado,
  ErrorCorreoTransaccional,
  type CorreoTransaccional,
} from '../../comun/correo/correo-transaccional';
import {
  AvisoNoEnviado,
  EnvioEnlacesService,
  ResultadoAvisoIncierto,
} from './envio-enlaces.service';
import type { OrigenCentralService } from '../sesiones/origen-central.service';
import {
  MENSAJE_BASE_NO_PERMITIDA,
  MENSAJE_CORREO_PAUSADO,
  MENSAJE_ENVIO_NO_DISPONIBLE,
} from './mensajes-enlaces';

const TOKEN = 'TokenSecretoDePrueba_0123456789abcdefghijkl';
const VENCE = new Date(Date.now() + 3_600_000);

const plazos = { restanteMs: jest.fn(), registrar: jest.fn() };

function servicioCon(proveedor: CorreoTransaccional): EnvioEnlacesService {
  return new EnvioEnlacesService(
    new CorreoSalienteService(proveedor, plazos as unknown as PlazosCorreoRepository),
    { origen: { origen: 'https://x.test' } } as unknown as OrigenCentralService,
  );
}

describe('EnvioEnlacesService', function () {
  beforeEach(function () {
    plazos.restanteMs.mockReset().mockResolvedValue(null);
    plazos.registrar.mockReset().mockResolvedValue(undefined);
  });

  it('en pausa no envía avisos, enlaces ni códigos, y quien los pide recibe un 503 (D205)', async function () {
    plazos.restanteMs.mockResolvedValue(600_000);
    const buzon = new BuzonLocalCorreo('test');
    const envio = servicioCon(buzon);
    const codigo = ['ana@bodega.co', '123456', VENCE] as const;
    const enlace = { destinatario: 'ana@bodega.co', base: 'https://x.test', token: TOKEN };
    const pausa: unknown = await envio.exigirSinPausa().catch(function (fallo: unknown) {
      return fallo;
    });
    expect(pausa).toBeInstanceOf(ServicioEnPausaException);
    expect(pausa).toMatchObject({ message: MENSAJE_CORREO_PAUSADO, reintentarEnSegundos: 600 });
    for (const pedido of [
      envio.avisar('perfil_separado', 'ana@bodega.co'),
      envio.enviar({ ...enlace, proposito: 'invitacion_empleado', venceEn: VENCE }),
      envio.enviar({ ...enlace, proposito: 'restablecimiento_contrasena', venceEn: VENCE }),
      envio.enviar({ ...enlace, proposito: 'registro_cliente', venceEn: VENCE }),
      envio.enviarCodigoSeparacion(...codigo),
      envio.enviarCodigoReclamo(...codigo),
    ]) {
      await expect(pedido).rejects.toBeInstanceOf(ServiceUnavailableException);
    }
    expect(buzon.mensajes()).toEqual([]);
  });

  it('no envía un enlace cuya base no sea el origen central (D233)', async function () {
    const buzon = new BuzonLocalCorreo('test');
    const envio = servicioCon(buzon);
    for (const base of [
      'https://atacante.test/x',
      'http://x.test/x',
      'https://x.test.atacante.test',
    ]) {
      await expect(
        envio.enviar({
          proposito: 'registro_cliente',
          destinatario: 'ana@bodega.co',
          base,
          token: TOKEN,
          venceEn: VENCE,
        }),
      ).rejects.toThrow(MENSAJE_BASE_NO_PERMITIDA);
    }
    expect(buzon.mensajes()).toEqual([]);
  });

  it('envía al buzón local el mensaje con el enlace del propósito', async function () {
    const buzon = new BuzonLocalCorreo('test');
    await servicioCon(buzon).enviar({
      proposito: 'restablecimiento_contrasena',
      destinatario: 'ana@bodega.co',
      base: 'https://x.test/cuenta/restablecer',
      token: TOKEN,
      venceEn: VENCE,
    });
    const [mensaje] = buzon.mensajes();
    expect(mensaje.destinatario).toBe('ana@bodega.co');
    expect(mensaje.texto).toContain(`https://x.test/cuenta/restablecer#${TOKEN}`);
    expect(mensaje.asunto).not.toContain(TOKEN);
  });

  it('sin poder comprobar el plazo responde 503 sin inventar un Retry-After (D207)', async function () {
    plazos.restanteMs.mockRejectedValue(new Error('base caída'));
    const error: unknown = await servicioCon(new BuzonLocalCorreo('test'))
      .exigirSinPausa()
      .catch(function (fallo: unknown) {
        return fallo;
      });
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(error).not.toBeInstanceOf(ServicioEnPausaException);
  });

  it('si el proveedor pide esperar justo al enviar, la respuesta también lleva el plazo (D207)', async function () {
    const buzon = new BuzonLocalCorreo('test');
    jest.spyOn(buzon, 'enviar').mockRejectedValue(new ErrorCorreoTransaccional('ocupado', 90));
    await expect(
      servicioCon(buzon).enviarCodigoReclamo('ana@bodega.co', '123456', VENCE),
    ).rejects.toMatchObject({ message: MENSAJE_ENVIO_NO_DISPONIBLE, reintentarEnSegundos: 90 });
  });

  it('un aviso lleva la clave de idempotencia fuera del texto, y sin clave no la inventa', async function () {
    const buzon = new BuzonLocalCorreo('test');
    const envio = servicioCon(buzon);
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
      servicioCon(buzon).avisar('perfil_separado', 'ana@bodega.co', 'clave'),
    ).rejects.toMatchObject({
      message: MENSAJE_ENVIO_NO_DISPONIBLE,
      reintentarEnSegundos: segundos,
    });
  });

  it('un error que no es una respuesta del proveedor deja el resultado incierto', async function () {
    const buzon = new BuzonLocalCorreo('test');
    jest.spyOn(buzon, 'enviar').mockRejectedValue(new Error('conexión cortada'));
    const envio = servicioCon(buzon);
    const error: unknown = await envio
      .avisar('perfil_separado', 'ana@bodega.co', 'clave')
      .catch(function (fallo: unknown) {
        return fallo;
      });
    expect(error).toBeInstanceOf(ResultadoAvisoIncierto);
    expect((error as Error).message).toBe(MENSAJE_ENVIO_NO_DISPONIBLE);
  });

  it('el buzón local no ofrece consulta: no se inventa esa capacidad', async function () {
    const envio = servicioCon(new BuzonLocalCorreo('test'));
    expect(envio.admiteConsulta()).toBe(false);
    await expect(envio.consultar('clave')).resolves.toBe('desconocido');
  });

  it('con un doble que admite consulta entrega su resultado y traduce sus errores', async function () {
    const consultar = jest
      .fn()
      .mockResolvedValueOnce('aceptado')
      .mockRejectedValueOnce(new ErrorCorreoTransaccional('detalle', 90))
      .mockRejectedValueOnce(new Error('conexión cortada'));
    const envio = servicioCon(Object.assign(new BuzonLocalCorreo('test'), { consultar }));
    expect(envio.admiteConsulta()).toBe(true);
    await expect(envio.consultar('clave')).resolves.toBe('aceptado');
    expect(consultar).toHaveBeenCalledWith('clave');
    await expect(envio.consultar('clave')).rejects.toBeInstanceOf(AvisoNoEnviado);
    await expect(envio.consultar('clave')).rejects.toBeInstanceOf(ResultadoAvisoIncierto);
  });

  it('si el envío falla responde 503 genérico sin el token, el enlace ni el destinatario', async function () {
    const error = (await servicioCon(new CorreoNoConfigurado())
      .enviar({
        proposito: 'invitacion_empleado',
        destinatario: 'ana@bodega.co',
        base: 'https://x.test/cuenta/invitacion',
        token: TOKEN,
        venceEn: VENCE,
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
