import type { AlertasService } from '../../comun/alertas/alertas.service';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ClaseUsuario } from '@almacenity/tipos';
import { ejecutarConContexto, fijarSesionEnContexto } from '../../comun/contexto/contexto-peticion';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { Prisma } from '../../generated/prisma/client';
import { EnlaceNoEmitido, type EnlacesCuentaService } from '../enlaces/enlaces-cuenta.service';
import type { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import type { LimitesEnlacesService } from '../enlaces/limites-enlaces.service';
import type { Transaccion } from '../seguridad.repository';
import type { CentralCuentasService } from './central-cuentas.service';
import type { CuentaGestionada, CuentasRepository } from './cuentas.repository';
import { enAlcance, GestionCuentasService, type AlcanceGestion } from './gestion-cuentas.service';
import {
  MENSAJE_CUENTA_INACTIVA,
  MENSAJE_EMPRESA_SIN_CODIGO,
  MENSAJE_CORRECCION_SOLICITADA,
  MENSAJE_INVITACION_SOLICITADA,
  MENSAJE_REINTENTO_SOLICITADO,
  MENSAJE_RESTABLECIMIENTO_INICIADO,
  MENSAJE_ROL_EMPLEADO_NO_COMUN,
  MENSAJE_SOLICITUD_ANULADA,
} from './mensajes-cuentas';
import { TareasCuentasService } from './tareas-cuentas';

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

const PENDIENTE = gestionada({ activadaEn: null, activo: false, verificado: false });
const SOLICITUD = '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f';

function solicitud(cambios: Record<string, unknown> = {}) {
  return { id: SOLICITUD, alcance: 'empresa', usuarioId: null, anulada: false, ...cambios };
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
    limiteDeUsuariosAlcanzado: jest.fn(),
    telefonoOcupado: jest.fn(),
    codigoDeEmpresa: jest.fn(),
    crearPendiente: jest.fn(),
    bloquearGestionada: jest.fn(),
    invalidarPendientes: jest.fn(),
    reiniciarPendiente: jest.fn(),
    renovarPendiente: jest.fn(),
    pendientePorCorreo: jest.fn(),
  };
  const central = { disponible: jest.fn(), baseEnlace: jest.fn() };
  const enlaces = { emitir: jest.fn() };
  const envio = { enviar: jest.fn(), exigirSinPausa: jest.fn() };
  const limites = { registrarEmision: jest.fn() };
  const solicitudes = {
    crear: jest.fn(),
    bloquear: jest.fn(),
    consultar: jest.fn(),
    enlazada: jest.fn(),
    reintentar: jest.fn(),
    anular: jest.fn(),
    enlazar: jest.fn(),
    listar: jest.fn(),
  };
  const emitirAgrupada = jest.fn();
  const tareas = new TareasCuentasService({ emitirAgrupada } as unknown as AlertasService);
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
    repositorio.limiteDeUsuariosAlcanzado.mockResolvedValue(false);
    repositorio.telefonoOcupado.mockResolvedValue(false);
    repositorio.codigoDeEmpresa.mockResolvedValue('bodega');
    repositorio.crearPendiente.mockResolvedValue({ id: 9 });
    repositorio.pendientePorCorreo.mockResolvedValue(null);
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
      tareas,
      solicitudes,
    );
    solicitudes.crear.mockResolvedValue(SOLICITUD);
    solicitudes.bloquear.mockResolvedValue(solicitud());
    solicitudes.consultar.mockResolvedValue(solicitud());
    solicitudes.enlazada.mockResolvedValue(null);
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
          await expect(servicio.anular(SOLICITUD, alcance, quien)).rejects.toThrow(
            ForbiddenException,
          );
          await expect(servicio.reintentar(SOLICITUD, alcance, quien, 'ip')).rejects.toThrow(
            ForbiddenException,
          );
          await expect(servicio.listarSolicitudes(alcance, quien, 1)).rejects.toThrow(
            ForbiddenException,
          );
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
      await tareas.esperar();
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
      expect(respuesta).toEqual({ mensaje: MENSAJE_INVITACION_SOLICITADA });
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
      await tareas.esperar();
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

    it('con el límite de usuarios del plan responde 409 sin mirar el correo ni crear nada', async function () {
      repositorio.limiteDeUsuariosAlcanzado.mockResolvedValue(true);
      await expect(pedir()).rejects.toMatchObject({
        response: { statusCode: 409, codigo: 'LIMITE_DEL_PLAN', recurso: 'usuarios' },
      });
      expect(repositorio.correoOcupado).not.toHaveBeenCalled();
      expect(repositorio.pendientePorCorreo).not.toHaveBeenCalled();
      expect(repositorio.crearPendiente).not.toHaveBeenCalled();
    });

    function pedir(telefono?: string) {
      return enContexto(function () {
        return servicio.invitar(
          { nombre: 'A', correo: 'a@b.test', rolId: 31, telefono },
          'empresa',
          ADMINISTRADOR,
          'ip',
        );
      });
    }

    it('un correo en uso recibe la misma respuesta, sin cuenta ni enlace, y gasta los mismos límites (D247)', async function () {
      const libre = await pedir();
      await tareas.esperar();
      expect(envio.enviar).toHaveBeenCalledTimes(1);
      repositorio.correoOcupado.mockResolvedValue(true);
      const ocupado = await pedir();
      await tareas.esperar();
      expect(ocupado).toEqual(libre);
      expect(limites.registrarEmision).toHaveBeenCalledTimes(2);
      expect(repositorio.crearPendiente).toHaveBeenCalledTimes(1);
      expect(enlaces.emitir).toHaveBeenCalledTimes(1);
      expect(envio.enviar).toHaveBeenCalledTimes(1);
    });

    it('una dirección que no sirve como destinatario responde 400 sin gastar límites ni comprobarla', async function () {
      await enContexto(async function () {
        await expect(
          servicio.invitar(
            { nombre: 'A', correo: 'a"b@b.test', rolId: 31 },
            'empresa',
            ADMINISTRADOR,
            'ip',
          ),
        ).rejects.toThrow('El correo no tiene un formato válido');
      });
      await tareas.esperar();
      expect(limites.registrarEmision).not.toHaveBeenCalled();
      expect(repositorio.correoOcupado).not.toHaveBeenCalled();
    });

    it('responde sin esperar a que se compruebe el correo (D247)', async function () {
      let terminar: (ocupado: boolean) => void = function () {};
      repositorio.correoOcupado.mockReturnValue(
        new Promise<boolean>(function (resolver) {
          terminar = resolver;
        }),
      );
      await expect(pedir()).resolves.toEqual({ mensaje: MENSAJE_INVITACION_SOLICITADA });
      terminar(true);
      await tareas.esperar();
      expect(envio.enviar).not.toHaveBeenCalled();
    });

    it('si el correo se ocupa en una carrera tampoco lo revela ni envía nada (D247)', async function () {
      repositorio.crearPendiente.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('conflicto', {
          code: 'P2010',
          clientVersion: 'prueba',
          meta: {
            driverAdapterError: {
              cause: { kind: 'UniqueConstraintViolation', table: 'direcciones_correo_empresa' },
            },
          },
        }),
      );
      await expect(pedir()).resolves.toEqual({ mensaje: MENSAJE_INVITACION_SOLICITADA });
      await tareas.esperar();
      expect(envio.enviar).not.toHaveBeenCalled();
    });

    it('un teléfono repetido responde 409 igual con el correo libre que en uso (D247)', async function () {
      repositorio.telefonoOcupado.mockResolvedValue(true);
      for (const ocupado of [false, true]) {
        repositorio.correoOcupado.mockResolvedValue(ocupado);
        await expect(pedir('3000000009')).rejects.toThrow('El teléfono ya está registrado');
      }
      expect(repositorio.correoOcupado).not.toHaveBeenCalled();
    });
  });

  describe('solicitudes de invitación (D250)', function () {
    function invitar(
      alcance: AlcanceGestion,
      quien: UsuarioAutenticado,
      correo = 'ana@bodega.test',
    ) {
      return enContexto(function () {
        return servicio.invitar({ nombre: 'Ana', correo, rolId: 31 }, alcance, quien, 'ip');
      });
    }

    it('registra la solicitud con el correo enmascarado, libre u ocupado, y solo enlaza la cuenta creada', async function () {
      const libre = await invitar('empresa', ADMINISTRADOR);
      await tareas.esperar();
      repositorio.correoOcupado.mockResolvedValue(true);
      const ocupado = await invitar('empresa', ADMINISTRADOR);
      await tareas.esperar();
      expect(ocupado).toEqual(libre);
      expect(solicitudes.crear).toHaveBeenCalledTimes(2);
      expect(solicitudes.crear).toHaveBeenCalledWith(TX, {
        alcance: 'empresa',
        nombre: 'Ana',
        correoEnmascarado: 'a***@bodega.test',
        rolId: 31,
        solicitadaPor: 1,
        venceEn: expect.any(Date) as Date,
      });
      expect(solicitudes.enlazar.mock.calls).toEqual([[TX, SOLICITUD, 9]]);
      expect(envio.enviar).toHaveBeenCalledTimes(1);
    });

    it('una solicitud anulada antes de que corra la tarea no crea nada', async function () {
      solicitudes.bloquear.mockResolvedValue(solicitud({ anulada: true }));
      await invitar('empresa', ADMINISTRADOR);
      await tareas.esperar();
      expect(repositorio.crearPendiente).not.toHaveBeenCalled();
      expect(envio.enviar).not.toHaveBeenCalled();
    });

    it('si el correo se ocupa en una carrera, reintenta una vez y renueva la invitación que ganó', async function () {
      repositorio.crearPendiente.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('conflicto', {
          code: 'P2010',
          clientVersion: 'prueba',
          meta: {
            driverAdapterError: {
              cause: {
                kind: 'UniqueConstraintViolation',
                table: 'usuarios',
                constraint: { fields: ['correo'] },
              },
            },
          },
        }),
      );
      repositorio.pendientePorCorreo.mockResolvedValueOnce(null).mockResolvedValueOnce(9);
      repositorio.bloquearGestionada.mockResolvedValue(PENDIENTE);
      await invitar('empresa', ADMINISTRADOR);
      await tareas.esperar();
      expect(repositorio.renovarPendiente).toHaveBeenCalledTimes(1);
      expect(solicitudes.enlazar).toHaveBeenCalledWith(TX, SOLICITUD, 9);
    });

    it('el Administrador de la empresa repite una invitación pendiente con los datos nuevos', async function () {
      repositorio.pendientePorCorreo.mockResolvedValue(9);
      repositorio.bloquearGestionada.mockResolvedValue({ ...PENDIENTE, rolId: 30 });
      await invitar('empresa', ADMINISTRADOR);
      await tareas.esperar();
      expect(repositorio.renovarPendiente).toHaveBeenCalledWith(
        TX,
        9,
        expect.objectContaining({ rolId: 31 }),
      );
      expect(solicitudes.enlazar).toHaveBeenCalledWith(TX, SOLICITUD, 9);
    });

    it('lista con estados genéricos, sin correo completo ni resultado', async function () {
      const ahora = Date.now();
      function fila(cambios: Record<string, unknown>) {
        return {
          id: SOLICITUD,
          nombre: 'Ana',
          correoEnmascarado: 'a***@bodega.test',
          rolId: 30,
          rolNombre: 'Empleado',
          rolClase: 'empleado',
          solicitadaPor: 'Actor',
          solicitadaEn: new Date(ahora - 1000),
          venceEn: new Date(ahora + 1000),
          reintentos: 0,
          anuladaEn: null,
          corregida: false,
          ...cambios,
        };
      }
      solicitudes.listar.mockResolvedValue({
        filas: [
          fila({}),
          fila({ venceEn: new Date(ahora - 10) }),
          fila({ anuladaEn: new Date(ahora) }),
          fila({ anuladaEn: new Date(ahora), corregida: true }),
          fila({ rolId: null, rolNombre: null, rolClase: null }),
        ],
        total: 5,
      });
      const pagina = await enContexto(function () {
        return servicio.listarSolicitudes('tienda', TIENDA, 2);
      });
      expect(solicitudes.listar).toHaveBeenCalledWith(TX, 'tienda', 20, 20);
      expect(
        pagina.solicitudes.map(function (resumen) {
          return resumen.estado;
        }),
      ).toEqual(['solicitada', 'vencida', 'anulada', 'corregida', 'solicitada']);
      expect(pagina.solicitudes[4].rol).toBeNull();
      expect(Object.keys(pagina.solicitudes[0]).sort()).toEqual([
        'correo',
        'estado',
        'id',
        'nombre',
        'reintentos',
        'rol',
        'solicitadaEn',
        'solicitadaPor',
        'venceEn',
      ]);
      expect(pagina).toMatchObject({ total: 5, pagina: 2, tamano: 20 });
    });

    function reintentar(alcance: AlcanceGestion, quien: UsuarioAutenticado) {
      return enContexto(function () {
        return servicio.reintentar(SOLICITUD, alcance, quien, 'ip');
      });
    }

    it('reintentar emite un enlace nuevo sin cambiar nombre, teléfono ni rol', async function () {
      solicitudes.consultar.mockResolvedValue(solicitud({ usuarioId: 9 }));
      solicitudes.bloquear.mockResolvedValue(solicitud({ usuarioId: 9 }));
      repositorio.bloquearGestionada.mockResolvedValue(PENDIENTE);
      await expect(reintentar('empresa', ADMINISTRADOR)).resolves.toEqual({
        mensaje: MENSAJE_REINTENTO_SOLICITADO,
      });
      await tareas.esperar();
      expect(limites.registrarEmision).toHaveBeenCalledWith(
        expect.objectContaining({ correo: `solicitud:${SOLICITUD}` }),
      );
      expect(solicitudes.reintentar).toHaveBeenCalledWith(TX, SOLICITUD, expect.any(Date));
      expect(repositorio.invalidarPendientes).toHaveBeenCalledTimes(1);
      expect(repositorio.renovarPendiente).not.toHaveBeenCalled();
      expect(repositorio.crearPendiente).not.toHaveBeenCalled();
      expect(enlaces.emitir).toHaveBeenCalledWith(
        { empresaId: EMPRESA, usuarioId: 9, proposito: 'invitacion_empleado' },
        TX,
      );
      expect(envio.enviar).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['inexistente o fuera del alcance', null],
      ['anulada', solicitud({ anulada: true })],
    ])('reintentar una solicitud %s responde igual y no hace nada', async function (_caso, fila) {
      solicitudes.bloquear.mockResolvedValue(fila);
      await expect(reintentar('tienda', TIENDA)).resolves.toEqual({
        mensaje: MENSAJE_REINTENTO_SOLICITADO,
      });
      await tareas.esperar();
      expect(solicitudes.reintentar).not.toHaveBeenCalled();
      expect(enlaces.emitir).not.toHaveBeenCalled();
    });

    it('reintentar una solicitud sin invitación (correo ocupado) actualiza la solicitud y no envía nada', async function () {
      await expect(reintentar('empresa', ADMINISTRADOR)).resolves.toEqual({
        mensaje: MENSAJE_REINTENTO_SOLICITADO,
      });
      await tareas.esperar();
      expect(solicitudes.reintentar).toHaveBeenCalledTimes(1);
      expect(repositorio.bloquearGestionada).not.toHaveBeenCalled();
      expect(envio.enviar).not.toHaveBeenCalled();
    });

    function anular(alcance: AlcanceGestion, quien: UsuarioAutenticado) {
      return enContexto(function () {
        return servicio.anular(SOLICITUD, alcance, quien);
      });
    }

    it('anular marca la solicitud y deja sin efecto el enlace de su invitación', async function () {
      solicitudes.bloquear.mockResolvedValue(solicitud({ usuarioId: 9 }));
      repositorio.bloquearGestionada.mockResolvedValue(PENDIENTE);
      await expect(anular('empresa', ADMINISTRADOR)).resolves.toEqual({
        mensaje: MENSAJE_SOLICITUD_ANULADA,
      });
      await tareas.esperar();
      expect(solicitudes.anular).toHaveBeenCalledWith(TX, SOLICITUD, 1, false);
      expect(repositorio.invalidarPendientes).toHaveBeenCalledTimes(1);
      expect(repositorio.reiniciarPendiente).toHaveBeenCalledWith(TX, 9);
    });

    it('anular responde igual con una solicitud inexistente, anulada o sin invitación', async function () {
      for (const fila of [null, solicitud({ anulada: true }), solicitud()]) {
        solicitudes.bloquear.mockResolvedValue(fila);
        await expect(anular('empresa', ADMINISTRADOR)).resolves.toEqual({
          mensaje: MENSAJE_SOLICITUD_ANULADA,
        });
      }
      await tareas.esperar();
      expect(solicitudes.anular).toHaveBeenCalledTimes(1);
      expect(repositorio.invalidarPendientes).not.toHaveBeenCalled();
    });

    it('anular no toca una invitación que ya tomó otra solicitud', async function () {
      solicitudes.bloquear.mockResolvedValue(solicitud({ usuarioId: 9 }));
      solicitudes.enlazada.mockResolvedValue(solicitud({ id: 'otra', usuarioId: 9 }));
      repositorio.bloquearGestionada.mockResolvedValue(PENDIENTE);
      await anular('empresa', ADMINISTRADOR);
      await tareas.esperar();
      expect(repositorio.invalidarPendientes).not.toHaveBeenCalled();
    });

    function corregir(alcance: AlcanceGestion, quien: UsuarioAutenticado) {
      return enContexto(function () {
        return servicio.corregir(
          SOLICITUD,
          { nombre: 'Ana María', correo: 'ana.maria@bodega.test', rolId: 31 },
          alcance,
          quien,
          'ip',
        );
      });
    }

    it('corregir anula la solicitud como corregida, libera su invitación y crea otra', async function () {
      solicitudes.bloquear.mockResolvedValue(solicitud({ usuarioId: 8 }));
      solicitudes.crear.mockResolvedValue('nueva');
      repositorio.bloquearGestionada.mockImplementation(function (_tx: Transaccion, id: number) {
        return Promise.resolve({ ...PENDIENTE, id });
      });
      await expect(corregir('empresa', ADMINISTRADOR)).resolves.toEqual({
        mensaje: MENSAJE_CORRECCION_SOLICITADA,
      });
      await tareas.esperar();
      expect(solicitudes.anular).toHaveBeenCalledWith(TX, SOLICITUD, 1, true);
      expect(repositorio.reiniciarPendiente).toHaveBeenCalledWith(TX, 8);
      expect(repositorio.crearPendiente).toHaveBeenCalledWith(
        TX,
        expect.objectContaining({ correo: 'ana.maria@bodega.test', nombre: 'Ana María' }),
      );
      expect(solicitudes.enlazar).toHaveBeenCalledWith(TX, 'nueva', 9);
    });

    it('corregir una solicitud que no se puede operar responde igual y no crea nada', async function () {
      solicitudes.bloquear.mockResolvedValue(null);
      await expect(corregir('tienda', TIENDA)).resolves.toEqual({
        mensaje: MENSAJE_CORRECCION_SOLICITADA,
      });
      await tareas.esperar();
      expect(solicitudes.crear).not.toHaveBeenCalled();
      expect(solicitudes.anular).not.toHaveBeenCalled();
      expect(repositorio.crearPendiente).not.toHaveBeenCalled();
    });

    it('un fallo del envío no llega a quien invita y sale como alerta sin datos de la cuenta', async function () {
      envio.enviar.mockRejectedValue(new ServiceUnavailableException('ana@bodega.test'));
      await expect(invitar('empresa', ADMINISTRADOR)).resolves.toEqual({
        mensaje: MENSAJE_INVITACION_SOLICITADA,
      });
      await tareas.esperar();
      expect(emitirAgrupada.mock.calls).toEqual([
        [
          'tarea_cuentas_fallida',
          { tarea: 'invitación solicitada', causa: 'servicio_no_disponible' },
        ],
      ]);
    });
  });

  describe('la tienda no altera invitaciones de mayor acceso (D251)', function () {
    function invitarDesdeTienda() {
      return enContexto(function () {
        return servicio.invitar(
          { nombre: 'Otra', correo: 'ana@bodega.test' },
          'tienda',
          TIENDA,
          'ip',
        );
      });
    }

    function sinCambios() {
      expect(repositorio.invalidarPendientes).not.toHaveBeenCalled();
      expect(repositorio.renovarPendiente).not.toHaveBeenCalled();
      expect(repositorio.reiniciarPendiente).not.toHaveBeenCalled();
      expect(solicitudes.enlazar).not.toHaveBeenCalled();
      expect(enlaces.emitir).not.toHaveBeenCalled();
      expect(envio.enviar).not.toHaveBeenCalled();
    }

    it.each([
      ['con otro rol de empleado', { ...PENDIENTE, rolId: 31 }],
      ['administrativa', { ...PENDIENTE, administrativo: true }],
      ['de la clase dueño', { ...PENDIENTE, clase: 'dueno' }],
      ['activada en una carrera', gestionada({ rolId: 30 })],
    ])(
      'invitar al correo de una invitación %s responde igual y no la cambia ni la invalida',
      async function (_caso, cuenta) {
        repositorio.pendientePorCorreo.mockResolvedValue(9);
        repositorio.bloquearGestionada.mockResolvedValue(cuenta);
        await expect(invitarDesdeTienda()).resolves.toEqual({
          mensaje: MENSAJE_INVITACION_SOLICITADA,
        });
        await tareas.esperar();
        sinCambios();
      },
    );

    it('tampoco toca una invitación «Empleado» que mantiene una solicitud de la empresa', async function () {
      repositorio.pendientePorCorreo.mockResolvedValue(9);
      repositorio.bloquearGestionada.mockResolvedValue({ ...PENDIENTE, rolId: 30 });
      solicitudes.enlazada.mockResolvedValue(solicitud({ id: 'de-empresa', usuarioId: 9 }));
      await invitarDesdeTienda();
      await tareas.esperar();
      sinCambios();
    });

    it('repite su propia invitación «Empleado» con los datos nuevos y el mismo rol', async function () {
      repositorio.pendientePorCorreo.mockResolvedValue(9);
      repositorio.bloquearGestionada.mockResolvedValue({ ...PENDIENTE, rolId: 30 });
      solicitudes.enlazada.mockResolvedValue(solicitud({ alcance: 'tienda', usuarioId: 9 }));
      await invitarDesdeTienda();
      await tareas.esperar();
      expect(repositorio.renovarPendiente).toHaveBeenCalledWith(
        TX,
        9,
        expect.objectContaining({ nombre: 'Otra', rolId: 30 }),
      );
    });

    it('reintentar y anular no actúan si la invitación enlazada cambió de rol', async function () {
      solicitudes.consultar.mockResolvedValue(solicitud({ alcance: 'tienda', usuarioId: 9 }));
      solicitudes.bloquear.mockResolvedValue(solicitud({ alcance: 'tienda', usuarioId: 9 }));
      repositorio.bloquearGestionada.mockResolvedValue({ ...PENDIENTE, rolId: 31 });
      await expect(
        enContexto(function () {
          return servicio.reintentar(SOLICITUD, 'tienda', TIENDA, 'ip');
        }),
      ).resolves.toEqual({ mensaje: MENSAJE_REINTENTO_SOLICITADO });
      await expect(
        enContexto(function () {
          return servicio.anular(SOLICITUD, 'tienda', TIENDA);
        }),
      ).resolves.toEqual({ mensaje: MENSAJE_SOLICITUD_ANULADA });
      await tareas.esperar();
      sinCambios();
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

    it('una cuenta desactivada responde 409', async function () {
      repositorio.bloquearGestionada.mockResolvedValue(gestionada({ activo: false }));
      await enContexto(async function () {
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
      ['una cuenta sin activar', 'empresa', ADMINISTRADOR, PENDIENTE],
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
