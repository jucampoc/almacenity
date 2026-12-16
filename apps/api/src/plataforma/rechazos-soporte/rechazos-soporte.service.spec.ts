import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AlertasService } from '../../comun/alertas/alertas.service';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import type { RechazosSoporteRepository } from './rechazos-soporte.repository';
import { RechazosSoporteService } from './rechazos-soporte.service';

const SESION = { identificador: 'sesion-de-prueba', operadorId: 3 } as SesionPlataformaActual;
const COLA = '7d4c1c0e-0b0f-4a55-9f7e-3f6f0a1b2c3d';

describe('RechazosSoporteService (D209)', function () {
  const repositorio = { registrar: jest.fn() };

  function crear(valores: Record<string, string> = {}) {
    return new RechazosSoporteService(
      repositorio as unknown as RechazosSoporteRepository,
      new AlertasService(),
      new ConfigService(valores),
    );
  }

  beforeEach(function () {
    repositorio.registrar.mockReset().mockResolvedValue(undefined);
  });

  afterEach(function () {
    jest.restoreAllMocks();
  });

  it('cada acción usa sus propios topes iniciales', async function () {
    await crear().registrar(SESION, 'cierre_aviso', '21', 'sin_evidencia');
    await crear().registrar(SESION, 'reanudacion_cola', COLA, 'plazo_proveedor');
    const hash = hashDeIdentificadorSesion(SESION.identificador);
    expect(repositorio.registrar.mock.calls).toEqual([
      [
        hash,
        {
          accion: 'cierre_aviso',
          objeto: '21',
          codigo: 'sin_evidencia',
          repeticionMinutos: 5,
          maximoDiario: 40,
        },
      ],
      [
        hash,
        {
          accion: 'reanudacion_cola',
          objeto: COLA,
          codigo: 'plazo_proveedor',
          repeticionMinutos: 5,
          maximoDiario: 24,
        },
      ],
    ]);
  });

  it('los topes se configuran por separado', async function () {
    const servicio = crear({
      SOPORTE_RECHAZOS_REPETICION_MINUTOS: '10',
      SOPORTE_RECHAZOS_CIERRE_MAXIMO_DIARIO: '3',
    });
    await servicio.registrar(SESION, 'cierre_aviso', '21', 'sin_permiso');
    await servicio.registrar(SESION, 'reanudacion_cola', COLA, 'sin_permiso');
    expect(repositorio.registrar).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      expect.objectContaining({ repeticionMinutos: 10, maximoDiario: 3 }),
    );
    expect(repositorio.registrar).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.objectContaining({ repeticionMinutos: 10, maximoDiario: 24 }),
    );
  });

  it.each([
    ['SOPORTE_RECHAZOS_REPETICION_MINUTOS', '0'],
    ['SOPORTE_RECHAZOS_REPETICION_MINUTOS', '1441'],
    ['SOPORTE_RECHAZOS_CIERRE_MAXIMO_DIARIO', '1001'],
    ['SOPORTE_RECHAZOS_REANUDACION_MAXIMO_DIARIO', 'sin límite'],
  ])('no arranca con %s=%s', function (variable, valor) {
    expect(function () {
      crear({ [variable]: valor });
    }).toThrow(variable);
  });

  it.each([
    ['cierre_aviso', 'ana@ejemplo.test'],
    ['cierre_aviso', '2147483648'],
    ['cierre_aviso', COLA],
    ['cierre_aviso', undefined],
    ['reanudacion_cola', '21'],
    ['reanudacion_cola', 'https://proveedor.test/cola'],
  ] as const)('%s no registra el identificador %j', async function (accion, objeto) {
    await crear().registrar(SESION, accion, objeto, 'sin_permiso');
    expect(repositorio.registrar).not.toHaveBeenCalled();
  });

  it('si la auditoría falla no cambia la respuesta, y la alerta no lleva el aviso, el operador ni el error (D211)', async function () {
    const advertencia = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    repositorio.registrar.mockRejectedValue(new Error('postgresql://u:clave@h/b'));
    await expect(
      crear().registrar(SESION, 'cierre_aviso', '21', 'sin_permiso'),
    ).resolves.toBeUndefined();
    expect(advertencia).toHaveBeenCalledTimes(1);
    expect(JSON.parse(advertencia.mock.calls[0][0] as string)).toEqual({
      alerta: 'auditoria_no_registrada',
      registro: 'rechazos_accion_soporte',
      accion: 'cierre_aviso',
      codigo: 'sin_permiso',
      fecha: expect.any(String) as string,
    });
  });
});
