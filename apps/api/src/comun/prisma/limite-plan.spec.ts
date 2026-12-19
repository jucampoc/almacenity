import { resolverExcepcion } from '../filtros/filtro-excepciones';
import { CODIGO_LIMITE_PLAN, limitePlanDeError, MENSAJES_LIMITE_PLAN } from './limite-plan';

describe('límites del plan', function () {
  it.each(['usuarios', 'productos_activos', 'almacenamiento'] as const)(
    'el rechazo de la base por %s responde 409 con un código estable y sin detalles',
    function (recurso) {
      const resuelta = resolverExcepcion(
        new Error(`Invalid invocation: limite_del_plan_${recurso} en la tabla x`),
      );
      expect(resuelta).toEqual({
        estado: 409,
        cuerpo: {
          statusCode: 409,
          message: MENSAJES_LIMITE_PLAN[recurso],
          error: 'Conflict',
          codigo: CODIGO_LIMITE_PLAN,
          recurso,
        },
        inesperada: false,
      });
    },
  );

  it('no confunde otros errores', function () {
    expect(limitePlanDeError(new Error('limite_del_plan_otro'))).toBeNull();
    expect(limitePlanDeError('limite_del_plan_usuarios')).toBeNull();
    expect(resolverExcepcion(new Error('otro fallo')).estado).toBe(500);
  });
});
