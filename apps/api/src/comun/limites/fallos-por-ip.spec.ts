import {
  BadRequestException,
  UnauthorizedException,
  type CallHandler,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerException } from '@nestjs/throttler';
import { lastValueFrom, of, throwError } from 'rxjs';
import { GuardFallosPorIp, InterceptorFallos } from './fallos-por-ip';
import { RegistroFallos } from './registro-fallos';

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

describe('conteo de inicios de sesión fallidos por IP', function () {
  let registro: RegistroFallos;
  let guard: GuardFallosPorIp;
  let interceptor: InterceptorFallos;

  beforeEach(function () {
    registro = new RegistroFallos(new ConfigService({ LIMITE_FALLOS_POR_IP: '2' }));
    guard = new GuardFallosPorIp(registro);
    interceptor = new InterceptorFallos(registro);
  });

  it('un 401 cuenta como fallo; un éxito y un 400 no cuentan', async function () {
    await lastValueFrom(
      interceptor.intercept(
        contexto('203.0.113.1'),
        manejador(function () {
          return of({ tokenAcceso: 'x' });
        }),
      ),
    );
    await expect(
      lastValueFrom(
        interceptor.intercept(
          contexto('203.0.113.1'),
          manejador(function () {
            return throwError(function () {
              return new BadRequestException(['El teléfono es obligatorio']);
            });
          }),
        ),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(registro.consultar('203.0.113.1').bloqueado).toBe(false);

    for (let intento = 0; intento < 2; intento += 1) {
      await expect(
        lastValueFrom(
          interceptor.intercept(
            contexto('203.0.113.1'),
            manejador(function () {
              return throwError(function () {
                return new UnauthorizedException('Credenciales inválidas');
              });
            }),
          ),
        ),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    }

    expect(registro.consultar('203.0.113.1').bloqueado).toBe(true);
  });

  it('el guard deja pasar bajo el límite y responde 429 con Retry-After al llegar', function () {
    expect(guard.canActivate(contexto('203.0.113.2'))).toBe(true);
    registro.registrar('203.0.113.2');
    registro.registrar('203.0.113.2');
    const encabezados: Record<string, string> = {};

    expect(function () {
      guard.canActivate(contexto('203.0.113.2', encabezados));
    }).toThrow(ThrottlerException);
    expect(Number(encabezados['Retry-After'])).toBeGreaterThan(800);
    expect(guard.canActivate(contexto('203.0.113.3'))).toBe(true);
  });
});
