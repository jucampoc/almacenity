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
import {
  EmpresasPlataformaService,
  enlaceDeInvitacion,
  MENSAJE_UNA_SOLA_EMPRESA,
} from './empresas-plataforma.service';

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
    expect(
      await servicio({ crear }).crear(SESION, { nombre: ' Bodega ', identificador: ' BODEGA ' }),
    ).toEqual({ id: 7, nombre: 'Bodega', identificador: 'bodega', subdominio: 'bodega' });
    expect((crear.mock.calls[0] as string[]).slice(1)).toEqual(['Bodega', 'bodega', 'bodega']);
    for (const [resultado, tipo] of [
      ['invalida', BadRequestException],
      ['ocupada', ConflictException],
      ['una_sola_empresa', ConflictException],
    ] as const) {
      await expect(
        servicio({ crear: jest.fn().mockResolvedValue({ resultado, empresaId: null }) }).crear(
          SESION,
          { nombre: 'B', identificador: 'b' },
        ),
      ).rejects.toBeInstanceOf(tipo);
    }
    await expect(
      servicio({
        crear: jest.fn().mockResolvedValue({ resultado: 'una_sola_empresa', empresaId: null }),
      }).crear(SESION, { nombre: 'B', identificador: 'b' }),
    ).rejects.toThrow(MENSAJE_UNA_SOLA_EMPRESA);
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
