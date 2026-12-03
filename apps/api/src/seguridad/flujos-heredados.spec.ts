import { Reflector } from '@nestjs/core';
import {
  CLAVE_FLUJO_HEREDADO,
  type FlujoHeredadoNoConforme,
} from '../comun/decoradores/flujo-heredado.decorator';
import { SeguridadController } from './seguridad.controller';

describe('flujos heredados de credenciales', function () {
  const reflector = new Reflector();

  function marca(metodo: keyof SeguridadController): FlujoHeredadoNoConforme | undefined {
    const manejador = Object.getOwnPropertyDescriptor(SeguridadController.prototype, metodo)
      ?.value as () => void;
    return reflector.get<FlujoHeredadoNoConforme>(CLAVE_FLUJO_HEREDADO, manejador);
  }

  it.each([
    ['crearUsuario', ['D100']],
    ['actualizarUsuario', ['D117', 'D123', 'D156']],
    ['restablecerContrasena', ['D101', 'D156']],
  ] as const)('%s está marcado como heredado y no conforme', function (metodo, incumple) {
    expect(marca(metodo)?.incumple).toEqual(incumple);
  });

  it.each(['obtenerPerfil', 'actualizarPerfil', 'cambiarContrasena', 'listarUsuarios'] as const)(
    '%s no está marcado',
    function (metodo) {
      expect(marca(metodo)).toBeUndefined();
    },
  );
});
