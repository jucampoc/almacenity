import { Logger } from '@nestjs/common';
import { BuzonLocalCorreo } from './buzon-local-correo';
import { CorreoSalienteService } from './correo-saliente.service';
import {
  ambitoDePlazo,
  CorreoEnPausa,
  CorreoNoConfigurado,
  CorreoVencido,
  ErrorCorreoTransaccional,
  MENSAJE_PLAZO_SIN_COMPROBAR,
  type CorreoTransaccional,
} from './correo-transaccional';
import type { PlazosCorreoRepository } from './plazos-correo.repository';

const MENSAJE = { destinatario: 'ana@bodega.test', asunto: 'Asunto', texto: 'Texto' };

describe('CorreoSalienteService (D200, D205)', function () {
  const plazos = { vigente: jest.fn(), registrar: jest.fn() };
  let buzon: BuzonLocalCorreo;

  function crear(proveedor: CorreoTransaccional = buzon) {
    return new CorreoSalienteService(proveedor, plazos as unknown as PlazosCorreoRepository);
  }

  beforeEach(function () {
    plazos.vigente.mockReset().mockResolvedValue(null);
    plazos.registrar.mockReset().mockResolvedValue(undefined);
    buzon = new BuzonLocalCorreo('test');
  });

  afterEach(function () {
    jest.restoreAllMocks();
  });

  it('sin plazo entrega el mensaje y consulta solo el ámbito de su proveedor', async function () {
    await crear().enviar(MENSAJE);
    expect(buzon.mensajes()).toEqual([MENSAJE]);
    expect(plazos.vigente).toHaveBeenCalledWith(ambitoDePlazo(buzon.ambito));
    expect(plazos.registrar).not.toHaveBeenCalled();
  });

  it('con un plazo vigente no llama al proveedor y dice cuánto falta', async function () {
    plazos.vigente.mockResolvedValue(new Date(Date.now() + 90_000));
    const error: unknown = await crear()
      .enviar(MENSAJE)
      .catch(function (fallo: unknown) {
        return fallo;
      });
    expect(error).toBeInstanceOf(CorreoEnPausa);
    expect((error as CorreoEnPausa).reintentarEnSegundos).toBeGreaterThan(85);
    expect((error as CorreoEnPausa).reintentarEnSegundos).toBeLessThanOrEqual(90);
    expect(buzon.mensajes()).toEqual([]);
  });

  it('si no puede comprobar el plazo, no envía', async function () {
    plazos.vigente.mockRejectedValue(new Error('base caída'));
    await expect(crear().enviar(MENSAJE)).rejects.toThrow(MENSAJE_PLAZO_SIN_COMPROBAR);
    expect(buzon.mensajes()).toEqual([]);
  });

  it('no envía lo que vence mientras espera la comprobación del plazo', async function () {
    const venceEn = new Date(Date.now() + 20);
    plazos.vigente.mockImplementation(function () {
      return new Promise(function (listo) {
        setTimeout(function () {
          listo(null);
        }, 40);
      });
    });
    await expect(crear().enviar(MENSAJE, venceEn)).rejects.toBeInstanceOf(CorreoVencido);
    expect(buzon.mensajes()).toEqual([]);
  });

  it('guarda el Retry-After de cualquier mensaje en el ámbito del proveedor y conserva el error', async function () {
    const causa = new ErrorCorreoTransaccional('ocupado', 900);
    jest.spyOn(buzon, 'enviar').mockRejectedValue(causa);
    await expect(crear().enviar(MENSAJE)).rejects.toBe(causa);
    expect(plazos.registrar).toHaveBeenCalledTimes(1);
    expect(plazos.registrar).toHaveBeenCalledWith(ambitoDePlazo(buzon.ambito), 900_000);
  });

  it('reintenta una vez guardar el plazo y no oculta la respuesta del proveedor', async function () {
    const avisos = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const causa = new ErrorCorreoTransaccional('ocupado', 900);
    jest.spyOn(buzon, 'enviar').mockRejectedValue(causa);
    plazos.registrar.mockRejectedValue(new Error('base caída'));
    await expect(crear().enviar(MENSAJE)).rejects.toBe(causa);
    expect(plazos.registrar).toHaveBeenCalledTimes(2);
    expect(avisos).toHaveBeenCalledTimes(1);
  });

  it.each([new ErrorCorreoTransaccional('rechazado'), new Error('conexión cortada')])(
    'un fallo sin Retry-After no crea una pausa',
    async function (causa) {
      jest.spyOn(buzon, 'enviar').mockRejectedValue(causa);
      await expect(crear().enviar(MENSAJE)).rejects.toBe(causa);
      expect(plazos.registrar).not.toHaveBeenCalled();
    },
  );

  it('la consulta de un envío también respeta el plazo; sin esa capacidad responde desconocido', async function () {
    await expect(crear().consultar('clave')).resolves.toBe('desconocido');
    const consultar = jest.fn().mockResolvedValue('entregado');
    const servicio = crear(Object.assign(buzon, { consultar }));
    await expect(servicio.consultar('clave')).resolves.toBe('entregado');
    plazos.vigente.mockResolvedValue(new Date(Date.now() + 90_000));
    await expect(servicio.consultar('clave')).rejects.toBeInstanceOf(CorreoEnPausa);
    expect(consultar).toHaveBeenCalledTimes(1);
  });

  it('sin canal configurado no consulta ningún plazo', async function () {
    const servicio = crear(new CorreoNoConfigurado());
    expect(servicio.disponible()).toBe(false);
    await expect(servicio.exigirSinPausa()).resolves.toBeUndefined();
    expect(plazos.vigente).not.toHaveBeenCalled();
  });
});
