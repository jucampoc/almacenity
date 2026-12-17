import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ClaseUsuario } from '@almacenity/tipos';
import { ejecutarConContexto, fijarSesionEnContexto } from '../../comun/contexto/contexto-peticion';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { EnlaceNoEmitido, type EnlacesCuentaService } from '../enlaces/enlaces-cuenta.service';
import type { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import type { LimitesEnlacesService } from '../enlaces/limites-enlaces.service';
import type { Transaccion, UsuarioConRol } from '../seguridad.repository';
import type { CentralCuentasService } from './central-cuentas.service';
import type { CuentaGestionada, CuentasRepository } from './cuentas.repository';
import { enAlcance, GestionCuentasService, type AlcanceGestion } from './gestion-cuentas.service';
import {
  MENSAJE_CUENTA_ACTIVADA,
  MENSAJE_CUENTA_INACTIVA,
  MENSAJE_CUENTA_PENDIENTE,
  MENSAJE_EMPRESA_SIN_CODIGO,
  MENSAJE_RESTABLECIMIENTO_INICIADO,
  MENSAJE_ROL_EMPLEADO_NO_COMUN,
} from './mensajes-cuentas';

const TX = { soy: 'tx' } as unknown as Transaccion;
const EMPRESA = 4;
const VENCE = new Date('2027-01-01T00:00:00Z');

function actor(clase: ClaseUsuario, permisos: string[] = []): UsuarioAutenticado {
  return {
    sub: 1,
    nombre: 'Actor',
    empresaId: EMPRESA,
    clase,
    rolAsignado: null,
    permisos: permisos as UsuarioAutenticado['permisos'],
  };
}

const ADMINISTRADOR = actor('dueno');
const TIENDA = actor('empleado', ['empleados.gestionar']);
const DESARROLLADOR = actor('desarrollador');

function gestionada(cambios: Partial<CuentaGestionada> = {}): CuentaGestionada {
  return {
    id: 9,
    clase: 'empleado',
    rolId: 30,
    activo: true,
    activadaEn: VENCE,
    correo: 'ana@bodega.test',
    verificado: true,
    administrativo: false,
    ...cambios,
  };
}

function usuarioConRol(id: number): UsuarioConRol {
  return {
    id,
    empresaId: EMPRESA,
    nombre: 'Ana',
    telefono: null,
    correo: 'ana@bodega.test',
    correoVerificadoEn: null,
    contrasenaHash: null,
    clase: 'empleado',
    rolId: 30,
    activo: false,
    versionCredencial: 1,
    codigosRecuperacionFallos: 0,
    activadaEn: null,
    creadoEn: VENCE,
    actualizadoEn: VENCE,
    rolAsignado: { id: 30, nombre: 'Empleado', clase: 'empleado' },
  };
}

describe('enAlcance', function () {
  it.each([
    ['empresa', gestionada(), true],
    ['empresa', gestionada({ clase: 'dueno' }), true],
    ['empresa', gestionada({ administrativo: true }), true],
    ['empresa', gestionada({ clase: 'cliente' }), false],
    ['empresa', gestionada({ clase: 'desarrollador', rolId: null }), false],
    ['tienda', gestionada(), true],
    ['tienda', gestionada({ administrativo: true }), false],
    ['tienda', gestionada({ clase: 'dueno' }), false],
    ['tienda', gestionada({ clase: 'cliente' }), false],
    ['tienda', gestionada({ clase: 'desarrollador', rolId: null }), false],
  ] as const)('%s sobre %j → %s', function (alcance, cuenta, esperado) {
    expect(enAlcance(cuenta, alcance)).toBe(esperado);
  });
});

describe('GestionCuentasService', function () {
  const repositorio = {
    enEmpresaActual: jest.fn(),
    rolInvitable: jest.fn(),
    rolEmpleadoPredeterminado: jest.fn(),
    correoOcupado: jest.fn(),
    telefonoOcupado: jest.fn(),
    codigoDeEmpresa: jest.fn(),
    crearPendiente: jest.fn(),
    bloquearGestionada: jest.fn(),
    invalidarPendientes: jest.fn(),
    reiniciarPendiente: jest.fn(),
    resumen: jest.fn(),
  };
  const central = { disponible: jest.fn(), baseEnlace: jest.fn() };
  const enlaces = { emitir: jest.fn() };
  const envio = { enviar: jest.fn(), exigirSinPausa: jest.fn() };
  const limites = { registrarEmision: jest.fn() };
  let servicio: GestionCuentasService;

  function enContexto<T>(operacion: () => Promise<T>): Promise<T> {
    return ejecutarConContexto(function () {
      fijarSesionEnContexto(1, EMPRESA);
      return operacion();
    });
  }

  beforeEach(function () {
    jest.resetAllMocks();
    repositorio.enEmpresaActual.mockImplementation(function (
      operacion: (tx: Transaccion) => Promise<unknown>,
    ) {
      return operacion(TX);
    });
    repositorio.rolInvitable.mockResolvedValue({
      id: 31,
      clase: 'empleado',
      administrativo: false,
    });
    repositorio.rolEmpleadoPredeterminado.mockResolvedValue({
      id: 30,
      clase: 'empleado',
      administrativo: false,
    });
    repositorio.correoOcupado.mockResolvedValue(false);
    repositorio.telefonoOcupado.mockResolvedValue(false);
    repositorio.codigoDeEmpresa.mockResolvedValue('bodega');
    repositorio.crearPendiente.mockResolvedValue(usuarioConRol(9));
    repositorio.resumen.mockResolvedValue(usuarioConRol(9));
    repositorio.bloquearGestionada.mockResolvedValue(gestionada());
    central.disponible.mockReturnValue(true);
    central.baseEnlace.mockImplementation(function (ruta: string, codigo: string) {
      return `https://app.ejemplo.test${ruta}?empresa=${codigo}`;
    });
    enlaces.emitir.mockResolvedValue({
      token: 'secreto',
      correo: 'ana@bodega.test',
      venceEn: VENCE,
    });
    servicio = new GestionCuentasService(
      repositorio as unknown as CuentasRepository,
      central as unknown as CentralCuentasService,
      enlaces as unknown as EnlacesCuentaService,
      envio as unknown as EnvioEnlacesService,
      limites as unknown as LimitesEnlacesService,
    );
  });

  describe('autorización por clase (D15, D113, D156)', function () {
    it.each([
      ['empresa', DESARROLLADOR],
      ['empresa', TIENDA],
      ['tienda', DESARROLLADOR],
      ['tienda', actor('cliente')],
    ] as const)(
      'en el alcance %s rechaza a %j con 403 sin tocar nada',
      async function (alcance, quien) {
        await enContexto(async function () {
          await expect(
            servicio.invitar({ nombre: 'A', correo: 'a@b.test', rolId: 31 }, alcance, quien, 'ip'),
          ).rejects.toThrow(ForbiddenException);
          await expect(servicio.reenviar(9, undefined, alcance, quien, 'ip')).rejects.toThrow(
            ForbiddenException,
          );
          await expect(servicio.revocar(9, alcance, quien)).rejects.toThrow(ForbiddenException);
          await expect(servicio.restablecer(9, alcance, quien, 'ip')).rejects.toThrow(
            ForbiddenException,
          );
        });
        expect(repositorio.enEmpresaActual).not.toHaveBeenCalled();
        expect(limites.registrarEmision).not.toHaveBeenCalled();
      },
    );
  });

  describe('con el correo en pausa (D205)', function () {
    it.each([
      [
        'invitar',
        function () {
          return servicio.invitar(
            { nombre: 'A', correo: 'a@b.test', rolId: 31 },
            'empresa',
            ADMINISTRADOR,
            'ip',
          );
        },
      ],
      [
        'reenviar la invitación',
        function () {
          return servicio.reenviar(9, undefined, 'empresa', ADMINISTRADOR, 'ip');
        },
      ],
      [
        'restablecer',
        function () {
          return servicio.restablecer(9, 'empresa', ADMINISTRADOR, 'ip');
        },
      ],
    ] as const)('%s no crea ni invalida nada y no gasta límites', async function (_caso, pedir) {
      envio.exigirSinPausa.mockRejectedValue(new Error('en pausa'));
      await expect(enContexto<unknown>(pedir)).rejects.toThrow('en pausa');
      expect(limites.registrarEmision).not.toHaveBeenCalled();
      expect(repositorio.enEmpresaActual).not.toHaveBeenCalled();
    });
  });

  describe('invitar', function () {
    it('sin entrada central responde 503 antes de crear nada', async function () {
      central.disponible.mockReturnValue(false);
      await enContexto(async function () {
        await expect(
          servicio.invitar(
            { nombre: 'A', correo: 'a@b.test', rolId: 31 },
            'empresa',
            ADMINISTRADOR,
            'ip',
          ),
        ).rejects.toThrow(ServiceUnavailableException);
      });
      expect(repositorio.crearPendiente).not.toHaveBeenCalled();
    });

    it('el Administrador de la empresa invita con el rol elegido y el enlace va al correo', async function () {
      const respuesta = await enContexto(function () {
        return servicio.invitar(
          { nombre: ' Ana ', correo: ' Ana@Bodega.TEST ', rolId: 31 },
          'empresa',
          ADMINISTRADOR,
          '203.0.113.1',
        );
      });
      expect(limites.registrarEmision).toHaveBeenCalledWith({
        proposito: 'invitacion_empleado',
        ip: '203.0.113.1',
        empresaId: EMPRESA,
        correo: 'ana@bodega.test',
      });
      expect(repositorio.rolInvitable).toHaveBeenCalledWith(TX, 31);
      expect(repositorio.crearPendiente).toHaveBeenCalledWith(TX, {
        nombre: 'Ana',
        correo: 'ana@bodega.test',
        telefono: null,
        clase: 'empleado',
        rolId: 31,
      });
      expect(enlaces.emitir).toHaveBeenCalledWith(
        { empresaId: EMPRESA, usuarioId: 9, proposito: 'invitacion_empleado' },
        TX,
      );
      expect(envio.enviar).toHaveBeenCalledWith({
        proposito: 'invitacion_empleado',
        destinatario: 'ana@bodega.test',
        base: 'https://app.ejemplo.test/activar-cuenta?empresa=bodega',
        token: 'secreto',
        venceEn: VENCE,
      });
      expect(respuesta.venceEn).toBe(VENCE.toISOString());
      expect(respuesta.usuario).toMatchObject({ id: 9, pendienteActivacion: true });
      expect(JSON.stringify(respuesta)).not.toContain('secreto');
    });

    it('el Administrador de tienda siempre usa el rol «Empleado» e ignora cualquier rol', async function () {
      await enContexto(function () {
        return servicio.invitar(
          { nombre: 'Ana', correo: 'ana@bodega.test', rolId: 99 },
          'tienda',
          TIENDA,
          'ip',
        );
      });
      expect(repositorio.rolInvitable).not.toHaveBeenCalled();
      expect(repositorio.rolEmpleadoPredeterminado).toHaveBeenCalledWith(TX);
      expect(repositorio.crearPendiente).toHaveBeenCalledWith(
        TX,
        expect.objectContaining({ clase: 'empleado', rolId: 30 }),
      );
    });

    it('rechaza que el rol «Empleado» tenga permisos administrativos', async function () {
      repositorio.rolEmpleadoPredeterminado.mockResolvedValue({
        id: 30,
        clase: 'empleado',
        administrativo: true,
      });
      await enContexto(async function () {
        await expect(
          servicio.invitar({ nombre: 'A', correo: 'a@b.test' }, 'tienda', TIENDA, 'ip'),
        ).rejects.toThrow(new ConflictException(MENSAJE_ROL_EMPLEADO_NO_COMUN));
      });
      expect(repositorio.crearPendiente).not.toHaveBeenCalled();
    });

    it('no invita con un rol de cliente', async function () {
      repositorio.rolInvitable.mockResolvedValue({
        id: 15,
        clase: 'cliente',
        administrativo: false,
      });
      await enContexto(async function () {
        await expect(
          servicio.invitar(
            { nombre: 'A', correo: 'a@b.test', rolId: 15 },
            'empresa',
            ADMINISTRADOR,
            'ip',
          ),
        ).rejects.toThrow('Ese rol no se puede usar en una invitación');
      });
      expect(repositorio.crearPendiente).not.toHaveBeenCalled();
    });

    it('sin código de empresa responde 409 y no envía nada', async function () {
      repositorio.codigoDeEmpresa.mockResolvedValue(null);
      await enContexto(async function () {
        await expect(
          servicio.invitar(
            { nombre: 'A', correo: 'a@b.test', rolId: 31 },
            'empresa',
            ADMINISTRADOR,
            'ip',
          ),
        ).rejects.toThrow(new ConflictException(MENSAJE_EMPRESA_SIN_CODIGO));
      });
      expect(envio.enviar).not.toHaveBeenCalled();
    });

    it('un correo ya usado en la empresa responde 409', async function () {
      repositorio.correoOcupado.mockResolvedValue(true);
      await enContexto(async function () {
        await expect(
          servicio.invitar(
            { nombre: 'A', correo: 'a@b.test', rolId: 31 },
            'empresa',
            ADMINISTRADOR,
            'ip',
          ),
        ).rejects.toThrow(ConflictException);
      });
      expect(repositorio.crearPendiente).not.toHaveBeenCalled();
    });
  });

  describe('reenviar y revocar', function () {
    it('una cuenta fuera del alcance responde 404 sin revelar más', async function () {
      repositorio.bloquearGestionada.mockResolvedValue(gestionada({ administrativo: true }));
      await enContexto(async function () {
        await expect(servicio.reenviar(9, undefined, 'tienda', TIENDA, 'ip')).rejects.toThrow(
          NotFoundException,
        );
        await expect(servicio.revocar(9, 'tienda', TIENDA)).rejects.toThrow(NotFoundException);
      });
      expect(repositorio.invalidarPendientes).not.toHaveBeenCalled();
    });

    it('no reenvía ni revoca la invitación de una cuenta ya activada', async function () {
      await enContexto(async function () {
        await expect(
          servicio.reenviar(9, undefined, 'empresa', ADMINISTRADOR, 'ip'),
        ).rejects.toThrow(new ConflictException(MENSAJE_CUENTA_ACTIVADA));
        await expect(servicio.revocar(9, 'empresa', ADMINISTRADOR)).rejects.toThrow(
          new ConflictException(MENSAJE_CUENTA_ACTIVADA),
        );
      });
    });

    it('reenviar invalida las invitaciones previas, borra la contraseña y emite otra', async function () {
      repositorio.bloquearGestionada.mockResolvedValue(
        gestionada({ activadaEn: null, activo: false }),
      );
      await enContexto(function () {
        return servicio.reenviar(9, ' Nueva@Bodega.test ', 'tienda', TIENDA, 'ip');
      });
      expect(repositorio.correoOcupado).toHaveBeenCalledWith(TX, 'nueva@bodega.test', 9);
      expect(repositorio.invalidarPendientes).toHaveBeenCalledWith(TX, EMPRESA, 9, [
        'invitacion_primer_administrador',
        'invitacion_empleado',
      ]);
      expect(repositorio.reiniciarPendiente).toHaveBeenCalledWith(TX, 9, 'nueva@bodega.test');
      expect(envio.enviar).toHaveBeenCalledTimes(1);
    });

    it('revocar invalida las invitaciones y borra la contraseña sin enviar nada', async function () {
      repositorio.bloquearGestionada.mockResolvedValue(
        gestionada({ activadaEn: null, activo: false }),
      );
      await enContexto(function () {
        return servicio.revocar(9, 'empresa', ADMINISTRADOR);
      });
      expect(repositorio.invalidarPendientes).toHaveBeenCalled();
      expect(repositorio.reiniciarPendiente).toHaveBeenCalledWith(TX, 9, null);
      expect(envio.enviar).not.toHaveBeenCalled();
    });
  });

  describe('restablecer (D101, D124)', function () {
    const casos: [string, AlcanceGestion, UsuarioAutenticado][] = [
      ['empresa', 'empresa', ADMINISTRADOR],
      ['tienda', 'tienda', TIENDA],
    ];

    it.each(casos)(
      'en el alcance %s envía un enlace al correo y no devuelve ni recibe contraseñas',
      async function (_caso, alcance, quien) {
        const respuesta = await enContexto(function () {
          return servicio.restablecer(9, alcance, quien, 'ip');
        });
        expect(respuesta).toEqual({ mensaje: MENSAJE_RESTABLECIMIENTO_INICIADO });
        expect(enlaces.emitir).toHaveBeenCalledWith(
          { empresaId: EMPRESA, usuarioId: 9, proposito: 'restablecimiento_contrasena' },
          TX,
        );
        expect(envio.enviar).toHaveBeenCalledWith(
          expect.objectContaining({
            proposito: 'restablecimiento_contrasena',
            base: 'https://app.ejemplo.test/restablecer-contrasena?empresa=bodega',
          }),
        );
        expect(JSON.stringify(respuesta)).not.toContain('secreto');
      },
    );

    it('con el correo sin verificar responde lo mismo y no envía nada', async function () {
      enlaces.emitir.mockRejectedValue(new EnlaceNoEmitido('correo_sin_verificar'));
      await expect(
        enContexto(function () {
          return servicio.restablecer(9, 'empresa', ADMINISTRADOR, 'ip');
        }),
      ).resolves.toEqual({ mensaje: MENSAJE_RESTABLECIMIENTO_INICIADO });
      expect(envio.enviar).not.toHaveBeenCalled();
    });

    it('una cuenta pendiente o desactivada responde 409', async function () {
      await enContexto(async function () {
        repositorio.bloquearGestionada.mockResolvedValue(
          gestionada({ activadaEn: null, activo: false }),
        );
        await expect(servicio.restablecer(9, 'empresa', ADMINISTRADOR, 'ip')).rejects.toThrow(
          new ConflictException(MENSAJE_CUENTA_PENDIENTE),
        );
        repositorio.bloquearGestionada.mockResolvedValue(gestionada({ activo: false }));
        await expect(servicio.restablecer(9, 'empresa', ADMINISTRADOR, 'ip')).rejects.toThrow(
          new ConflictException(MENSAJE_CUENTA_INACTIVA),
        );
      });
      expect(enlaces.emitir).not.toHaveBeenCalled();
    });

    it.each([
      ['un cliente', 'empresa', ADMINISTRADOR, gestionada({ clase: 'cliente' })],
      ['un desarrollador', 'empresa', ADMINISTRADOR, gestionada({ clase: 'desarrollador' })],
      ['otro Administrador de tienda', 'tienda', TIENDA, gestionada({ administrativo: true })],
      ['al Administrador de la empresa', 'tienda', TIENDA, gestionada({ clase: 'dueno' })],
      ['una cuenta de otra empresa', 'empresa', ADMINISTRADOR, null],
    ] as const)('no restablece %s: 404', async function (_caso, alcance, quien, cuenta) {
      repositorio.bloquearGestionada.mockResolvedValue(cuenta);
      await enContexto(async function () {
        await expect(servicio.restablecer(9, alcance, quien, 'ip')).rejects.toThrow(
          NotFoundException,
        );
      });
      expect(enlaces.emitir).not.toHaveBeenCalled();
    });
  });
});
