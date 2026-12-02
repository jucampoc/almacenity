import { ServiceUnavailableException } from '@nestjs/common';
import {
  ErrorVerificacionNoDisponible,
  MENSAJE_VERIFICACION_NO_DISPONIBLE,
  type ConsumoVerificacionCorreoService,
} from './consumo-verificacion-correo.service';
import { VerificacionCorreoService } from './verificacion-correo.service';

function preparar(resultado: { verificado: boolean } | Error) {
  const consumo = {
    consumir: function () {
      return resultado instanceof Error ? Promise.reject(resultado) : Promise.resolve(resultado);
    },
  } as unknown as ConsumoVerificacionCorreoService;
  return new VerificacionCorreoService(consumo);
}

describe('VerificacionCorreoService', function () {
  it.each([true, false])('devuelve el resultado genérico verificado=%p', async function (valor) {
    await expect(preparar({ verificado: valor }).verificar('x')).resolves.toEqual({
      verificado: valor,
    });
  });

  it.each([new ErrorVerificacionNoDisponible(), new Error('postgresql://u:clave@h/b')])(
    'un fallo de disponibilidad responde 503 con un mensaje fijo, distinto del token inválido',
    async function (error) {
      const resultado = await preparar(error)
        .verificar('x')
        .catch(function (excepcion: unknown) {
          return excepcion;
        });

      expect(resultado).toBeInstanceOf(ServiceUnavailableException);
      expect(JSON.stringify((resultado as ServiceUnavailableException).getResponse())).not.toMatch(
        /postgresql|clave/,
      );
      expect((resultado as ServiceUnavailableException).message).toBe(
        MENSAJE_VERIFICACION_NO_DISPONIBLE,
      );
    },
  );
});
