import { inspect } from 'node:util';
import { ConfigService } from '@nestjs/config';
import {
  HuellasTelefono,
  MENSAJE_CLAVE_RECHAZOS_INVALIDA,
  VARIABLE_CLAVE_RECHAZOS,
  VARIABLE_VERSION_CLAVE_RECHAZOS,
} from './huella-telefono';
import { conRechazoRegistrado, TelefonoClienteNoDisponibleException } from './telefono-cliente';

const TELEFONO = '3001234567';

function huellas(clave = '', version = '') {
  return new HuellasTelefono(
    new ConfigService({
      [VARIABLE_CLAVE_RECHAZOS]: clave,
      [VARIABLE_VERSION_CLAVE_RECHAZOS]: version,
    }),
  );
}

function claveDe(byte: number): string {
  return Buffer.alloc(32, byte).toString('base64');
}

describe('HuellasTelefono', function () {
  it('la misma empresa, teléfono y clave dan la misma huella, sin importar el formato', function () {
    const una = huellas(claveDe(1), '1').calcular(4, TELEFONO);
    expect(una.telefonoHmac).toMatch(/^[0-9a-f]{64}$/);
    expect(una.versionClave).toBe(1);
    expect(huellas(claveDe(1), '1').calcular(4, '300 123-4567')).toEqual(una);
    expect(JSON.stringify(una)).not.toContain(TELEFONO);
  });

  it('cambia con la empresa, la clave y la versión', function () {
    const todas = [
      huellas(claveDe(1), '1').calcular(4, TELEFONO),
      huellas(claveDe(1), '1').calcular(5, TELEFONO),
      huellas(claveDe(2), '1').calcular(4, TELEFONO),
      huellas(claveDe(1), '2').calcular(4, TELEFONO),
    ].map(function (huella) {
      return huella.telefonoHmac;
    });
    expect(new Set(todas).size).toBe(4);
  });

  it('sin clave no hay huella ni versión', function () {
    expect(huellas().calcular(4, TELEFONO)).toEqual({ telefonoHmac: null, versionClave: null });
  });

  it.each([
    ['sin versión', claveDe(1), ''],
    ['sin clave', '', '1'],
    ['clave corta', Buffer.alloc(16, 1).toString('base64'), '1'],
    ['versión cero', claveDe(1), '0'],
    ['versión con texto', claveDe(1), 'v1'],
  ])('rechaza una configuración incompleta o inválida: %s', function (_caso, clave, version) {
    expect(function () {
      huellas(clave, version);
    }).toThrow(MENSAJE_CLAVE_RECHAZOS_INVALIDA);
  });
});

describe('TelefonoClienteNoDisponibleException', function () {
  it('no muestra el número al imprimirla, serializarla ni responder', async function () {
    const guardar = jest.fn().mockRejectedValue(new Error('sin base'));
    const error: unknown = await conRechazoRegistrado('alta', null, guardar, function () {
      return Promise.reject(new TelefonoClienteNoDisponibleException(TELEFONO, 8));
    }).catch(function (motivo: unknown) {
      return motivo;
    });
    expect(error).toBeInstanceOf(TelefonoClienteNoDisponibleException);
    const excepcion = error as TelefonoClienteNoDisponibleException;
    expect(inspect(excepcion, { depth: 5 })).not.toContain(TELEFONO);
    expect(JSON.stringify(excepcion)).not.toContain(TELEFONO);
    expect(JSON.stringify(excepcion.getResponse())).not.toContain(TELEFONO);
    expect(guardar).toHaveBeenCalledWith(expect.objectContaining({ telefono: TELEFONO }));
  });
});
