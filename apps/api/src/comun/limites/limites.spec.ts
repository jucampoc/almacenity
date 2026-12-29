import { Controller, Post, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ThrottlerOptions } from '@nestjs/throttler';
import { mensajeDemasiadosIntentos } from './guard-limites';
import {
  crearOpcionesLimites,
  LIMITE_GENERAL,
  LIMITE_PUBLICO,
  LimitePublico,
  UN_MINUTO_MS,
} from './limites';

@Controller()
class ControladorPrueba {
  @Post('una')
  una(this: void) {
    return 'una';
  }

  @Post('otra')
  sinLimite(this: void) {
    return 'sin';
  }

  @LimitePublico()
  @Post('catalogo')
  publico(this: void) {
    return 'publico';
  }
}

function contexto(manejador: () => string): ExecutionContext {
  return {
    getHandler: function () {
      return manejador;
    },
    getClass: function () {
      return ControladorPrueba;
    },
  } as unknown as ExecutionContext;
}

function limites(variables: Record<string, string> = {}): ThrottlerOptions[] {
  const opciones = crearOpcionesLimites(new ConfigService(variables));
  return Array.isArray(opciones) ? opciones : opciones.throttlers;
}

function buscar(nombre: string, variables: Record<string, string> = {}): ThrottlerOptions {
  return limites(variables).find(function (limite) {
    return limite.name === nombre;
  }) as ThrottlerOptions;
}

describe('crearOpcionesLimites', function () {
  it('usa los límites por defecto: 1000/min por IP y 120/min en rutas públicas', function () {
    expect(
      limites().map(function (limite) {
        return [limite.name, limite.limit, limite.ttl];
      }),
    ).toEqual([
      [LIMITE_GENERAL, 1000, UN_MINUTO_MS],
      [LIMITE_PUBLICO, 120, UN_MINUTO_MS],
    ]);
  });

  it('lee los límites de las variables de entorno', function () {
    expect(
      limites({
        LIMITE_PETICIONES_POR_MINUTO: '2000',
        LIMITE_PUBLICO_POR_MINUTO: '60',
      }).map(function (limite) {
        return limite.limit;
      }),
    ).toEqual([2000, 60]);
  });

  it.each(['0', '-1', 'mil', '1.5'])('no admite %j: antes desactivaba el límite', function (valor) {
    expect(function () {
      limites({ LIMITE_PETICIONES_POR_MINUTO: valor });
    }).toThrow('LIMITE_PETICIONES_POR_MINUTO');
  });

  it('el límite general aplica a todas las rutas', function () {
    expect(buscar(LIMITE_GENERAL).skipIf).toBeUndefined();
  });

  it('el límite público solo aplica a las rutas con @LimitePublico y cuenta por IP entre ellas', function () {
    const publico = buscar(LIMITE_PUBLICO);

    expect(publico.skipIf?.(contexto(ControladorPrueba.prototype.publico))).toBe(false);
    expect(publico.skipIf?.(contexto(ControladorPrueba.prototype.sinLimite))).toBe(true);
    expect(
      publico.generateKey?.(
        contexto(ControladorPrueba.prototype.publico),
        '203.0.113.1',
        'publico',
      ),
    ).toBe('publico|203.0.113.1');
  });

  it('el límite general cuenta por IP en todas las rutas a la vez', function () {
    const generar = buscar(LIMITE_GENERAL).generateKey;

    expect(generar?.(contexto(ControladorPrueba.prototype.una), '203.0.113.1', 'general')).toBe(
      generar?.(contexto(ControladorPrueba.prototype.sinLimite), '203.0.113.1', 'general'),
    );
  });
});

describe('mensajeDemasiadosIntentos', function () {
  it.each([
    [42, 'Demasiados intentos. Intenta de nuevo en 42 segundos.'],
    [1, 'Demasiados intentos. Intenta de nuevo en 1 segundo.'],
  ])('con %d segundos', function (segundos: number, esperado: string) {
    expect(mensajeDemasiadosIntentos(segundos)).toBe(esperado);
  });
});
