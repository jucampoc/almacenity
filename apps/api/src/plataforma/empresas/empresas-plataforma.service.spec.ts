import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { CanalInvitacionesSimulado } from '../invitaciones/canal-invitaciones';
import type { LimitesInvitacionesService } from '../limites/limites-invitaciones.service';
import { calcularHashToken } from '../verificacion-correo/token-verificacion';
import type { EmpresasPlataformaRepository } from './empresas-plataforma.repository';
import { EmpresasPlataformaService, enlaceDeInvitacion } from './empresas-plataforma.service';
import { esCodigoEmpresaValido } from './codigo-empresa';

const SESION = { identificador: 'sesion', operadorId: 1 } as unknown as SesionPlataformaActual;
const CONFIGURACION = {
  get: function () {
    return 'almacenity.co';
  },
  getOrThrow: function () {
    return 'https://admin.almacenity.co';
  },
} as unknown as ConfigService;
const LIMITES = {
  registrarEmision: function () {
    return Promise.resolve();
  },
} as unknown as LimitesInvitacionesService;

function servicio(
  repositorio: Partial<EmpresasPlataformaRepository>,
  canal: CanalInvitacionesSimulado | null = new CanalInvitacionesSimulado(),
) {
  return new EmpresasPlataformaService(
    repositorio as EmpresasPlataformaRepository,
    LIMITES,
    CONFIGURACION,
    canal,
  );
}

describe('EmpresasPlataformaService (alta e invitación)', function () {
  it('arma el enlace en el subdominio con el esquema y puerto del origen de plataforma', function () {
    expect(enlaceDeInvitacion('https://admin.almacenity.co', 'Almacenity.co', 'bodega', 't')).toBe(
      'https://bodega.almacenity.co/invitacion#t',
    );
    expect(enlaceDeInvitacion('http://admin.localhost:5173', '', 'bodega', 't')).toBe(
      'http://bodega.localhost:5173/invitacion#t',
    );
  });

  it('sin canal de invitaciones el alta y la invitación responden 503 sin llamar a la base', async function () {
    const crear = jest.fn();
    const emitir = jest.fn();
    const sinCanal = servicio({ crear, emitirInvitacion: emitir }, null);
    await expect(
      sinCanal.crear(SESION, { nombre: 'Bodega', identificador: 'bodega' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(sinCanal.invitarDueno(SESION, 2, '3000000000', '1.1.1.1')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(crear).not.toHaveBeenCalled();
    expect(emitir).not.toHaveBeenCalled();
  });

  it('normaliza y traduce cada resultado de crear_empresa', async function () {
    const crear = jest.fn().mockResolvedValue({ resultado: 'creada', empresaId: 7 });
    const buscar = jest.fn().mockResolvedValue({ id: 7, codigoEmpresa: 'bodega' });
    expect(
      await servicio({ crear, buscar }).crear(SESION, {
        nombre: ' Bodega ',
        identificador: ' BODEGA ',
      }),
    ).toEqual({
      id: 7,
      nombre: 'Bodega',
      identificador: 'bodega',
      subdominio: 'bodega',
      codigoEmpresa: 'bodega',
    });
    expect(buscar).toHaveBeenCalledWith(7);
    expect((crear.mock.calls[0] as string[]).slice(1)).toEqual(['Bodega', 'bodega', 'bodega']);
    for (const [resultado, tipo] of [
      ['invalida', BadRequestException],
      ['ocupada', ConflictException],
    ] as const) {
      await expect(
        servicio({ crear: jest.fn().mockResolvedValue({ resultado, empresaId: null }) }).crear(
          SESION,
          { nombre: 'B', identificador: 'b' },
        ),
      ).rejects.toBeInstanceOf(tipo);
    }
    await expect(
      servicio({ crear: jest.fn().mockResolvedValue(null) }).crear(SESION, {
        nombre: 'B',
        identificador: 'b',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('envía el token por el canal, guarda solo su hash y no lo devuelve', async function () {
    const canal = new CanalInvitacionesSimulado();
    const venceEn = new Date();
    const emitir = jest
      .fn()
      .mockResolvedValue({ resultado: 'emitida', venceEn, subdominio: 'bodega' });
    const respuesta = await servicio({ emitirInvitacion: emitir }, canal).invitarDueno(
      SESION,
      2,
      '3000000000',
      '1.1.1.1',
    );
    expect(respuesta).toEqual({ empresaId: 2, venceEn });
    const token = canal.enviadas[0].enlace.split('#')[1];
    expect((emitir.mock.calls[0] as string[])[3]).toBe(calcularHashToken(token));
    expect(JSON.stringify(respuesta)).not.toContain(token);
  });

  it('traduce los demás resultados de la emisión', async function () {
    for (const [resultado, tipo] of [
      ['inexistente', NotFoundException],
      ['con_dueno', ConflictException],
      ['invalida', BadRequestException],
      [null, ForbiddenException],
    ] as const) {
      const emitir = jest
        .fn()
        .mockResolvedValue(resultado ? { resultado, venceEn: null, subdominio: null } : null);
      await expect(
        servicio({ emitirInvitacion: emitir }).invitarDueno(SESION, 2, '3000000000', 'ip'),
      ).rejects.toBeInstanceOf(tipo);
    }
  });
});

describe('EmpresasPlataformaService (estado operativo)', function () {
  const solicitud = { motivo: ' Falta de pago ', versionEsperada: 0, claveIdempotencia: 'c' };

  it('la empresa interna se rechaza en el servicio sin llamar a la función', async function () {
    const cambiarEstado = jest.fn();
    const buscar = jest.fn().mockResolvedValue({ id: 1, interna: true });
    await expect(
      servicio({ buscar, cambiarEstado }).cambiarEstado(SESION, 1, 'suspendida', solicitud),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(cambiarEstado).not.toHaveBeenCalled();
  });

  it('suspender una empresa inexistente responde 404 sin llamar a la función', async function () {
    const cambiarEstado = jest.fn();
    await expect(
      servicio({ buscar: jest.fn().mockResolvedValue(null), cambiarEstado }).cambiarEstado(
        SESION,
        9,
        'suspendida',
        solicitud,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(cambiarEstado).not.toHaveBeenCalled();
  });

  it('envía el motivo normalizado y traduce cada resultado', async function () {
    const buscar = jest.fn().mockResolvedValue({ id: 2, interna: false });
    const cambiarEstado = jest
      .fn()
      .mockResolvedValue({ resultado: 'cambiado', estado: 'suspendida', version: 1 });
    expect(
      await servicio({ buscar, cambiarEstado }).cambiarEstado(SESION, 2, 'suspendida', solicitud),
    ).toEqual({ id: 2, estadoOperativo: 'suspendida', versionEstado: 1, repetido: false });
    expect((cambiarEstado.mock.calls[0] as unknown[])[2]).toEqual({
      nuevo: 'suspendida',
      motivo: 'Falta de pago',
      versionEsperada: 0,
      clave: 'c',
    });
    for (const [resultado, tipo] of [
      ['version', ConflictException],
      ['transicion', ConflictException],
      ['clave_en_uso', ConflictException],
      ['interna', ConflictException],
      ['invalido', BadRequestException],
      ['inexistente', NotFoundException],
    ] as const) {
      await expect(
        servicio({
          buscar,
          cambiarEstado: jest.fn().mockResolvedValue({ resultado, estado: 'activa', version: 0 }),
        }).cambiarEstado(SESION, 2, 'activa', solicitud),
      ).rejects.toBeInstanceOf(tipo);
    }
    await expect(
      servicio({ buscar, cambiarEstado: jest.fn().mockResolvedValue(null) }).cambiarEstado(
        SESION,
        2,
        'activa',
        solicitud,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    const repetido = await servicio({
      buscar,
      cambiarEstado: jest
        .fn()
        .mockResolvedValue({ resultado: 'repetido', estado: 'activa', version: 4 }),
    }).cambiarEstado(SESION, 2, 'activa', solicitud);
    expect(repetido.repetido).toBe(true);
  });
});

describe('EmpresasPlataformaService (código de empresa)', function () {
  it('devuelve el código pendiente como null cuando el alta no lo pudo tomar del subdominio', async function () {
    const crear = jest.fn().mockResolvedValue({ resultado: 'creada', empresaId: 8 });
    const buscar = jest.fn().mockResolvedValue({ id: 8, codigoEmpresa: null });
    expect(
      await servicio({ crear, buscar }).crear(SESION, { nombre: 'Corta', identificador: 'ab' }),
    ).toEqual({
      id: 8,
      nombre: 'Corta',
      identificador: 'ab',
      subdominio: 'ab',
      codigoEmpresa: null,
    });
  });

  it.each(['abc', 'bodega-norte', '123', 'a1b', 'a'.repeat(40), `a${'-'.repeat(38)}b`])(
    'acepta el código canónico %s',
    function (codigo) {
      expect(esCodigoEmpresaValido(codigo)).toBe(true);
    },
  );

  it.each([
    '',
    'ab',
    'a'.repeat(41),
    'Bodega',
    'BODEGA',
    '-bodega',
    'bodega-',
    'bo_dega',
    'bo dega',
    'bodéga',
    ' bodega',
    'bodega.co',
    'www',
    'api',
    'admin',
    'app',
    'mail',
    'status',
  ])('rechaza el código %j', function (codigo) {
    expect(esCodigoEmpresaValido(codigo)).toBe(false);
  });

  it('rechaza en el servicio un código inválido o reservado sin llamar a la base', async function () {
    const asignarCodigo = jest.fn();
    for (const codigo of ['Bodega', 'ab', 'admin', 'status', ' bodega']) {
      await expect(
        servicio({ asignarCodigo }).asignarCodigo(SESION, 2, codigo),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(asignarCodigo).not.toHaveBeenCalled();
  });

  it('envía el código sin transformarlo y traduce cada resultado', async function () {
    const asignarCodigo = jest.fn().mockResolvedValue('asignado');
    expect(await servicio({ asignarCodigo }).asignarCodigo(SESION, 2, 'bodega-norte')).toEqual({
      id: 2,
      codigoEmpresa: 'bodega-norte',
      asignado: true,
    });
    expect((asignarCodigo.mock.calls[0] as unknown[]).slice(1)).toEqual([2, 'bodega-norte']);
    expect(
      await servicio({ asignarCodigo: jest.fn().mockResolvedValue('sin_cambios') }).asignarCodigo(
        SESION,
        2,
        'bodega-norte',
      ),
    ).toEqual({ id: 2, codigoEmpresa: 'bodega-norte', asignado: false });
    for (const [resultado, tipo] of [
      ['inexistente', NotFoundException],
      ['invalido', BadRequestException],
      ['ocupado', ConflictException],
      ['retirado', ConflictException],
      ['ya_asignado', ConflictException],
      [null, ForbiddenException],
    ] as const) {
      await expect(
        servicio({ asignarCodigo: jest.fn().mockResolvedValue(resultado) }).asignarCodigo(
          SESION,
          2,
          'bodega-norte',
        ),
      ).rejects.toBeInstanceOf(tipo);
    }
  });
});
