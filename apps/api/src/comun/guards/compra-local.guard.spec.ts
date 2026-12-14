import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CompraLocalGuard, MENSAJE_COMPRA_SOLO_CENTRAL } from './compra-local.guard';

function contexto(solicitud: object): ExecutionContext {
  return {
    switchToHttp: function () {
      return {
        getRequest: function () {
          return solicitud;
        },
      };
    },
  } as unknown as ExecutionContext;
}

describe('CompraLocalGuard (D169)', function () {
  it('sin dominio central permite el flujo heredado', function () {
    expect(new CompraLocalGuard(new ConfigService({})).canActivate(contexto({}))).toBe(true);
  });

  it('con dominio central solo pasa una sesión central', function () {
    const guard = new CompraLocalGuard(
      new ConfigService({ CENTRAL_ORIGEN: 'https://app.ejemplo.test' }),
    );
    expect(guard.canActivate(contexto({ sesionCuenta: { id: 1 } }))).toBe(true);
    expect(function () {
      guard.canActivate(contexto({}));
    }).toThrow(new ForbiddenException(MENSAJE_COMPRA_SOLO_CENTRAL));
  });
});
