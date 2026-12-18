import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { hashSync } from 'bcryptjs';
import type { AlertasService } from '../../comun/alertas/alertas.service';
import { verificarContrasenaCuenta } from '../contrasenas/contrasena-cuenta';
import type { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import type { Transaccion } from '../seguridad.repository';
import { CambioContrasenaService } from './cambio-contrasena.service';
import type { CuentasRepository } from './cuentas.repository';
import {
  MENSAJE_CONTRASENA_ACTUAL_INCORRECTA,
  MENSAJE_CONTRASENA_CAMBIO_SIMULTANEO,
  MENSAJE_CONTRASENA_SIN_CAMBIO,
} from './mensajes-cuentas';
import { TareasCuentasService } from './tareas-cuentas';

const TX = {
  $queryRaw: function () {
    return Promise.resolve([{ correo: 'ana@bodega.test' }, { correo: 'respaldo@bodega.test' }]);
  },
} as unknown as Transaccion;
const ACTUAL = 'clave-actual-1';
const NUEVA = 'clave-nueva-2';
const HASH = hashSync(ACTUAL, 4);

describe('CambioContrasenaService (D253)', function () {
  const repositorio = {
    hashDeCuentaActiva: jest.fn(),
    enEmpresa: jest.fn(),
    bloquearConHash: jest.fn(),
    fijarContrasena: jest.fn(),
    quitarVinculoGoogle: jest.fn(),
  };
  const envio = { avisar: jest.fn() };
  const alertas = { emitirAgrupada: jest.fn() };
  let tareas: TareasCuentasService;
  let servicio: CambioContrasenaService;

  function cambiar(contrasenaActual = ACTUAL, contrasenaNueva = NUEVA) {
    return servicio.cambiar(9, 4, { contrasenaActual, contrasenaNueva });
  }

  beforeEach(function () {
    jest.resetAllMocks();
    repositorio.hashDeCuentaActiva.mockResolvedValue(HASH);
    repositorio.bloquearConHash.mockResolvedValue(true);
    repositorio.enEmpresa.mockImplementation(function (
      _empresa: number,
      operacion: (tx: Transaccion) => Promise<unknown>,
    ) {
      return operacion(TX);
    });
    tareas = new TareasCuentasService(alertas as unknown as AlertasService);
    servicio = new CambioContrasenaService(
      repositorio as unknown as CuentasRepository,
      envio as unknown as EnvioEnlacesService,
      tareas,
    );
  });

  it.each([
    [true, 'contrasena_cambiada_sin_google'],
    [false, 'contrasena_cambiada'],
  ])(
    'con la cuenta bloqueada guarda solo el hash Argon2id, quita Google (había: %s) y avisa %s',
    async function (habia, aviso) {
      repositorio.quitarVinculoGoogle.mockResolvedValue(habia);

      await cambiar();
      await tareas.esperar();

      expect(repositorio.bloquearConHash).toHaveBeenCalledWith(TX, 4, 9, HASH);
      const [tx, empresaId, usuarioId, guardado] = repositorio.fijarContrasena.mock.calls[0] as [
        Transaccion,
        number,
        number,
        string,
      ];
      expect([tx, empresaId, usuarioId]).toEqual([TX, 4, 9]);
      expect(guardado.startsWith('$argon2id$')).toBe(true);
      await expect(verificarContrasenaCuenta(NUEVA, guardado)).resolves.toMatchObject({
        valida: true,
      });
      expect(repositorio.quitarVinculoGoogle).toHaveBeenCalledWith(TX, 4, 9);
      expect(envio.avisar.mock.calls).toEqual([
        [aviso, 'ana@bodega.test'],
        [aviso, 'respaldo@bodega.test'],
      ]);
    },
  );

  it.each([
    ['otra-clave', NUEVA, MENSAJE_CONTRASENA_ACTUAL_INCORRECTA],
    [ACTUAL, ACTUAL, MENSAJE_CONTRASENA_SIN_CAMBIO],
  ])('con %s → %s responde 400 y no abre la transacción', async function (actual, nueva, mensaje) {
    await expect(cambiar(actual, nueva)).rejects.toThrow(new BadRequestException(mensaje));
    expect(repositorio.enEmpresa).not.toHaveBeenCalled();
    expect(envio.avisar).not.toHaveBeenCalled();
  });

  it('una cuenta inexistente o inactiva recibe 401', async function () {
    repositorio.hashDeCuentaActiva.mockResolvedValue(null);

    await expect(cambiar()).rejects.toThrow(UnauthorizedException);
    expect(repositorio.enEmpresa).not.toHaveBeenCalled();
  });

  it('si la contraseña cambió mientras se comprobaba, responde 409 sin tocar Google ni avisar', async function () {
    repositorio.bloquearConHash.mockResolvedValue(false);

    await expect(cambiar()).rejects.toThrow(
      new ConflictException(MENSAJE_CONTRASENA_CAMBIO_SIMULTANEO),
    );
    expect(repositorio.fijarContrasena).not.toHaveBeenCalled();
    expect(repositorio.quitarVinculoGoogle).not.toHaveBeenCalled();
    expect(envio.avisar).not.toHaveBeenCalled();
  });

  it('si la transacción falla no avisa', async function () {
    repositorio.quitarVinculoGoogle.mockRejectedValue(new Error('falló la base'));

    await expect(cambiar()).rejects.toThrow('falló la base');
    await tareas.esperar();
    expect(envio.avisar).not.toHaveBeenCalled();
  });

  it('si el aviso falla, el cambio se conserva y sale la alerta agrupada', async function () {
    envio.avisar.mockRejectedValue(new Error('proveedor caído'));

    await expect(cambiar()).resolves.toBeUndefined();
    await tareas.esperar();
    expect(alertas.emitirAgrupada).toHaveBeenCalledWith('tarea_cuentas_fallida', {
      tarea: 'aviso contrasena_cambiada',
      causa: expect.any(String) as string,
    });
  });
});
