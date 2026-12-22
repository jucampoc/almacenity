import { AlertasService } from '../../comun/alertas/alertas.service';
import type { RechazosSoporteService } from '../rechazos-soporte/rechazos-soporte.service';
import { Logger, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { hashearContrasena } from '../../../prisma/aprovisionamiento-operadores';
import type { SesionesPlataformaService } from '../sesiones/sesiones-plataforma.service';
import type {
  AutenticacionPlataformaRepository,
  OperadorParaInicio,
} from './autenticacion-plataforma.repository';
import { AutenticacionPlataformaService } from './autenticacion-plataforma.service';
import {
  PERMISO_DESARROLLADOR_PLATAFORMA,
  PERMISOS_PLATAFORMA,
} from '../permisos/catalogo-permisos-plataforma';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import {
  MENSAJE_CREDENCIALES_PLATAFORMA,
  MENSAJE_PLATAFORMA_NO_DISPONIBLE,
} from './mensajes-plataforma';

const FRASE = 'frase de acceso de la plataforma';
const IDENTIFICADOR = 'B'.repeat(43);
const ANTERIOR = 'C'.repeat(43);
const VENCE = new Date('2026-12-01T22:00:00Z');

interface Opciones {
  operador?: Partial<OperadorParaInicio> | null;
  creada?: boolean;
  versionValidada?: number | null;
  falla?: 'buscar' | 'crear';
  permisos?: string[];
}

describe('AutenticacionPlataformaService', function () {
  let hash: string;

  describe('rechazo de un reenvío sin permiso (D197)', function () {
    const sesion = {
      identificador: IDENTIFICADOR,
      operadorId: 5,
      versionCredencial: 3,
      mfaCompletado: true,
      venceEn: VENCE,
    };
    const auditarReenvioSinPermiso = jest.fn();
    const registrar = jest.fn();
    const servicio = new AutenticacionPlataformaService(
      { auditarReenvioSinPermiso } as unknown as AutenticacionPlataformaRepository,
      {} as SesionesPlataformaService,
      { registrar } as unknown as RechazosSoporteService,
      new AlertasService(),
    );

    beforeEach(function () {
      auditarReenvioSinPermiso.mockReset().mockResolvedValue(undefined);
    });

    it.each(['cierre_aviso', 'reanudacion_cola'] as const)(
      '%s usa su propia auditoría, no la de los reenvíos (D209)',
      async function (accion) {
        registrar.mockReset();
        await servicio.auditarSinPermiso(sesion, accion, '21');
        expect(registrar).toHaveBeenCalledWith(sesion, accion, '21', 'sin_permiso');
        expect(auditarReenvioSinPermiso).not.toHaveBeenCalled();
      },
    );

    it('registra con el hash de la sesión y el número del aviso', async function () {
      await servicio.auditarSinPermiso(sesion, 'reenvio_aviso', '21');
      expect(auditarReenvioSinPermiso).toHaveBeenCalledWith(
        hashDeIdentificadorSesion(IDENTIFICADOR),
        21,
      );
    });

    it.each(['2147483648', 'ana@ejemplo.test', '-1', '', undefined, ['21']])(
      'no registra un identificador que no es un aviso (%j)',
      async function (aviso) {
        await servicio.auditarSinPermiso(sesion, 'reenvio_aviso', aviso);
        expect(auditarReenvioSinPermiso).not.toHaveBeenCalled();
      },
    );

    it('si la auditoría falla no lanza, y el registro no lleva datos', async function () {
      const aviso = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      auditarReenvioSinPermiso.mockRejectedValue(new Error('postgresql://u:clave@h/b'));
      await expect(
        servicio.auditarSinPermiso(sesion, 'reenvio_aviso', '21'),
      ).resolves.toBeUndefined();
      expect(aviso).toHaveBeenCalledTimes(1);
      expect(JSON.parse(aviso.mock.calls[0][0] as string)).toEqual({
        alerta: 'auditoria_no_registrada',
        registro: 'rechazos_reenvio_aviso',
        accion: 'reenvio_aviso',
        codigo: 'sin_permiso',
        fecha: expect.any(String) as string,
      });
      aviso.mockRestore();
    });
  });

  beforeAll(async function () {
    hash = await hashearContrasena(FRASE);
  });

  function preparar(opciones: Opciones = {}) {
    const llamadas: string[] = [];
    const correos: string[] = [];
    const repositorio = {
      buscarParaInicio: function (correo: string) {
        correos.push(correo);
        if (opciones.falla === 'buscar') {
          return Promise.reject(new Error('postgresql://u:clave@h/b'));
        }
        if (opciones.operador === null) {
          return Promise.resolve(null);
        }
        return Promise.resolve({
          id: 5,
          contrasenaHash: hash,
          activo: true,
          correoVerificado: true,
          versionCredencial: 3,
          ...opciones.operador,
        });
      },
      permisos: function () {
        return Promise.resolve(opciones.permisos ?? []);
      },
    } as unknown as AutenticacionPlataformaRepository;
    const sesiones = {
      crear: function (operadorId: number) {
        llamadas.push(`crear:${operadorId}`);
        if (opciones.falla === 'crear') {
          return Promise.reject(new Error('caída'));
        }
        return Promise.resolve(opciones.creada === false ? null : { identificador: IDENTIFICADOR });
      },
      validar: function (identificador: string) {
        llamadas.push(`validar:${identificador.slice(0, 1)}`);
        const version = opciones.versionValidada === undefined ? 3 : opciones.versionValidada;
        return Promise.resolve(
          version === null
            ? null
            : { operadorId: 5, versionCredencial: version, mfaCompletado: false, venceEn: VENCE },
        );
      },
      cerrar: function (identificador: string) {
        llamadas.push(`cerrar:${identificador.slice(0, 1)}`);
        return Promise.resolve(true);
      },
    } as unknown as SesionesPlataformaService;
    return {
      servicio: new AutenticacionPlataformaService(
        repositorio,
        sesiones,
        {} as RechazosSoporteService,
        new AlertasService(),
      ),
      llamadas,
      correos,
    };
  }

  it('con credenciales correctas crea la sesión y la valida contra la versión leída', async function () {
    const { servicio, llamadas, correos } = preparar();

    await expect(servicio.iniciarSesion(' Ana@Plataforma.CO ', FRASE, null)).resolves.toEqual({
      identificador: IDENTIFICADOR,
      venceEn: VENCE,
    });
    expect(correos).toEqual(['ana@plataforma.co']);
    expect(llamadas).toEqual(['crear:5', 'validar:B']);
  });

  it('Google inicia solo la sesión de un operador desarrollador activo y verificado', async function () {
    const { servicio, llamadas, correos } = preparar({
      permisos: [PERMISO_DESARROLLADOR_PLATAFORMA],
    });

    await expect(servicio.iniciarSesionGoogle(' Ana@Plataforma.CO ', null)).resolves.toEqual({
      identificador: IDENTIFICADOR,
      venceEn: VENCE,
    });
    expect(correos).toEqual(['ana@plataforma.co']);
    expect(llamadas).toEqual(['crear:5', 'validar:B']);
  });

  it('rechaza el inicio Google si el operador carece del permiso desarrollador', async function () {
    const { servicio, llamadas } = preparar({ permisos: ['plataforma.empresas.ver'] });

    await expect(servicio.iniciarSesionGoogle('ana@plataforma.co', null)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(llamadas).toEqual([]);
  });

  it('el permiso desarrollador concede en la sesión todos los permisos del catálogo', async function () {
    const { servicio } = preparar({ permisos: ['plataforma.desarrollador'] });
    const sesion = {
      identificador: IDENTIFICADOR,
      operadorId: 5,
      versionCredencial: 3,
      mfaCompletado: true,
      venceEn: VENCE,
    };

    await expect(servicio.permisos(sesion)).resolves.toEqual(
      PERMISOS_PLATAFORMA.filter(function (permiso) {
        return permiso !== 'plataforma.desarrollador';
      }),
    );
  });

  it('cierra la sesión anterior del mismo navegador al iniciar otra', async function () {
    const { servicio, llamadas } = preparar();

    await servicio.iniciarSesion('ana@plataforma.co', FRASE, ANTERIOR);

    expect(llamadas).toEqual(['crear:5', 'validar:B', 'cerrar:C']);
  });

  it.each([
    ['correo inexistente', { operador: null }, FRASE],
    ['contraseña errónea', {}, `${FRASE}!`],
    ['operador inactivo', { operador: { activo: false } }, FRASE],
    ['correo sin verificar', { operador: { correoVerificado: false } }, FRASE],
    ['base que no crea la sesión', { creada: false }, FRASE],
  ])('%s → el mismo 401 genérico', async function (_caso, opciones: Opciones, contrasena) {
    const { servicio } = preparar(opciones);

    const error = await servicio
      .iniciarSesion('ana@plataforma.co', contrasena, null)
      .catch(function (excepcion: unknown) {
        return excepcion;
      });

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect((error as UnauthorizedException).getResponse()).toEqual({
      statusCode: 401,
      message: MENSAJE_CREDENCIALES_PLATAFORMA,
      error: 'Unauthorized',
    });
  });

  it('si la versión cambió entre la lectura y la sesión, la cierra y responde 401', async function () {
    const { servicio, llamadas } = preparar({ versionValidada: 4 });

    await expect(servicio.iniciarSesion('ana@plataforma.co', FRASE, null)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(llamadas).toEqual(['crear:5', 'validar:B', 'cerrar:B']);
  });

  it.each(['buscar', 'crear'] as const)(
    'un fallo de la base al %s responde 503 sin detalles',
    async function (falla) {
      const { servicio } = preparar({ falla });

      const error = await servicio.iniciarSesion('ana@plataforma.co', FRASE, null).catch(function (
        excepcion: unknown,
      ) {
        return excepcion;
      });

      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect(JSON.stringify((error as ServiceUnavailableException).getResponse())).toBe(
        JSON.stringify({
          message: MENSAJE_PLATAFORMA_NO_DISPONIBLE,
          error: 'Service Unavailable',
          statusCode: 503,
        }),
      );
    },
  );
});
