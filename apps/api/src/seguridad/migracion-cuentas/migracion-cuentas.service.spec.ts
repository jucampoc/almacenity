import { ServiceUnavailableException } from '@nestjs/common';
import type { CentralCuentasService } from '../cuentas/central-cuentas.service';
import type { TextosLegalesService } from '../cuentas/textos-legales';
import { EnlaceNoEmitido, type EnlacesCuentaService } from '../enlaces/enlaces-cuenta.service';
import type { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import {
  DemasiadosIntentosEnlace,
  type LimitesEnlacesService,
} from '../enlaces/limites-enlaces.service';
import type { Transaccion } from '../seguridad.repository';
import type { MigracionCuentasRepository } from './migracion-cuentas.repository';
import {
  MENSAJE_CENTRAL_SIN_CONFIGURAR,
  MENSAJE_CORREO_SIN_CONFIGURAR,
  MENSAJE_EMPRESA_NO_MIGRABLE,
  MENSAJE_EMPRESA_SUSPENDIDA,
  MENSAJE_ORIGEN_DATOS,
  MENSAJE_SIN_MIGRACION,
  MENSAJE_TEXTOS_SIN_CONFIGURAR,
  MigracionCuentasService,
} from './migracion-cuentas.service';
import type { CuentaPorMigrar } from './reglas-migracion-cuentas';

const TX = {} as Transaccion;
const EN_CURSO = { id: 5, estado: 'en_curso', iniciadaEn: new Date() };

function cuenta(id: number, cambios: Partial<CuentaPorMigrar> = {}): CuentaPorMigrar {
  return {
    id,
    correo: `Cuenta${id}@Bodega.test`,
    verificada: false,
    activo: true,
    activada: true,
    clienteId: null,
    conAceptaciones: false,
    invitacionVigente: false,
    ...cambios,
  };
}

describe('MigracionCuentasService', function () {
  const repositorio = {
    enEmpresa: jest.fn(),
    empresa: jest.fn(),
    bloquearEmpresa: jest.fn(),
    ultima: jest.fn(),
    crear: jest.fn(),
    cuentas: jest.fn(),
    invalidarInvitacion: jest.fn(),
  };
  const enlaces = { emitir: jest.fn() };
  const envio = { disponible: jest.fn(), exigirSinPausa: jest.fn(), enviar: jest.fn() };
  const limites = { registrarCapacidad: jest.fn() };
  const central = { disponible: jest.fn(), baseEnlace: jest.fn() };
  const textos: { textos: unknown } = { textos: [] };
  let servicio: MigracionCuentasService;

  beforeEach(function () {
    jest.resetAllMocks();
    textos.textos = [];
    repositorio.enEmpresa.mockImplementation(function (
      _empresa: number,
      operacion: (tx: Transaccion) => Promise<unknown>,
    ) {
      return operacion(TX);
    });
    repositorio.empresa.mockResolvedValue({ id: 4, codigo: 'bodega', operativa: true });
    repositorio.ultima.mockResolvedValue(EN_CURSO);
    repositorio.cuentas.mockResolvedValue([cuenta(1), cuenta(2)]);
    enlaces.emitir.mockResolvedValue({ token: 't', correo: 'c@b.test', venceEn: new Date() });
    envio.disponible.mockReturnValue(true);
    central.disponible.mockReturnValue(true);
    central.baseEnlace.mockReturnValue('https://app.test/activar-cuenta?empresa=bodega');
    servicio = new MigracionCuentasService(
      repositorio as unknown as MigracionCuentasRepository,
      enlaces as unknown as EnlacesCuentaService,
      envio as unknown as EnvioEnlacesService,
      limites as unknown as LimitesEnlacesService,
      central as unknown as CentralCuentasService,
      textos as unknown as TextosLegalesService,
    );
  });

  it('preparar exige una copia o datos ficticios, pero no ambos (D214)', async function () {
    for (const origen of [
      { datosFicticios: false, copiaReferencia: null },
      { datosFicticios: false, copiaReferencia: '  ' },
      { datosFicticios: true, copiaReferencia: 'copia' },
    ]) {
      await expect(servicio.preparar('bodega', origen)).rejects.toThrow(MENSAJE_ORIGEN_DATOS);
    }
    expect(repositorio.crear).not.toHaveBeenCalled();
  });

  it.each([
    [
      MENSAJE_EMPRESA_NO_MIGRABLE,
      function () {
        repositorio.empresa.mockResolvedValue(null);
      },
    ],
    [
      MENSAJE_EMPRESA_SUSPENDIDA,
      function () {
        repositorio.empresa.mockResolvedValue({ id: 4, codigo: 'bodega', operativa: false });
      },
    ],
    [
      MENSAJE_CENTRAL_SIN_CONFIGURAR,
      function () {
        central.disponible.mockReturnValue(false);
      },
    ],
    [
      MENSAJE_TEXTOS_SIN_CONFIGURAR,
      function () {
        textos.textos = null;
      },
    ],
    [
      MENSAJE_CORREO_SIN_CONFIGURAR,
      function () {
        envio.disponible.mockReturnValue(false);
      },
    ],
    [
      'En pausa',
      function () {
        envio.exigirSinPausa.mockRejectedValue(new ServiceUnavailableException('En pausa'));
      },
    ],
    [
      MENSAJE_SIN_MIGRACION,
      function () {
        repositorio.ultima.mockResolvedValue({ ...EN_CURSO, estado: 'revertida' });
      },
    ],
  ])('invitar se detiene antes de emitir: %s', async function (mensaje, preparar) {
    preparar();
    await expect(servicio.invitar('bodega')).rejects.toThrow(mensaje);
    expect(limites.registrarCapacidad).not.toHaveBeenCalled();
    expect(enlaces.emitir).not.toHaveBeenCalled();
  });

  it('solo invita a las cuentas invitables sin invitación vigente', async function () {
    repositorio.cuentas.mockResolvedValue([
      cuenta(1),
      cuenta(2, { invitacionVigente: true }),
      cuenta(3, { correo: null }),
      cuenta(4, { verificada: true }),
      cuenta(5, { activo: false }),
      cuenta(6, { correo: 'sin-arroba' }),
    ]);
    expect(await servicio.invitar(' BODEGA ')).toEqual({
      enviadas: 1,
      yaInvitadas: 1,
      restantes: 0,
      motivo: 'completo',
    });
    expect(repositorio.empresa).toHaveBeenCalledWith('bodega');
    expect(limites.registrarCapacidad).toHaveBeenCalledWith({
      proposito: 'migracion_cuenta',
      empresaId: 4,
      correo: 'cuenta1@bodega.test',
    });
    expect(enlaces.emitir).toHaveBeenCalledTimes(1);
  });

  it('una cuenta que cambió entre la consulta y la emisión se omite', async function () {
    enlaces.emitir.mockRejectedValueOnce(new EnlaceNoEmitido('correo_verificado'));
    expect(await servicio.invitar('bodega')).toMatchObject({ enviadas: 1, motivo: 'completo' });
    expect(envio.enviar).toHaveBeenCalledTimes(1);
  });

  it('al agotar la capacidad se detiene e informa lo que falta', async function () {
    limites.registrarCapacidad
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new DemasiadosIntentosEnlace(60));
    expect(await servicio.invitar('bodega')).toEqual({
      enviadas: 1,
      yaInvitadas: 0,
      restantes: 1,
      motivo: 'capacidad',
    });
  });

  it('si el envío falla anula la invitación y no sigue', async function () {
    envio.enviar.mockRejectedValueOnce(new Error('fallo'));
    expect(await servicio.invitar('bodega')).toMatchObject({
      enviadas: 0,
      restantes: 2,
      motivo: 'envio_fallido',
    });
    expect(repositorio.invalidarInvitacion).toHaveBeenCalledWith(4, 1);
    expect(enlaces.emitir).toHaveBeenCalledTimes(1);
  });
});
