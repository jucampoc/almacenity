import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { CorreoSalienteService } from '../../comun/correo/correo-saliente.service';
import { ErrorCorreoTransaccional } from '../../comun/correo/correo-transaccional';
import {
  VARIABLE_AVISOS_POR_MINUTO,
  VARIABLE_ESPERAS_AVISOS,
} from '../../ventas/compra/reglas-avisos-vinculo';
import type {
  AvisosSuscripcionRepository,
  AvisoSuscripcionTomado,
} from './avisos-suscripcion.repository';
import {
  AVISOS_SUSCRIPCION_DESACTIVADOS,
  AvisosSuscripcionService,
  MENSAJE_AVISOS_SUSCRIPCION_FALLIDOS,
  MENSAJE_AVISOS_SUSCRIPCION_SIN_CANAL,
  VARIABLE_AVISOS_SUSCRIPCION,
} from './avisos-suscripcion.service';
import { componerAvisoSuscripcion } from './mensajes-avisos-suscripcion';

const AVISO: AvisoSuscripcionTomado = {
  id: 9,
  identificador: '0b6f9c1e-2d3a-4b5c-8d7e-9f0a1b2c3d4e',
  intento: 1,
  tipo: 'vencimiento',
  correo: 'ana@prueba.test',
  empresa: 'Bodega Norte',
  periodoDesde: '2026-12-05',
  periodoHasta: '2027-01-04',
  graciaHasta: '2026-12-12',
  montoCop: 1234,
};

function preparar(variables: Record<string, string>, disponible = true) {
  const tomar = jest.fn().mockResolvedValue(null);
  const resolver = jest.fn().mockResolvedValue(undefined);
  const enviar = jest.fn().mockResolvedValue(undefined);
  const exigirSinPausa = jest.fn().mockResolvedValue(undefined);
  const servicio = new AvisosSuscripcionService(
    { tomar, resolver } as unknown as AvisosSuscripcionRepository,
    {
      enviar,
      exigirSinPausa,
      disponible: function () {
        return disponible;
      },
    } as unknown as CorreoSalienteService,
    {
      get: function (variable: string) {
        return variables[variable];
      },
    } as unknown as ConfigService,
  );
  return { servicio, tomar, resolver, enviar, exigirSinPausa };
}

const ESPERAS = { [VARIABLE_ESPERAS_AVISOS]: '60,300' };

describe('AvisosSuscripcionService', function () {
  afterEach(function () {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('envía el aviso tomado y registra que salió', async function () {
    const { servicio, tomar, resolver, enviar } = preparar(ESPERAS);
    tomar.mockResolvedValueOnce(AVISO);
    await servicio.procesar();
    expect(tomar).toHaveBeenCalledWith([60, 300]);
    expect(enviar).toHaveBeenCalledWith(componerAvisoSuscripcion(AVISO));
    expect(resolver.mock.calls).toEqual([[AVISO, 'enviado', null]]);
  });

  it('un rechazo se reintenta con la espera mayor entre la propia y la del proveedor', async function () {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const { servicio, tomar, resolver, enviar } = preparar(ESPERAS);
    tomar.mockResolvedValueOnce(AVISO).mockResolvedValueOnce(AVISO);
    enviar
      .mockRejectedValueOnce(new ErrorCorreoTransaccional('x'))
      .mockRejectedValueOnce(new ErrorCorreoTransaccional('x', 900));
    await servicio.procesar();
    expect(resolver.mock.calls).toEqual([
      [AVISO, 'rechazado', 60],
      [AVISO, 'rechazado', 900],
    ]);
  });

  it.each([
    ['se agotaron los intentos', 3, undefined],
    ['el proveedor pide más de 24 horas', 1, 86_401],
  ])('no reintenta si %s', async function (_caso, intento, espera) {
    const { servicio, tomar, resolver, enviar } = preparar(ESPERAS);
    const aviso = { ...AVISO, intento };
    tomar.mockResolvedValueOnce(aviso);
    enviar.mockRejectedValueOnce(new ErrorCorreoTransaccional('x', espera));
    await servicio.procesar();
    expect(resolver.mock.calls).toEqual([[aviso, 'rechazado', null]]);
  });

  it('un error desconocido deja el resultado incierto', async function () {
    const { servicio, tomar, resolver, enviar } = preparar(ESPERAS);
    tomar.mockResolvedValueOnce(AVISO);
    enviar.mockRejectedValueOnce(new Error('conexión cortada'));
    await servicio.procesar();
    expect(resolver.mock.calls).toEqual([[AVISO, 'incierto', null]]);
  });

  it('en pausa no toma avisos, y un fallo de la base solo deja un texto fijo', async function () {
    const registro = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const { servicio, tomar, exigirSinPausa } = preparar(ESPERAS);
    exigirSinPausa.mockRejectedValueOnce(new ErrorCorreoTransaccional('pausa'));
    await servicio.procesar();
    expect(tomar).not.toHaveBeenCalled();
    expect(registro).not.toHaveBeenCalled();
    tomar.mockRejectedValueOnce(new Error('postgresql://u:clave@h/b'));
    await servicio.procesar();
    expect(registro.mock.calls).toEqual([[MENSAJE_AVISOS_SUSCRIPCION_FALLIDOS]]);
  });

  it('respeta el máximo por minuto', async function () {
    const { servicio, tomar } = preparar({ ...ESPERAS, [VARIABLE_AVISOS_POR_MINUTO]: '2' });
    tomar.mockResolvedValue(AVISO);
    await servicio.procesar();
    expect(tomar).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['sin esperas', {}, true],
    ['sin canal', ESPERAS, false],
  ])('%s no toma avisos y lo advierte al arrancar', async function (_caso, variables, canal) {
    const registro = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const { servicio, tomar } = preparar(variables, canal);
    servicio.onApplicationBootstrap();
    await servicio.procesar();
    expect(tomar).not.toHaveBeenCalled();
    expect(registro.mock.calls).toEqual([[MENSAJE_AVISOS_SUSCRIPCION_SIN_CANAL]]);
  });

  it('procesa cada minuto hasta cerrar, salvo que esté desactivado', async function () {
    jest.useFakeTimers();
    const activo = preparar(ESPERAS);
    const apagado = preparar({
      ...ESPERAS,
      [VARIABLE_AVISOS_SUSCRIPCION]: AVISOS_SUSCRIPCION_DESACTIVADOS,
    });
    activo.servicio.onApplicationBootstrap();
    apagado.servicio.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(60_000);
    expect(activo.tomar).toHaveBeenCalledTimes(1);
    await activo.servicio.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(120_000);
    expect(activo.tomar).toHaveBeenCalledTimes(1);
    expect(apagado.tomar).not.toHaveBeenCalled();
  });
});

describe('componerAvisoSuscripcion', function () {
  it.each([
    ['vencimiento', /Hoy, 5\/12\/2026, vence .* termina el 12\/12\/2026/],
    ['inicio_gracia', /venció el 5\/12\/2026 .* termina el 12\/12\/2026/],
    ['fin_gracia', /Hoy, 12\/12\/2026, es el último día de gracia/],
    ['suspension', /se suspendió .* venció el 5\/12\/2026/],
    ['pago_confirmado', /1\.234 .* Cubre del 5\/12\/2026 al 4\/1\/2027/],
  ] as const)('el aviso de %s lleva sus fechas, la empresa y su clave', function (tipo, patron) {
    const mensaje = componerAvisoSuscripcion({ ...AVISO, tipo });
    expect(mensaje).toMatchObject({
      destinatario: 'ana@prueba.test',
      claveIdempotencia: AVISO.identificador,
    });
    expect(mensaje.texto).toMatch(patron);
    expect(mensaje.texto).toContain('Bodega Norte');
  });
});
