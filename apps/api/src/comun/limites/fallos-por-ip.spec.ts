import {
  BadRequestException,
  ConflictException,
  type CallHandler,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerException } from '@nestjs/throttler';
import { lastValueFrom, of, throwError } from 'rxjs';
import { GuardAltasPorIp, InterceptorAltas } from './fallos-por-ip';
import { RegistroAltas, VENTANA_ALTAS_MS } from './registro-altas';

function contexto(ip: string, encabezados: Record<string, string> = {}): ExecutionContext {
  return {
    switchToHttp: function () {
      return {
        getRequest: function () {
          return { ip };
        },
        getResponse: function () {
          return {
            setHeader: function (nombre: string, valor: string) {
              encabezados[nombre] = valor;
            },
          };
        },
      };
    },
  } as unknown as ExecutionContext;
}

function manejador(resultado: () => ReturnType<CallHandler['handle']>): CallHandler {
  return { handle: resultado };
}

describe('conteo de registros exitosos por IP', function () {
  let registro: RegistroAltas;
  let guard: GuardAltasPorIp;
  let interceptor: InterceptorAltas;

  beforeEach(function () {
    registro = new RegistroAltas(new ConfigService({ LIMITE_REGISTROS_POR_HORA: '2' }));
    guard = new GuardAltasPorIp(registro);
    interceptor = new InterceptorAltas(registro);
  });

  it('usa 10 registros por hora por defecto y lee LIMITE_REGISTROS_POR_HORA', function () {
    expect(new RegistroAltas(new ConfigService({})).limite).toBe(10);
    expect(registro.limite).toBe(2);
    expect(registro.ventanaMs).toBe(VENTANA_ALTAS_MS);
    expect(VENTANA_ALTAS_MS).toBe(60 * 60 * 1000);
  });

  it('solo cuenta los registros exitosos; un 409 o un 400 no cuentan', async function () {
    for (const error of [
      new ConflictException('Este teléfono ya tiene una cuenta. Inicia sesión.'),
      new BadRequestException(['La dirección es obligatoria para un cliente']),
    ]) {
      await expect(
        lastValueFrom(
          interceptor.intercept(
            contexto('203.0.113.20'),
            manejador(function () {
              return throwError(function () {
                return error;
              });
            }),
          ),
        ),
      ).rejects.toBe(error);
    }
    expect(guard.canActivate(contexto('203.0.113.20'))).toBe(true);

    for (let intento = 0; intento < 2; intento += 1) {
      await lastValueFrom(
        interceptor.intercept(
          contexto('203.0.113.20'),
          manejador(function () {
            return of({ ok: true });
          }),
        ),
      );
    }
    const encabezados: Record<string, string> = {};

    expect(function () {
      guard.canActivate(contexto('203.0.113.20', encabezados));
    }).toThrow(ThrottlerException);
    expect(Number(encabezados['Retry-After'])).toBeGreaterThan(3500);
    expect(guard.canActivate(contexto('203.0.113.21'))).toBe(true);
  });
});
