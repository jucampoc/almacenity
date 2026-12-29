import {
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { CODIGO_EMPRESA_SUSPENDIDA } from '@almacenity/tipos';
import { hash } from 'bcryptjs';
import { hashearContrasenaCuenta } from '../contrasenas/contrasena-cuenta';
import {
  DemasiadosIntentosCuenta,
  type LimitesCuentasService,
} from '../limites-cuentas/limites-cuentas.service';
import type { OrigenCentralService } from '../sesiones/origen-central.service';
import {
  MaximoSesionesAlcanzado,
  type SesionesCuentaService,
} from '../sesiones/sesiones-cuenta.service';
import type { AceptacionesAccesoService } from '../cuentas/aceptaciones-acceso.service';
import { AceptacionesPendientes } from '../cuentas/aceptaciones-pendientes';
import type { ActivacionService } from '../cuentas/activacion.service';
import type { IngresosMfaService } from '../mfa/ingresos-mfa.service';
import type { SeguridadService } from '../seguridad.service';
import type { CuentaDeEntrada, EntradaCentralRepository } from './entrada-central.repository';
import {
  EntradaCentralService,
  MENSAJE_ENTRADA_INVALIDA,
  type ContextoEntrada,
} from './entrada-central.service';

const IDENTIFICADOR = 'a'.repeat(43);
const VENCE = new Date('2026-12-03T20:00:00.000Z');

describe('EntradaCentralService', function () {
  const origenes = {
    origen: { origen: 'https://app.almacenity.com', seguro: true } as {
      origen: string;
      seguro: boolean;
    } | null,
    esHostCentral: jest.fn(),
    esOrigenPermitido: jest.fn(),
  };
  const limites = { exigir: jest.fn(), registrarFallo: jest.fn(), registrarExito: jest.fn() };
  const sesiones = { crear: jest.fn(), cerrarPorIdentificador: jest.fn() };
  const repositorio = {
    buscarEmpresa: jest.fn(),
    buscarEmpresaPorIdentificador: jest.fn(),
    buscarCuenta: jest.fn(),
  };
  const seguridad = { obtenerUsuarioVigente: jest.fn() };
  const ingresosMfa = { crear: jest.fn() };
  const activacion = { resolverPendiente: jest.fn() };
  const aceptaciones = { exigirTextos: jest.fn(), exigir: jest.fn() };
  const INGRESO = { token: '4.ficticio', venceEn: VENCE.toISOString(), requiere: 'enrolamiento' };
  let servicio: EntradaCentralService;
  let hashArgon: string;
  let cuenta: CuentaDeEntrada;

  const contexto: ContextoEntrada = {
    hostname: 'app.almacenity.com',
    origen: 'https://app.almacenity.com',
    ip: '203.0.113.9',
    agente: 'Mozilla/5.0 Chrome/140',
    cookies: undefined,
  };
  const solicitud = {
    codigoEmpresa: ' Bodega ',
    correo: ' Ana@Ejemplo.COM ',
    contrasena: 'clave-segura-1',
  };

  beforeAll(async function () {
    hashArgon = await hashearContrasenaCuenta('clave-segura-1');
  });

  beforeEach(function () {
    jest.resetAllMocks();
    origenes.origen = { origen: 'https://app.almacenity.com', seguro: true };
    origenes.esHostCentral.mockReturnValue(true);
    origenes.esOrigenPermitido.mockReturnValue(true);
    limites.exigir.mockResolvedValue(undefined);
    repositorio.buscarEmpresa.mockResolvedValue({
      id: 4,
      activa: true,
      estadoOperativo: 'activa',
      codigoEmpresa: 'bodega',
    });
    repositorio.buscarEmpresaPorIdentificador.mockResolvedValue({
      id: 4,
      activa: true,
      estadoOperativo: 'activa',
      codigoEmpresa: 'bodega',
    });
    cuenta = {
      id: 9,
      clase: 'empleado',
      nombreUsuario: null,
      contrasenaHash: hashArgon,
      activo: true,
      pendiente: false,
      verificado: true,
    };
    repositorio.buscarCuenta.mockImplementation(function () {
      return Promise.resolve(cuenta);
    });
    sesiones.crear.mockResolvedValue({ id: 31, identificador: IDENTIFICADOR, venceEn: VENCE });
    seguridad.obtenerUsuarioVigente.mockResolvedValue({
      sub: 9,
      empresaId: 4,
      clase: 'empleado',
      permisos: ['pedidos.ver'],
    });
    ingresosMfa.crear.mockResolvedValue(INGRESO);
    servicio = new EntradaCentralService(
      origenes as unknown as OrigenCentralService,
      limites as unknown as LimitesCuentasService,
      sesiones as unknown as SesionesCuentaService,
      repositorio as unknown as EntradaCentralRepository,
      seguridad as unknown as SeguridadService,
      ingresosMfa as unknown as IngresosMfaService,
      activacion as unknown as ActivacionService,
      aceptaciones as unknown as AceptacionesAccesoService,
    );
  });

  it('crea la sesión, devuelve el código normalizado y la cookie __Host- de esa empresa', async function () {
    const realizada = await servicio.iniciar(solicitud, contexto);

    expect(realizada.respuesta).toEqual({
      codigoEmpresa: 'bodega',
      venceEn: VENCE.toISOString(),
    });
    expect(realizada.cookie).toMatch(
      new RegExp(
        `^__Host-almacenity_sesion_bodega=${IDENTIFICADOR}; Path=/; HttpOnly; SameSite=Lax; Max-Age=\\d+; Secure$`,
      ),
    );
    expect(realizada.cookie).not.toMatch(/Domain/i);
    expect(repositorio.buscarEmpresa).toHaveBeenCalledWith('bodega');
    expect(repositorio.buscarCuenta).toHaveBeenCalledWith(4, 'correo', 'ana@ejemplo.com');
    expect(limites.exigir).toHaveBeenCalledWith({
      operacion: 'inicio_sesion',
      ip: '203.0.113.9',
      empresa: 'bodega',
      correo: 'ana@ejemplo.com',
    });
    expect(limites.registrarExito).toHaveBeenCalled();
    expect(limites.registrarFallo).not.toHaveBeenCalled();
    expect(sesiones.crear).toHaveBeenCalledWith({
      empresaId: 4,
      usuarioId: 9,
      agente: contexto.agente,
      verificacion: {
        hashVerificado: hashArgon,
        hashNuevo: null,
        conNombreUsuario: false,
      },
    });
  });

  it('normaliza el nombre de usuario y permite entrar sin correo verificado', async function () {
    cuenta = { ...cuenta, nombreUsuario: 'ana.bodega', verificado: false };

    const realizada = await servicio.iniciar(
      { codigoEmpresa: ' Bodega ', identificador: ' Ana.Bodega ', contrasena: 'clave-segura-1' },
      contexto,
    );

    expect(realizada.respuesta).toEqual({
      codigoEmpresa: 'bodega',
      venceEn: VENCE.toISOString(),
    });
    expect(repositorio.buscarCuenta).toHaveBeenCalledWith(4, 'usuario', 'ana.bodega');
    expect(limites.exigir).toHaveBeenCalledWith(
      expect.objectContaining({ empresa: 'bodega', correo: 'ana.bodega' }),
    );
  });

  it('resuelve usuario@empresa sin pedir el código separado y usa el código interno de sesión', async function () {
    cuenta = { ...cuenta, nombreUsuario: 'sofia', verificado: false };

    const realizada = await servicio.iniciar(
      { identificador: 'Sofia@SuperToys', contrasena: 'clave-segura-1' },
      contexto,
    );

    expect(realizada.respuesta).toEqual({ codigoEmpresa: 'bodega', venceEn: VENCE.toISOString() });
    expect(repositorio.buscarEmpresaPorIdentificador).toHaveBeenCalledWith('supertoys');
    expect(repositorio.buscarCuenta).toHaveBeenCalledWith(4, 'usuario', 'sofia');
  });

  it('con un hash bcrypt heredado pide guardar un hash Argon2id nuevo al crear la sesión', async function () {
    const heredado = await hash('clave-segura-1', 4);
    cuenta = { ...cuenta, contrasenaHash: heredado };

    await servicio.iniciar(solicitud, contexto);

    const [llamada] = sesiones.crear.mock.calls as unknown[][];
    const datos = llamada[0] as {
      verificacion: { hashVerificado: string; hashNuevo: string };
    };
    expect(datos.verificacion.hashVerificado).toBe(heredado);
    expect(datos.verificacion.hashNuevo).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it.each([
    ['dueno', []],
    ['desarrollador', []],
    ['empleado', ['empleados.gestionar']],
  ])(
    'a una cuenta %s le devuelve un ingreso con MFA pendiente sin cookie ni sesión',
    async function (clase, permisos) {
      seguridad.obtenerUsuarioVigente.mockResolvedValue({ sub: 9, empresaId: 4, clase, permisos });

      const realizada = await servicio.iniciar(solicitud, contexto);

      expect(realizada).toEqual({
        respuesta: { codigoEmpresa: 'bodega', mfa: INGRESO },
        cookie: null,
      });
      expect(ingresosMfa.crear).toHaveBeenCalledWith({
        empresaId: 4,
        usuarioId: 9,
        metodo: 'central',
        verificacion: {
          hashVerificado: hashArgon,
          hashNuevo: null,
          conNombreUsuario: false,
        },
      });
      expect(sesiones.crear).not.toHaveBeenCalled();
      expect(sesiones.cerrarPorIdentificador).not.toHaveBeenCalled();
      expect(limites.registrarExito).toHaveBeenCalled();
    },
  );

  it('si el ingreso con MFA no se puede crear, responde el 401 genérico', async function () {
    seguridad.obtenerUsuarioVigente.mockResolvedValue({
      sub: 9,
      empresaId: 4,
      clase: 'dueno',
      permisos: [],
    });
    ingresosMfa.crear.mockResolvedValue(null);

    await expect(servicio.iniciar(solicitud, contexto)).rejects.toThrow(
      new UnauthorizedException(MENSAJE_ENTRADA_INVALIDA),
    );
    expect(sesiones.crear).not.toHaveBeenCalled();
  });

  it('cierra la sesión anterior de esta empresa en el navegador antes de abrir otra', async function () {
    await servicio.iniciar(solicitud, {
      ...contexto,
      cookies: `__Host-almacenity_sesion_otra=${'b'.repeat(43)}; __Host-almacenity_sesion_bodega=${'c'.repeat(43)}`,
    });

    expect(sesiones.cerrarPorIdentificador).toHaveBeenCalledWith(4, 'c'.repeat(43));
  });

  const casosGenericos: [string, () => void][] = [
    [
      'código con formato inválido',
      function () {
        solicitud.codigoEmpresa = 'no válido!';
      },
    ],
    [
      'empresa inexistente',
      function () {
        repositorio.buscarEmpresa.mockResolvedValue(null);
      },
    ],
    [
      'empresa inactiva',
      function () {
        repositorio.buscarEmpresa.mockResolvedValue({
          id: 4,
          activa: false,
          estadoOperativo: 'activa',
          codigoEmpresa: 'bodega',
        });
      },
    ],
    [
      'cuenta inexistente o de otra empresa',
      function () {
        cuenta = null as unknown as CuentaDeEntrada;
      },
    ],
    [
      'cuenta inactiva',
      function () {
        cuenta = { ...cuenta, activo: false };
      },
    ],
    [
      'correo no verificado',
      function () {
        cuenta = { ...cuenta, verificado: false };
      },
    ],
    [
      'contraseña incorrecta',
      function () {
        solicitud.contrasena = 'otra-clave';
      },
    ],
  ];

  it.each(casosGenericos)(
    'responde el mismo 401 genérico y cuenta el fallo con %s',
    async function (_caso, preparar) {
      const original = { ...solicitud };
      preparar();
      try {
        await expect(servicio.iniciar(solicitud, contexto)).rejects.toThrow(
          new UnauthorizedException(MENSAJE_ENTRADA_INVALIDA),
        );
      } finally {
        Object.assign(solicitud, original);
      }
      expect(limites.registrarFallo).toHaveBeenCalledTimes(1);
      expect(limites.registrarExito).not.toHaveBeenCalled();
      expect(sesiones.crear).not.toHaveBeenCalled();
    },
  );

  describe('con la empresa suspendida (D18)', function () {
    beforeEach(function () {
      repositorio.buscarEmpresa.mockResolvedValue({
        id: 4,
        activa: true,
        estadoOperativo: 'suspendida',
        codigoEmpresa: 'bodega',
      });
    });

    it('un empleado con la contraseña correcta recibe 403 sin contar como fallo ni borrar los anteriores', async function () {
      const error = await servicio.iniciar(solicitud, contexto).catch(function (motivo: unknown) {
        return motivo;
      });

      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toMatchObject({
        codigo: CODIGO_EMPRESA_SUSPENDIDA,
      });
      expect(limites.registrarFallo).not.toHaveBeenCalled();
      expect(limites.registrarExito).not.toHaveBeenCalled();
      expect(sesiones.crear).not.toHaveBeenCalled();
    });

    it('con la contraseña equivocada recibe el 401 genérico', async function () {
      await expect(
        servicio.iniciar({ ...solicitud, contrasena: 'otra-clave' }, contexto),
      ).rejects.toThrow(new UnauthorizedException(MENSAJE_ENTRADA_INVALIDA));
      expect(limites.registrarFallo).toHaveBeenCalledTimes(1);
    });
  });

  it('responde el 401 genérico si la cuenta dejó de ser vigente al crear la sesión', async function () {
    sesiones.crear.mockResolvedValue(null);

    await expect(servicio.iniciar(solicitud, contexto)).rejects.toThrow(
      new UnauthorizedException(MENSAJE_ENTRADA_INVALIDA),
    );
  });

  it('propaga el 409 de la sexta sesión con la explicación para cerrar una', async function () {
    sesiones.crear.mockRejectedValue(new MaximoSesionesAlcanzado());

    await expect(servicio.iniciar(solicitud, contexto)).rejects.toThrow(MaximoSesionesAlcanzado);
  });

  it('no consulta la empresa ni la cuenta si los límites bloquean o no están configurados', async function () {
    limites.exigir.mockRejectedValueOnce(new DemasiadosIntentosCuenta(30));
    await expect(servicio.iniciar(solicitud, contexto)).rejects.toThrow(DemasiadosIntentosCuenta);

    limites.exigir.mockRejectedValueOnce(new ServiceUnavailableException('no disponible'));
    await expect(servicio.iniciar(solicitud, contexto)).rejects.toThrow(
      ServiceUnavailableException,
    );

    expect(repositorio.buscarEmpresa).not.toHaveBeenCalled();
    expect(repositorio.buscarCuenta).not.toHaveBeenCalled();
    expect(sesiones.crear).not.toHaveBeenCalled();
  });

  it('responde 404 fuera del origen central o sin CENTRAL_ORIGEN y 403 con otro Origin', async function () {
    origenes.esHostCentral.mockReturnValue(false);
    await expect(servicio.iniciar(solicitud, contexto)).rejects.toThrow(NotFoundException);

    origenes.esHostCentral.mockReturnValue(true);
    origenes.origen = null;
    await expect(servicio.iniciar(solicitud, contexto)).rejects.toThrow(NotFoundException);

    origenes.origen = { origen: 'https://app.almacenity.com', seguro: true };
    origenes.esOrigenPermitido.mockReturnValue(false);
    await expect(servicio.iniciar(solicitud, contexto)).rejects.toThrow(ForbiddenException);

    expect(limites.exigir).not.toHaveBeenCalled();
  });

  it('una cuenta pendiente que aceptó la invitación y exige MFA recibe un ingreso pendiente', async function () {
    cuenta = { ...cuenta, activo: false, pendiente: true };
    activacion.resolverPendiente.mockResolvedValue({ requiereMfa: true, activada: false });

    const realizada = await servicio.iniciar(solicitud, contexto);

    expect(activacion.resolverPendiente).toHaveBeenCalledWith(4, 9);
    expect(seguridad.obtenerUsuarioVigente).not.toHaveBeenCalled();
    expect(realizada).toEqual({
      respuesta: { codigoEmpresa: 'bodega', mfa: INGRESO },
      cookie: null,
    });
    expect(sesiones.crear).not.toHaveBeenCalled();
  });

  it('una cuenta pendiente sin MFA se activa y abre la sesión', async function () {
    cuenta = { ...cuenta, activo: false, pendiente: true };
    activacion.resolverPendiente.mockResolvedValue({ requiereMfa: false, activada: true });

    const realizada = await servicio.iniciar(solicitud, contexto);

    expect(realizada.respuesta).toEqual({ codigoEmpresa: 'bodega', venceEn: VENCE.toISOString() });
    expect(ingresosMfa.crear).not.toHaveBeenCalled();
  });

  it('una cuenta pendiente que no se puede activar responde el 401 genérico', async function () {
    cuenta = { ...cuenta, activo: false, pendiente: true };
    activacion.resolverPendiente.mockResolvedValue({ requiereMfa: false, activada: false });

    await expect(servicio.iniciar(solicitud, contexto)).rejects.toThrow(
      new UnauthorizedException(MENSAJE_ENTRADA_INVALIDA),
    );
    expect(sesiones.crear).not.toHaveBeenCalled();
    expect(ingresosMfa.crear).not.toHaveBeenCalled();
  });

  it('una cuenta desactivada ya activada no entra aunque la contraseña sea correcta', async function () {
    cuenta = { ...cuenta, activo: false, pendiente: false };

    await expect(servicio.iniciar(solicitud, contexto)).rejects.toThrow(UnauthorizedException);
    expect(activacion.resolverPendiente).not.toHaveBeenCalled();
  });

  describe('aceptaciones vigentes', function () {
    const ACEPTADAS = { terminos: 'prueba-1', avisoTratamiento: 'prueba-a' };

    it('con aceptaciones pendientes no crea sesión ni cierra la anterior', async function () {
      const pendientes = new AceptacionesPendientes([], false);
      aceptaciones.exigir.mockRejectedValue(pendientes);

      await expect(servicio.iniciar(solicitud, contexto)).rejects.toBe(pendientes);
      expect(aceptaciones.exigir).toHaveBeenCalledWith({ empresaId: 4, usuarioId: 9 }, undefined);
      expect(sesiones.cerrarPorIdentificador).not.toHaveBeenCalled();
      expect(sesiones.crear).not.toHaveBeenCalled();
    });

    it('envía las recibidas a la transacción que crea la sesión', async function () {
      await servicio.iniciar({ ...solicitud, aceptaciones: ACEPTADAS }, contexto);

      expect(sesiones.crear).toHaveBeenCalledWith(
        expect.objectContaining({ aceptaciones: ACEPTADAS }),
      );
    });

    it('unas credenciales incorrectas responden lo mismo sin revelar aceptaciones', async function () {
      await expect(
        servicio.iniciar({ ...solicitud, contrasena: 'otra-clave-1' }, contexto),
      ).rejects.toThrow(MENSAJE_ENTRADA_INVALIDA);
      expect(aceptaciones.exigir).not.toHaveBeenCalled();
    });

    it('si la cuenta exige MFA las deja para el momento de confirmar el factor', async function () {
      seguridad.obtenerUsuarioVigente.mockResolvedValue({
        sub: 9,
        empresaId: 4,
        clase: 'dueno',
        permisos: [],
      });
      const realizada = await servicio.iniciar(solicitud, contexto);

      expect(realizada).toEqual({
        respuesta: { codigoEmpresa: 'bodega', mfa: INGRESO },
        cookie: null,
      });
      expect(aceptaciones.exigir).not.toHaveBeenCalled();
      expect(sesiones.crear).not.toHaveBeenCalled();
    });

    it('sin textos configurados responde 503 antes de comprobar la cuenta', async function () {
      aceptaciones.exigirTextos.mockImplementation(function () {
        throw new ServiceUnavailableException();
      });
      await expect(servicio.iniciar(solicitud, contexto)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(limites.exigir).not.toHaveBeenCalled();
      expect(repositorio.buscarCuenta).not.toHaveBeenCalled();
    });
  });
});
