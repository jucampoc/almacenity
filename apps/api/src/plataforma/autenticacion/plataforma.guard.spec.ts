import {
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  CLAVE_ANTES_DE_MFA,
  CLAVE_AUDITA_SIN_PERMISO,
  CLAVE_CUENTA_PROPIA_PLATAFORMA,
  CLAVE_PERMISO_PLATAFORMA,
  CLAVE_RUTA_PLATAFORMA,
  CLAVE_SIN_SESION_PLATAFORMA,
} from '../../comun/decoradores/plataforma.decorator';
import type { AutenticacionPlataformaService } from './autenticacion-plataforma.service';
import { NOMBRE_COOKIE_SEGURA } from './cookie-sesion';
import { CODIGO_MFA_PENDIENTE } from './mensajes-plataforma';
import { leerOrigenPlataforma } from './origen-plataforma';
import type { OrigenPlataformaService } from './origen-plataforma.service';
import { esRutaDePlataforma } from '../../comun/decoradores/plataforma.decorator';
import { PlataformaGuard } from './plataforma.guard';
import type { SesionPlataformaActual, SolicitudPlataforma } from './solicitud-plataforma';

const ORIGEN = 'https://admin.almacenity.co';
const IDENTIFICADOR = 'A'.repeat(43);

interface Caso {
  marcas?: Record<string, boolean | string>;
  permisos?: string[] | Error;
  ruta?: string;
  host?: string;
  metodo?: string;
  origen?: string;
  cookie?: string;
  sesion?: Partial<SesionPlataformaActual> | null;
  configurado?: boolean;
}

function preparar(caso: Caso) {
  const marcas = caso.marcas ?? {};
  const reflector = {
    getAllAndOverride: function (clave: string) {
      return marcas[clave];
    },
  } as unknown as Reflector;
  const origen = caso.configurado === false ? null : leerOrigenPlataforma(ORIGEN, true);
  const origenes = {
    origen,
    esHostReservado: function (host: string) {
      return origen !== null && host === origen.host;
    },
    esOrigenPermitido: function (valor: unknown) {
      return origen !== null && valor === origen.origen;
    },
  } as unknown as OrigenPlataformaService;
  const validadas: (string | null)[] = [];
  const consultasPermisos: number[] = [];
  const auditados: unknown[] = [];
  const autenticacion = {
    auditarSinPermiso: function (sesion: SesionPlataformaActual, accion: string, objeto: unknown) {
      auditados.push([sesion.operadorId, accion, objeto]);
      return Promise.resolve();
    },
    permisos: function (sesion: SesionPlataformaActual) {
      consultasPermisos.push(sesion.operadorId);
      return caso.permisos instanceof Error
        ? Promise.reject(caso.permisos)
        : Promise.resolve(caso.permisos ?? []);
    },
    validarSesion: function (identificador: string | null) {
      validadas.push(identificador);
      if (identificador === null || caso.sesion === null || caso.sesion === undefined) {
        return Promise.resolve(null);
      }
      return Promise.resolve({
        operadorId: 1,
        versionCredencial: 1,
        mfaCompletado: false,
        venceEn: new Date(),
        identificador,
        ...caso.sesion,
      });
    },
  } as unknown as AutenticacionPlataformaService;
  const solicitud = {
    params: { id: '21' },
    path: caso.ruta ?? '/api/plataforma/sesion',
    hostname: caso.host ?? 'admin.almacenity.co',
    method: caso.metodo ?? 'GET',
    headers: {
      origin: caso.origen,
      cookie: caso.cookie,
    },
  } as unknown as SolicitudPlataforma;
  const contexto = {
    getHandler: function () {
      return function () {};
    },
    getClass: function () {
      return class {};
    },
    switchToHttp: function () {
      return {
        getRequest: function () {
          return solicitud;
        },
      };
    },
  } as unknown as ExecutionContext;
  const guard = new PlataformaGuard(reflector, origenes, autenticacion);
  return { guard, contexto, solicitud, validadas, consultasPermisos, auditados };
}

const MARCADA = { [CLAVE_RUTA_PLATAFORMA]: true };
const COOKIE = `${NOMBRE_COOKIE_SEGURA}=${IDENTIFICADOR}`;

describe('PlataformaGuard', function () {
  it('no interviene en rutas de empresa sin la marca', async function () {
    const { guard, contexto, validadas } = preparar({ ruta: '/api/seguridad/perfil' });

    await expect(guard.canActivate(contexto)).resolves.toBe(true);
    expect(validadas).toEqual([]);
  });

  it.each(['/api/plataforma/otra', '/API/Plataforma', '/api//plataforma/x'])(
    'una ruta %s sin la marca responde 404',
    async function (ruta) {
      const { guard, contexto } = preparar({ ruta });

      await expect(guard.canActivate(contexto)).rejects.toBeInstanceOf(NotFoundException);
    },
  );

  it('una ruta marcada fuera de /api/plataforma responde 404', async function () {
    const { guard, contexto } = preparar({ marcas: MARCADA, ruta: '/api/seguridad/x' });

    await expect(guard.canActivate(contexto)).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each(['principal.almacenity.co', 'almacenity.co', 'localhost', 'admin.otro.co'])(
    'en el host %s responde 404 aunque tenga sesión',
    async function (host) {
      const { guard, contexto, validadas } = preparar({
        marcas: MARCADA,
        host,
        cookie: COOKIE,
        sesion: { mfaCompletado: true },
      });

      await expect(guard.canActivate(contexto)).rejects.toBeInstanceOf(NotFoundException);
      expect(validadas).toEqual([]);
    },
  );

  it('sin PLATAFORMA_ORIGEN las rutas de plataforma responden 404', async function () {
    const { guard, contexto } = preparar({ marcas: MARCADA, configurado: false });

    await expect(guard.canActivate(contexto)).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each([undefined, 'https://principal.almacenity.co', 'null', 'http://admin.almacenity.co'])(
    'un POST con Origin %p responde 403 antes de mirar la sesión',
    async function (origen) {
      const { guard, contexto, validadas } = preparar({
        marcas: { ...MARCADA, [CLAVE_SIN_SESION_PLATAFORMA]: true },
        metodo: 'POST',
        origen,
      });

      await expect(guard.canActivate(contexto)).rejects.toBeInstanceOf(ForbiddenException);
      expect(validadas).toEqual([]);
    },
  );

  it('una ruta sin sesión pasa con el origen correcto y no valida cookies', async function () {
    const { guard, contexto, validadas } = preparar({
      marcas: { ...MARCADA, [CLAVE_SIN_SESION_PLATAFORMA]: true },
      metodo: 'POST',
      origen: ORIGEN,
      cookie: COOKIE,
    });

    await expect(guard.canActivate(contexto)).resolves.toBe(true);
    expect(validadas).toEqual([]);
  });

  it.each([undefined, `otra=${IDENTIFICADOR}`, `${COOKIE}; ${COOKIE}`])(
    'sin una cookie válida (%p) responde 401',
    async function (cookie) {
      const { guard, contexto } = preparar({ marcas: MARCADA, cookie, sesion: {} });

      await expect(guard.canActivate(contexto)).rejects.toBeInstanceOf(UnauthorizedException);
    },
  );

  it('una sesión que la base rechaza responde 401', async function () {
    const { guard, contexto, validadas } = preparar({
      marcas: MARCADA,
      cookie: COOKIE,
      sesion: null,
    });

    await expect(guard.canActivate(contexto)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(validadas).toEqual([IDENTIFICADOR]);
  });

  it('sin MFA completo deniega por defecto con un código estable', async function () {
    const { guard, contexto } = preparar({ marcas: MARCADA, cookie: COOKIE, sesion: {} });

    const error = await guard.canActivate(contexto).catch(function (excepcion: unknown) {
      return excepcion;
    });

    expect(error).toBeInstanceOf(ForbiddenException);
    expect((error as ForbiddenException).getResponse()).toMatchObject({
      statusCode: 403,
      codigo: CODIGO_MFA_PENDIENTE,
    });
  });

  it('sin MFA completo pasa solo en las rutas marcadas como previas al MFA', async function () {
    const { guard, contexto, solicitud } = preparar({
      marcas: { ...MARCADA, [CLAVE_ANTES_DE_MFA]: true },
      cookie: COOKIE,
      sesion: {},
    });

    await expect(guard.canActivate(contexto)).resolves.toBe(true);
    expect(solicitud.sesionPlataforma?.identificador).toBe(IDENTIFICADOR);
  });

  it('con MFA completo una ruta de la cuenta propia pasa sin consultar permisos', async function () {
    const { guard, contexto, solicitud, consultasPermisos } = preparar({
      marcas: { ...MARCADA, [CLAVE_CUENTA_PROPIA_PLATAFORMA]: true },
      cookie: COOKIE,
      sesion: { mfaCompletado: true, operadorId: 7 },
    });

    await expect(guard.canActivate(contexto)).resolves.toBe(true);
    expect(solicitud.sesionPlataforma).toMatchObject({ operadorId: 7, mfaCompletado: true });
    expect(consultasPermisos).toEqual([]);
  });

  it.each([
    ['sin permiso declarado', undefined, ['plataforma.empresas.ver']],
    ['con un permiso fuera del catálogo', 'permisos.administrar', ['permisos.administrar']],
    ['sin el permiso declarado', 'plataforma.empresas.ver', ['plataforma.empresas.crear']],
    ['sin permisos', 'plataforma.empresas.ver', []],
  ])('con MFA completo, %s, deniega con 403', async function (_caso, requerido, permisos) {
    const { guard, contexto } = preparar({
      marcas: { ...MARCADA, ...(requerido ? { [CLAVE_PERMISO_PLATAFORMA]: requerido } : {}) },
      cookie: COOKIE,
      sesion: { mfaCompletado: true },
      permisos,
    });

    await expect(guard.canActivate(contexto)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('sin MFA completo no consulta permisos aunque la ruta declare uno', async function () {
    const { guard, contexto, consultasPermisos } = preparar({
      marcas: { ...MARCADA, [CLAVE_PERMISO_PLATAFORMA]: 'plataforma.empresas.ver' },
      cookie: COOKIE,
      sesion: {},
      permisos: ['plataforma.empresas.ver'],
    });

    await expect(guard.canActivate(contexto)).rejects.toBeInstanceOf(ForbiddenException);
    expect(consultasPermisos).toEqual([]);
  });

  it('con MFA completo y el permiso declarado pasa', async function () {
    const { guard, contexto, consultasPermisos } = preparar({
      marcas: { ...MARCADA, [CLAVE_PERMISO_PLATAFORMA]: 'plataforma.empresas.ver' },
      cookie: COOKIE,
      sesion: { mfaCompletado: true, operadorId: 7 },
      permisos: ['plataforma.empresas.ver'],
    });

    await expect(guard.canActivate(contexto)).resolves.toBe(true);
    expect(consultasPermisos).toEqual([7]);
  });

  it.each([
    ['reenvio_aviso', [[7, 'reenvio_aviso', '21']]],
    ['cierre_aviso', [[7, 'cierre_aviso', '21']]],
    [false, []],
  ])(
    'sin el permiso solo audita las rutas marcadas (%s) y siempre rechaza (D197, D209)',
    async function (marcada, esperados) {
      const { guard, contexto, auditados } = preparar({
        marcas: {
          ...MARCADA,
          [CLAVE_PERMISO_PLATAFORMA]: 'plataforma.avisos_vinculo.reenviar',
          [CLAVE_AUDITA_SIN_PERMISO]: marcada,
        },
        cookie: COOKIE,
        sesion: { mfaCompletado: true, operadorId: 7 },
        permisos: ['plataforma.reclamos.ver'],
      });

      await expect(guard.canActivate(contexto)).rejects.toBeInstanceOf(ForbiddenException);
      expect(auditados).toEqual(esperados);
    },
  );

  it('si no se pueden leer los permisos no deja pasar', async function () {
    const { guard, contexto } = preparar({
      marcas: { ...MARCADA, [CLAVE_PERMISO_PLATAFORMA]: 'plataforma.empresas.ver' },
      cookie: COOKIE,
      sesion: { mfaCompletado: true },
      permisos: new Error('base caída'),
    });

    await expect(guard.canActivate(contexto)).rejects.toBeInstanceOf(Error);
  });
});

describe('esRutaDePlataforma', function () {
  it('reconoce solo el prefijo /api/plataforma', function () {
    expect(esRutaDePlataforma('/api/plataforma')).toBe(true);
    expect(esRutaDePlataforma('/api/plataforma/sesion')).toBe(true);
    expect(esRutaDePlataforma('/api/plataformas')).toBe(false);
    expect(esRutaDePlataforma('/api/seguridad/plataforma')).toBe(false);
    expect(esRutaDePlataforma(undefined)).toBe(false);
  });
});
