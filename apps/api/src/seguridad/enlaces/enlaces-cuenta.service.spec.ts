import {
  calcularHashToken,
  generarTokenVerificacion,
} from '../../plataforma/verificacion-correo/token-verificacion';
import type { Transaccion } from '../seguridad.repository';
import type {
  CuentaBloqueada,
  EnlaceBloqueado,
  EnlacesCuentaRepository,
} from './enlaces-cuenta.repository';
import { EnlaceNoEmitido, EnlacesCuentaService } from './enlaces-cuenta.service';

const TX = {} as Transaccion;
const VENCE = new Date('2027-01-01T00:00:00Z');

function cuenta(cambios: Partial<CuentaBloqueada> = {}): CuentaBloqueada {
  return {
    id: 7,
    correo: ' Ana@Bodega.co ',
    correoVerificadoEn: null,
    activo: false,
    activadaEn: null,
    ...cambios,
  };
}

const ACTIVADA = new Date('2026-11-01T00:00:00Z');

function activa(cambios: Partial<CuentaBloqueada> = {}): CuentaBloqueada {
  return cuenta({ activo: true, activadaEn: ACTIVADA, ...cambios });
}

function enlace(cambios: Partial<EnlaceBloqueado> = {}): EnlaceBloqueado {
  return {
    id: 3,
    usuarioId: 7,
    proposito: 'invitacion_empleado',
    correo: 'ana@bodega.co',
    usadoEn: null,
    invalidadoEn: null,
    vencido: false,
    ...cambios,
  };
}

function repositorio(
  datos: {
    cuenta?: CuentaBloqueada | null;
    enlace?: EnlaceBloqueado | null;
    correoEnUso?: boolean;
    activada?: boolean;
  } = {},
) {
  const simulado = {
    enTransaccion: jest.fn(function (tx: Transaccion | undefined, operacion) {
      return (operacion as (tx: Transaccion) => Promise<unknown>)(tx ?? TX);
    }),
    bloquearCuenta: jest
      .fn()
      .mockResolvedValue(
        datos.cuenta === undefined ? (datos.activada ? activa() : cuenta()) : datos.cuenta,
      ),
    correoEnUso: jest.fn().mockResolvedValue(datos.correoEnUso ?? false),
    invalidarPendientes: jest.fn().mockResolvedValue(undefined),
    insertar: jest.fn().mockResolvedValue({ venceEn: VENCE }),
    bloquearPorHash: jest
      .fn()
      .mockResolvedValue(datos.enlace === undefined ? enlace() : datos.enlace),
    marcarUsado: jest.fn().mockResolvedValue(undefined),
    marcarInvalidado: jest.fn().mockResolvedValue(undefined),
    verificarCorreo: jest.fn().mockResolvedValue(undefined),
    cambiarCorreoVerificado: jest.fn().mockResolvedValue(undefined),
  };
  return {
    simulado,
    servicio: new EnlacesCuentaService(simulado as unknown as EnlacesCuentaRepository),
  };
}

async function motivoDe(promesa: Promise<unknown>): Promise<string | undefined> {
  try {
    await promesa;
    return undefined;
  } catch (error) {
    return (error as EnlaceNoEmitido).motivo;
  }
}

describe('EnlacesCuentaService (emisión)', function () {
  it('invalida el enlace pendiente del mismo propósito y guarda solo el hash del token', async function () {
    const { simulado, servicio } = repositorio();
    const emitido = await servicio.emitir({
      empresaId: 2,
      usuarioId: 7,
      proposito: 'invitacion_empleado',
    });
    expect(emitido).toEqual({
      token: expect.any(String) as string,
      correo: 'ana@bodega.co',
      venceEn: VENCE,
    });
    expect(emitido.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(simulado.invalidarPendientes).toHaveBeenCalledWith(TX, 2, 7, 'invitacion_empleado');
    expect(simulado.invalidarPendientes.mock.invocationCallOrder[0]).toBeLessThan(
      simulado.insertar.mock.invocationCallOrder[0],
    );
    const guardado = (simulado.insertar.mock.calls[0] as unknown[])[1] as Record<string, unknown>;
    expect(guardado).toEqual({
      empresaId: 2,
      usuarioId: 7,
      proposito: 'invitacion_empleado',
      correo: 'ana@bodega.co',
      tokenHash: calcularHashToken(emitido.token),
    });
    expect(JSON.stringify(guardado)).not.toContain(emitido.token);
  });

  it('cada emisión genera un token distinto', async function () {
    const { servicio } = repositorio();
    const solicitud = { empresaId: 2, usuarioId: 7, proposito: 'invitacion_empleado' as const };
    const primero = await servicio.emitir(solicitud);
    const segundo = await servicio.emitir(solicitud);
    expect(primero.token).not.toBe(segundo.token);
  });

  it('usa la transacción del llamador si la recibe', async function () {
    const { simulado, servicio } = repositorio();
    const propia = { propia: true } as unknown as Transaccion;
    await servicio.emitir(
      { empresaId: 2, usuarioId: 7, proposito: 'invitacion_primer_administrador' },
      propia,
    );
    expect(simulado.enTransaccion.mock.calls[0][0]).toBe(propia);
    expect(simulado.bloquearCuenta).toHaveBeenCalledWith(propia, 2, 7);
  });

  it.each([
    ['cuenta_inexistente', { cuenta: null }, 'invitacion_empleado'],
    ['sin_correo', { cuenta: cuenta({ correo: null }) }, 'invitacion_empleado'],
    ['correo_invalido', { cuenta: cuenta({ correo: 'sin arroba' }) }, 'invitacion_empleado'],
    ['correo_sin_verificar', { activada: true }, 'restablecimiento_contrasena'],
    ['cuenta_activada', { activada: true }, 'invitacion_empleado'],
    ['cuenta_no_activa', {}, 'restablecimiento_contrasena'],
    ['cuenta_no_activa', {}, 'migracion_cuenta'],
    ['cuenta_no_activa', { cuenta: activa({ activo: false }) }, 'migracion_cuenta'],
    ['sin_correo', { cuenta: activa({ correo: null }) }, 'migracion_cuenta'],
    ['correo_verificado', { cuenta: activa({ correoVerificadoEn: ACTIVADA }) }, 'migracion_cuenta'],
    ['cuenta_no_activa', { cuenta: activa({ activo: false }) }, 'cambio_correo'],
  ] as const)('no emite (%s) ni invalida el pendiente', async function (motivo, datos, proposito) {
    const { simulado, servicio } = repositorio(datos);
    expect(await motivoDe(servicio.emitir({ empresaId: 2, usuarioId: 7, proposito }))).toBe(motivo);
    expect(simulado.invalidarPendientes).not.toHaveBeenCalled();
    expect(simulado.insertar).not.toHaveBeenCalled();
  });

  it('el restablecimiento se envía solo al correo verificado de la cuenta', async function () {
    const { simulado, servicio } = repositorio({
      cuenta: activa({ correoVerificadoEn: new Date() }),
    });
    const emitido = await servicio.emitir({
      empresaId: 2,
      usuarioId: 7,
      proposito: 'restablecimiento_contrasena',
      correoNuevo: 'otro@bodega.co',
    });
    expect(emitido.correo).toBe('ana@bodega.co');
    expect(simulado.insertar).toHaveBeenCalledTimes(1);
  });

  it('el cambio de correo se liga al correo nuevo normalizado sin cambiar el vigente', async function () {
    const { simulado, servicio } = repositorio({ activada: true });
    const emitido = await servicio.emitir({
      empresaId: 2,
      usuarioId: 7,
      proposito: 'cambio_correo',
      correoNuevo: '  Nuevo@Bodega.CO ',
    });
    expect(emitido.correo).toBe('nuevo@bodega.co');
    expect(simulado.correoEnUso).toHaveBeenCalledWith(TX, 2, 'nuevo@bodega.co', 7);
    expect(simulado.cambiarCorreoVerificado).not.toHaveBeenCalled();
  });

  it.each([
    ['correo_invalido', undefined, false],
    ['correo_invalido', 'nuevo', false],
    ['correo_sin_cambio', 'ANA@bodega.co', false],
    ['correo_en_uso', 'nuevo@bodega.co', true],
  ] as const)(
    'no emite el cambio de correo (%s, %j)',
    async function (motivo, correoNuevo, correoEnUso) {
      const { simulado, servicio } = repositorio({ correoEnUso, activada: true });
      expect(
        await motivoDe(
          servicio.emitir({ empresaId: 2, usuarioId: 7, proposito: 'cambio_correo', correoNuevo }),
        ),
      ).toBe(motivo);
      expect(simulado.insertar).not.toHaveBeenCalled();
    },
  );
});

describe('EnlacesCuentaService (consumo)', function () {
  const token = generarTokenVerificacion();

  it.each(['', 'corto', `${token}x`, 'a'.repeat(42) + '!'])(
    'un token con formato inválido (%j) no consulta la base',
    async function (invalido) {
      const { simulado, servicio } = repositorio();
      expect(
        await servicio.consumir({
          empresaId: 2,
          proposito: 'invitacion_empleado',
          token: invalido,
        }),
      ).toBeNull();
      expect(simulado.enTransaccion).not.toHaveBeenCalled();
    },
  );

  it('busca por el hash en la empresa pedida', async function () {
    const { simulado, servicio } = repositorio();
    await servicio.consumir({ empresaId: 5, proposito: 'invitacion_empleado', token });
    expect(simulado.bloquearPorHash).toHaveBeenCalledWith(TX, 5, calcularHashToken(token));
  });

  it.each([
    ['inexistente', null],
    ['de otro propósito', enlace({ proposito: 'restablecimiento_contrasena' })],
    ['ya usado', enlace({ usadoEn: new Date() })],
    ['reemplazado', enlace({ invalidadoEn: new Date() })],
  ])('un enlace %s no sirve y no cambia nada', async function (_caso, encontrado) {
    const { simulado, servicio } = repositorio({ enlace: encontrado });
    expect(
      await servicio.consumir({ empresaId: 2, proposito: 'invitacion_empleado', token }),
    ).toBeNull();
    expect(simulado.marcarUsado).not.toHaveBeenCalled();
    expect(simulado.marcarInvalidado).not.toHaveBeenCalled();
    expect(simulado.verificarCorreo).not.toHaveBeenCalled();
  });

  it('un enlace vencido queda invalidado y no verifica nada', async function () {
    const { simulado, servicio } = repositorio({ enlace: enlace({ vencido: true }) });
    expect(
      await servicio.consumir({ empresaId: 2, proposito: 'invitacion_empleado', token }),
    ).toBeNull();
    expect(simulado.marcarInvalidado).toHaveBeenCalledWith(TX, 3);
    expect(simulado.marcarUsado).not.toHaveBeenCalled();
    expect(simulado.verificarCorreo).not.toHaveBeenCalled();
  });

  it.each(['invitacion_primer_administrador', 'invitacion_empleado'] as const)(
    'aceptar la invitación (%s) verifica el correo y marca el enlace como usado',
    async function (proposito) {
      const { simulado, servicio } = repositorio({ enlace: enlace({ proposito }) });
      expect(await servicio.consumir({ empresaId: 2, proposito, token })).toEqual({
        usuarioId: 7,
        proposito,
        correo: 'ana@bodega.co',
      });
      expect(simulado.verificarCorreo).toHaveBeenCalledWith(TX, 2, 7);
      expect(simulado.marcarUsado).toHaveBeenCalledWith(TX, 3);
    },
  );

  it('si el correo de la cuenta cambió desde la emisión, el enlace se invalida', async function () {
    const { simulado, servicio } = repositorio({ cuenta: cuenta({ correo: 'otra@bodega.co' }) });
    expect(
      await servicio.consumir({ empresaId: 2, proposito: 'invitacion_empleado', token }),
    ).toBeNull();
    expect(simulado.marcarInvalidado).toHaveBeenCalledWith(TX, 3);
    expect(simulado.verificarCorreo).not.toHaveBeenCalled();
  });

  it('el restablecimiento exige que el correo siga verificado', async function () {
    const reset = enlace({ proposito: 'restablecimiento_contrasena' });
    const sinVerificar = repositorio({ enlace: reset, activada: true });
    expect(
      await sinVerificar.servicio.consumir({
        empresaId: 2,
        proposito: 'restablecimiento_contrasena',
        token,
      }),
    ).toBeNull();
    expect(sinVerificar.simulado.marcarInvalidado).toHaveBeenCalled();
    const verificado = repositorio({
      enlace: reset,
      cuenta: activa({ correoVerificadoEn: new Date() }),
    });
    expect(
      await verificado.servicio.consumir({
        empresaId: 2,
        proposito: 'restablecimiento_contrasena',
        token,
      }),
    ).toEqual({ usuarioId: 7, proposito: 'restablecimiento_contrasena', correo: 'ana@bodega.co' });
    expect(verificado.simulado.marcarUsado).toHaveBeenCalled();
    expect(verificado.simulado.verificarCorreo).not.toHaveBeenCalled();
  });

  it('verificar un cambio de correo cambia el correo de la cuenta y lo deja verificado', async function () {
    const { simulado, servicio } = repositorio({
      enlace: enlace({ proposito: 'cambio_correo', correo: 'nuevo@bodega.co' }),
      activada: true,
    });
    expect(await servicio.consumir({ empresaId: 2, proposito: 'cambio_correo', token })).toEqual({
      usuarioId: 7,
      proposito: 'cambio_correo',
      correo: 'nuevo@bodega.co',
    });
    expect(simulado.cambiarCorreoVerificado).toHaveBeenCalledWith(TX, 2, 7, 'nuevo@bodega.co');
    expect(simulado.marcarUsado).toHaveBeenCalled();
  });

  it('si el correo nuevo ya lo usa otra cuenta, el cambio no se aplica y el enlace se invalida', async function () {
    const { simulado, servicio } = repositorio({
      enlace: enlace({ proposito: 'cambio_correo', correo: 'nuevo@bodega.co' }),
      correoEnUso: true,
      activada: true,
    });
    expect(await servicio.consumir({ empresaId: 2, proposito: 'cambio_correo', token })).toBeNull();
    expect(simulado.cambiarCorreoVerificado).not.toHaveBeenCalled();
    expect(simulado.marcarInvalidado).toHaveBeenCalled();
  });

  it.each([
    ['verifica el correo de una cuenta activa', activa(), true],
    ['no repite una verificación', activa({ correoVerificadoEn: ACTIVADA }), false],
    ['no reactiva una cuenta desactivada', activa({ activo: false }), false],
    ['no sirve si el correo cambió', activa({ correo: 'otra@bodega.co' }), false],
  ])('la invitación de migración %s (D147)', async function (_caso, actual, sirve) {
    const { simulado, servicio } = repositorio({
      enlace: enlace({ proposito: 'migracion_cuenta' }),
      cuenta: actual,
    });
    const consumido = await servicio.consumir({
      empresaId: 2,
      proposito: 'migracion_cuenta',
      token,
    });
    expect(consumido !== null).toBe(sirve);
    expect(simulado.verificarCorreo).toHaveBeenCalledTimes(sirve ? 1 : 0);
    expect(simulado.cambiarCorreoVerificado).not.toHaveBeenCalled();
  });

  it('una invitación sobre una cuenta ya activada se invalida sin verificar nada', async function () {
    const { simulado, servicio } = repositorio({ activada: true });
    expect(
      await servicio.consumir({ empresaId: 2, proposito: 'invitacion_empleado', token }),
    ).toBeNull();
    expect(simulado.marcarInvalidado).toHaveBeenCalledWith(TX, 3);
    expect(simulado.verificarCorreo).not.toHaveBeenCalled();
  });

  it('acepta una lista de propósitos y rechaza los que no están en ella', async function () {
    const primer = repositorio({
      enlace: enlace({ proposito: 'invitacion_primer_administrador' }),
    });
    expect(
      await primer.servicio.consumir({
        empresaId: 2,
        proposito: ['invitacion_primer_administrador', 'invitacion_empleado'],
        token,
      }),
    ).toMatchObject({ proposito: 'invitacion_primer_administrador' });
    const otro = repositorio({ enlace: enlace({ proposito: 'cambio_correo' }), activada: true });
    expect(
      await otro.servicio.consumir({
        empresaId: 2,
        proposito: ['invitacion_primer_administrador', 'invitacion_empleado'],
        token,
      }),
    ).toBeNull();
    expect(otro.simulado.marcarUsado).not.toHaveBeenCalled();
  });
});
