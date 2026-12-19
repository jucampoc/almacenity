import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import type { CorreoCobrosRepository } from './correo-cobros.repository';
import { CorreoCobrosService } from './correo-cobros.service';

const SESION = { identificador: 'sesion', operadorId: 1 } as unknown as SesionPlataformaActual;
const PRUEBA = { confirmadaEn: new Date('2026-12-18T10:00:00Z'), confirmadaPor: 'Operadora' };
const HUELLA = 'a'.repeat(64);

function servicio({
  repositorio = {},
  disponible = true,
  esperas = '60',
  enviar = jest.fn(),
  exigirSinPausa = jest.fn(),
}: {
  repositorio?: Partial<CorreoCobrosRepository>;
  disponible?: boolean;
  esperas?: string | undefined;
  enviar?: jest.Mock;
  exigirSinPausa?: jest.Mock;
}) {
  return new CorreoCobrosService(
    repositorio as CorreoCobrosRepository,
    {
      disponible: function () {
        return disponible;
      },
      ambito: function () {
        return { tipo: 'instancia', huella: HUELLA };
      },
      exigirSinPausa,
      enviarCodigoPruebaCobros: enviar,
    } as unknown as EnvioEnlacesService,
    {
      get: function () {
        return esperas;
      },
    } as unknown as ConfigService,
  );
}

describe('CorreoCobrosService', function () {
  it('habilita los cobros solo con canal, reintentos y una prueba del mismo proveedor', async function () {
    const confirmada = jest.fn().mockResolvedValue(PRUEBA);
    const correo = servicio({ repositorio: { confirmada } });
    await expect(correo.estado()).resolves.toEqual({
      canalConfigurado: true,
      reintentosConfigurados: true,
      confirmadaEn: '2026-12-18T10:00:00.000Z',
      confirmadaPor: 'Operadora',
      habilitado: true,
    });
    expect(confirmada).toHaveBeenCalledWith(HUELLA);
    await expect(correo.exigirProbado()).resolves.toBeUndefined();
  });

  it.each([
    ['sin canal', { disponible: false }, PRUEBA],
    ['sin calendario de reintentos', { esperas: '' }, PRUEBA],
    ['sin prueba confirmada', {}, null],
  ])('%s no los habilita', async function (_caso, opciones, prueba) {
    const confirmada = jest.fn().mockResolvedValue(prueba);
    await expect(
      servicio({ ...opciones, repositorio: { confirmada } }).exigirProbado(),
    ).rejects.toMatchObject({ response: { codigo: 'correo_sin_probar' } });
  });

  it('envía un código solo al correo que devuelve la base y guarda solo su huella', async function () {
    const venceEn = new Date('2026-12-18T10:10:00Z');
    const solicitar = jest
      .fn()
      .mockResolvedValue({ resultado: 'solicitada', correo: 'op@prueba.test', venceEn });
    const enviar = jest.fn();
    await expect(
      servicio({ repositorio: { solicitar }, enviar }).solicitar(SESION),
    ).resolves.toEqual({ venceEn: venceEn.toISOString() });
    expect(enviar).toHaveBeenCalledWith(
      'op@prueba.test',
      expect.stringMatching(/^[0-9A-F]{12}$/),
      venceEn,
    );
    expect(solicitar).toHaveBeenCalledWith(
      expect.any(String),
      HUELLA,
      expect.stringMatching(/^[0-9a-f]{64}$/),
    );
  });

  it('sin canal, en pausa, sin correo verificado o sin permiso no envía nada', async function () {
    const enviar = jest.fn();
    const solicitar = jest
      .fn()
      .mockResolvedValueOnce({ resultado: 'sin_correo', correo: null, venceEn: null })
      .mockResolvedValueOnce(null);
    const pausa = new Error('pausa');
    await expect(
      servicio({ disponible: false, enviar, repositorio: { solicitar } }).solicitar(SESION),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      servicio({
        exigirSinPausa: jest.fn().mockRejectedValue(pausa),
        enviar,
        repositorio: { solicitar },
      }).solicitar(SESION),
    ).rejects.toBe(pausa);
    expect(solicitar).not.toHaveBeenCalled();
    const correo = servicio({ enviar, repositorio: { solicitar } });
    await expect(correo.solicitar(SESION)).rejects.toBeInstanceOf(ConflictException);
    await expect(correo.solicitar(SESION)).rejects.toBeInstanceOf(ForbiddenException);
    expect(enviar).not.toHaveBeenCalled();
  });

  it('confirma o rechaza el código', async function () {
    const confirmar = jest
      .fn()
      .mockResolvedValueOnce('confirmada')
      .mockResolvedValueOnce('incorrecta')
      .mockResolvedValueOnce(null);
    const correo = servicio({
      repositorio: { confirmar, confirmada: jest.fn().mockResolvedValue(PRUEBA) },
    });
    await expect(correo.confirmar(SESION, 'a1b2c3d4e5f6')).resolves.toMatchObject({
      habilitado: true,
    });
    await expect(correo.confirmar(SESION, 'A1B2C3D4E5F6')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(confirmar.mock.calls[0]).toEqual(confirmar.mock.calls[1]);
    await expect(correo.confirmar(SESION, 'A1B2C3D4E5F6')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
