import { ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { CODIGO_EMPRESA_SUSPENDIDA } from '@almacenity/tipos';
import type {
  SolicitudAutenticada,
  UsuarioAutenticado,
} from '../../comun/tipos/solicitud-autenticada';
import { MENSAJE_SESION_SIN_ACEPTACIONES } from '../cuentas/mensajes-cuentas';
import type { SeguridadService } from '../seguridad.service';
import { AutenticadorSesionCuenta } from './autenticador-sesion-cuenta.service';
import { OrigenCentralService } from './origen-central.service';
import { generarIdentificadorSesionCuenta } from './reglas-sesiones';
import type { SesionesCuentaService } from './sesiones-cuenta.service';

const IDENTIFICADOR = generarIdentificadorSesionCuenta();
const OTRO = generarIdentificadorSesionCuenta();
const VENCE = new Date('2027-01-13T12:00:00Z');

function configuracion(valores: Record<string, string>): ConfigService {
  return {
    get: function (variable: string) {
      return valores[variable];
    },
  } as unknown as ConfigService;
}

const USUARIO: UsuarioAutenticado = {
  sub: 7,
  nombre: 'Ana',
  empresaId: 2,
  clase: 'empleado',
  rolAsignado: null,
  permisos: [],
  empresaSuspendida: false,
};

function preparar(origen = 'https://app.almacenity.test') {
  const sesiones = {
    empresaDelCodigo: jest.fn().mockResolvedValue(2),
    validar: jest
      .fn()
      .mockResolvedValue({ id: 4, usuarioId: 7, venceEn: VENCE, aceptacionesVigentes: true }),
  };
  const seguridad = { obtenerUsuarioVigente: jest.fn().mockResolvedValue(USUARIO) };
  const autenticador = new AutenticadorSesionCuenta(
    new OrigenCentralService(configuracion({ CENTRAL_ORIGEN: origen })),
    sesiones as unknown as SesionesCuentaService,
    seguridad as unknown as SeguridadService,
  );
  return { autenticador, sesiones, seguridad };
}

function solicitud(cambios: Partial<SolicitudAutenticada> = {}): SolicitudAutenticada {
  return {
    hostname: 'app.almacenity.test',
    method: 'GET',
    ...cambios,
    headers: {
      'x-almacenity-empresa': 'bodega',
      cookie: `__Host-almacenity_sesion_otra=${OTRO}; __Host-almacenity_sesion_bodega=${IDENTIFICADOR}`,
      ...cambios.headers,
    },
  } as SolicitudAutenticada;
}

describe('AutenticadorSesionCuenta', function () {
  it('una sesión abierta sin las aceptaciones vigentes responde 401 sin cargar la cuenta', async function () {
    const { autenticador, sesiones, seguridad } = preparar();
    sesiones.validar.mockResolvedValue({
      id: 4,
      usuarioId: 7,
      venceEn: VENCE,
      mfaVerificado: true,
      aceptacionesVigentes: false,
    });
    await expect(autenticador.autenticar(solicitud())).rejects.toThrow(
      new UnauthorizedException(MENSAJE_SESION_SIN_ACEPTACIONES),
    );
    expect(seguridad.obtenerUsuarioVigente).not.toHaveBeenCalled();
  });

  it('usa la cookie de la empresa elegida por la pestaña y valida sesión, cuenta y empresa', async function () {
    const { autenticador, sesiones, seguridad } = preparar();
    const resultado = await autenticador.autenticar(solicitud());
    expect(sesiones.empresaDelCodigo).toHaveBeenCalledWith('bodega');
    expect(sesiones.validar).toHaveBeenCalledWith(2, IDENTIFICADOR);
    expect(seguridad.obtenerUsuarioVigente).toHaveBeenCalledWith(7, 2);
    expect(resultado).toEqual({
      usuario: USUARIO,
      sesion: {
        id: 4,
        empresaId: 2,
        usuarioId: 7,
        codigoEmpresa: 'bodega',
        seguro: true,
        venceEn: VENCE,
      },
    });
  });

  it('sin origen central configurado o fuera de su host la ruta no existe', async function () {
    await expect(preparar('').autenticador.autenticar(solicitud())).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      preparar().autenticador.autenticar(solicitud({ hostname: 'bodega.almacenity.test' })),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('las escrituras exigen el origen central', async function () {
    const { autenticador, sesiones } = preparar();
    await expect(autenticador.autenticar(solicitud({ method: 'POST' }))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      autenticador.autenticar(
        solicitud({ method: 'POST', headers: { origin: 'https://otro.test' } }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(sesiones.validar).not.toHaveBeenCalled();
    await expect(
      autenticador.autenticar(
        solicitud({ method: 'POST', headers: { origin: 'https://app.almacenity.test' } }),
      ),
    ).resolves.toBeDefined();
  });

  it.each([
    ['sin cabecera de empresa', { 'x-almacenity-empresa': undefined }],
    ['con un código inválido', { 'x-almacenity-empresa': 'Bodega' }],
    ['sin la cookie de esa empresa', { 'x-almacenity-empresa': 'tercera' }],
    [
      'con la cookie repetida',
      {
        cookie: `__Host-almacenity_sesion_bodega=${IDENTIFICADOR}; __Host-almacenity_sesion_bodega=${OTRO}`,
      },
    ],
  ])('responde 401 %s', async function (_caso, cabeceras) {
    const { autenticador, sesiones } = preparar();
    await expect(autenticador.autenticar(solicitud({ headers: cabeceras }))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(sesiones.validar).not.toHaveBeenCalled();
  });

  it('el código de la cabecera no autoriza: sin sesión válida en esa empresa responde 401', async function () {
    const { autenticador, sesiones, seguridad } = preparar();
    sesiones.validar.mockResolvedValue(null);
    await expect(autenticador.autenticar(solicitud())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(seguridad.obtenerUsuarioVigente).not.toHaveBeenCalled();
  });

  it('responde 401 si el código no es de ninguna empresa', async function () {
    const { autenticador, sesiones } = preparar();
    sesiones.empresaDelCodigo.mockResolvedValue(null);
    await expect(autenticador.autenticar(solicitud())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(sesiones.validar).not.toHaveBeenCalled();
  });

  it('responde 401 si la cuenta ya no está vigente o es de otra empresa', async function () {
    const { autenticador, seguridad } = preparar();
    seguridad.obtenerUsuarioVigente.mockResolvedValue(null);
    await expect(autenticador.autenticar(solicitud())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    seguridad.obtenerUsuarioVigente.mockResolvedValue({ ...USUARIO, empresaId: 3 });
    await expect(autenticador.autenticar(solicitud())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('aplica el estado operativo de la empresa', async function () {
    const { autenticador, seguridad } = preparar();
    seguridad.obtenerUsuarioVigente.mockResolvedValue({ ...USUARIO, empresaSuspendida: true });
    const error = (await autenticador.autenticar(solicitud()).catch(function (fallo: unknown) {
      return fallo;
    })) as ForbiddenException;
    expect(error).toBeInstanceOf(ForbiddenException);
    expect(error.getResponse()).toMatchObject({ codigo: CODIGO_EMPRESA_SUSPENDIDA });
  });

  it('en local sin https usa la cookie sin prefijo __Host-', async function () {
    const { autenticador, sesiones } = preparar('http://localhost:5173');
    await autenticador.autenticar(
      solicitud({
        hostname: 'localhost',
        headers: { cookie: `almacenity_sesion_bodega=${IDENTIFICADOR}` },
      }),
    );
    expect(sesiones.validar).toHaveBeenCalledWith(2, IDENTIFICADOR);
  });

  it.each([
    ['dueno', []],
    ['desarrollador', []],
    ['empleado', ['empleados.gestionar']],
  ] as const)(
    'una sesión de %s sin MFA verificado responde 401 y con MFA verificado entra',
    async function (clase, permisos) {
      const { autenticador, sesiones, seguridad } = preparar();
      seguridad.obtenerUsuarioVigente.mockResolvedValue({
        ...USUARIO,
        clase,
        permisos: [...permisos],
      });
      sesiones.validar.mockResolvedValue({
        id: 4,
        usuarioId: 7,
        venceEn: VENCE,
        mfaVerificado: false,
        aceptacionesVigentes: true,
      });
      await expect(autenticador.autenticar(solicitud())).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      sesiones.validar.mockResolvedValue({
        id: 4,
        usuarioId: 7,
        venceEn: VENCE,
        mfaVerificado: true,
        aceptacionesVigentes: true,
      });
      await expect(autenticador.autenticar(solicitud())).resolves.toBeDefined();
    },
  );

  it('a un empleado sin ámbito administrativo no le exige MFA en la sesión', async function () {
    const { autenticador, sesiones } = preparar();
    sesiones.validar.mockResolvedValue({
      id: 4,
      usuarioId: 7,
      venceEn: VENCE,
      mfaVerificado: false,
      aceptacionesVigentes: true,
    });
    await expect(autenticador.autenticar(solicitud())).resolves.toBeDefined();
  });
});
