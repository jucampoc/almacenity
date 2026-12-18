import type { AlertasService } from '../../comun/alertas/alertas.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  EnvioEnlace,
  EnvioEnlacesService,
} from '../../seguridad/enlaces/envio-enlaces.service';
import type { LimitesEnlacesService } from '../../seguridad/enlaces/limites-enlaces.service';
import type { OrigenCentralService } from '../../seguridad/sesiones/origen-central.service';
import { MENSAJE_INVITACION_ADMINISTRADOR_SOLICITADA } from '../../seguridad/cuentas/mensajes-cuentas';
import { TareasCuentasService } from '../../seguridad/cuentas/tareas-cuentas';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { calcularHashToken } from '../verificacion-correo/token-verificacion';
import type { EmpresasPlataformaRepository } from './empresas-plataforma.repository';
import { EmpresasPlataformaService } from './empresas-plataforma.service';
import { esCodigoEmpresaValido } from './codigo-empresa';

const SESION = { identificador: 'sesion', operadorId: 1 } as unknown as SesionPlataformaActual;
const INVITACION = { nombre: ' Ana Pérez ', correo: ' Ana@Bodega.CO ' };

const tareas = new TareasCuentasService({ emitirAgrupada: jest.fn() } as unknown as AlertasService);

interface Dobles {
  enPausa?: boolean;
  enviados: EnvioEnlace[];
  emisiones: unknown[];
  origen: { origen: string; seguro: boolean } | null;
}

function servicio(
  repositorio: Partial<EmpresasPlataformaRepository>,
  dobles: Dobles = { enviados: [], emisiones: [], origen: null },
) {
  return new EmpresasPlataformaService(
    repositorio as EmpresasPlataformaRepository,
    {
      registrarEmision: function (datos: unknown) {
        dobles.emisiones.push(datos);
        return Promise.resolve();
      },
    } as unknown as LimitesEnlacesService,
    { origen: dobles.origen } as unknown as OrigenCentralService,
    {
      exigirSinPausa: function () {
        return dobles.enPausa ? Promise.reject(new Error('en pausa')) : Promise.resolve();
      },
      enviar: function (envio: EnvioEnlace) {
        dobles.enviados.push(envio);
        return Promise.resolve();
      },
    } as unknown as EnvioEnlacesService,
    tareas,
  );
}

function conCentral(): Dobles {
  return {
    enviados: [],
    emisiones: [],
    origen: { origen: 'https://app.almacenity.co', seguro: true },
  };
}

describe('EmpresasPlataformaService (alta e invitación)', function () {
  it('con el correo en pausa no emite la invitación ni gasta límites (D205)', async function () {
    const dobles = { ...conCentral(), enPausa: true };
    const invitarPrimerAdministrador = jest.fn();
    await expect(
      servicio({ invitarPrimerAdministrador }, dobles).invitarDueno(
        SESION,
        3,
        { nombre: 'Ana', correo: 'ana@bodega.test' },
        '203.0.113.7',
      ),
    ).rejects.toThrow('en pausa');
    expect(invitarPrimerAdministrador).not.toHaveBeenCalled();
    expect(dobles.emisiones).toEqual([]);
    expect(dobles.enviados).toEqual([]);
  });

  it('sin CENTRAL_ORIGEN la invitación responde 503 sin llamar a la base', async function () {
    const invitar = jest.fn();
    await expect(
      servicio({ invitarPrimerAdministrador: invitar }).invitarDueno(SESION, 2, INVITACION, 'ip'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(invitar).not.toHaveBeenCalled();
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

  it('envía el enlace central al correo, guarda solo el hash del token y no lo devuelve', async function () {
    const dobles = conCentral();
    const venceEn = new Date();
    const invitar = jest.fn().mockResolvedValue({
      resultado: 'emitida',
      venceEn,
      codigoEmpresa: 'bodega',
      correoDestino: 'ana@bodega.co',
    });
    const respuesta = await servicio({ invitarPrimerAdministrador: invitar }, dobles).invitarDueno(
      SESION,
      2,
      INVITACION,
      '1.1.1.1',
    );
    expect(respuesta).toEqual({ mensaje: MENSAJE_INVITACION_ADMINISTRADOR_SOLICITADA });
    await tareas.esperar();
    const argumentos = invitar.mock.calls[0] as unknown[];
    expect(argumentos.slice(1, 4)).toEqual([2, 'Ana Pérez', 'ana@bodega.co']);
    expect(dobles.emisiones).toEqual([
      {
        proposito: 'invitacion_primer_administrador',
        ip: '1.1.1.1',
        empresaId: 2,
        correo: 'ana@bodega.co',
      },
    ]);
    const enviado = dobles.enviados[0];
    expect(enviado).toMatchObject({
      proposito: 'invitacion_primer_administrador',
      destinatario: 'ana@bodega.co',
      base: 'https://app.almacenity.co/activar-cuenta?empresa=bodega',
    });
    expect(argumentos[4]).toBe(calcularHashToken(enviado.token));
    expect(JSON.stringify(respuesta)).not.toContain(enviado.token);
  });

  it('con un correo en uso responde lo mismo que con uno libre y no envía nada (D247)', async function () {
    const dobles = conCentral();
    const invitar = jest.fn().mockResolvedValue({ resultado: 'correo_en_uso' });
    await expect(
      servicio({ invitarPrimerAdministrador: invitar }, dobles).invitarDueno(
        SESION,
        2,
        INVITACION,
        'ip',
      ),
    ).resolves.toEqual({ mensaje: MENSAJE_INVITACION_ADMINISTRADOR_SOLICITADA });
    await tareas.esperar();
    expect(dobles.emisiones).toHaveLength(1);
    expect(dobles.enviados).toEqual([]);
  });

  it('traduce los demás resultados de la emisión sin enviar nada', async function () {
    for (const [resultado, tipo] of [
      ['inexistente', NotFoundException],
      ['con_dueno', ConflictException],
      ['sin_codigo', ConflictException],
      ['invalida', BadRequestException],
      [null, ForbiddenException],
    ] as const) {
      const dobles = conCentral();
      const invitar = jest
        .fn()
        .mockResolvedValue(
          resultado ? { resultado, venceEn: null, codigoEmpresa: null, correoDestino: null } : null,
        );
      await expect(
        servicio({ invitarPrimerAdministrador: invitar }, dobles).invitarDueno(
          SESION,
          2,
          INVITACION,
          'ip',
        ),
      ).rejects.toBeInstanceOf(tipo);
      expect(dobles.enviados).toEqual([]);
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

describe('EmpresasPlataformaService (listado y ficha)', function () {
  it('normaliza el nombre buscado y pasa el estado pedido', async function () {
    const listar = jest.fn().mockResolvedValue([]);
    const empresas = servicio({ listar });
    await empresas.listar({ nombre: '  Bodega  ', estado: 'suspendida' });
    await empresas.listar({ suscripcion: 'con_suscripcion' });
    expect(listar.mock.calls).toEqual([
      ['Bodega', 'suspendida', null],
      ['', null, 'con_suscripcion'],
    ]);
  });

  it('una empresa inexistente o un identificador fuera de rango responde 404', async function () {
    const buscar = jest.fn().mockResolvedValue(null);
    const empresas = servicio({ buscar });
    await expect(empresas.obtener(9)).rejects.toBeInstanceOf(NotFoundException);
    await expect(empresas.obtener(2_147_483_648)).rejects.toBeInstanceOf(NotFoundException);
    expect(buscar.mock.calls).toEqual([[9]]);
  });

  it('si la base no responde, el listado y la ficha responden 503', async function () {
    const caida = jest.fn().mockRejectedValue(new Error('sin conexión'));
    const empresas = servicio({ listar: caida, buscar: caida });
    await expect(empresas.listar({})).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(empresas.obtener(1)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

describe('EmpresasPlataformaService (suscripción)', function () {
  it('traduce el registro y su repetición', async function () {
    const registrarSuscripcion = jest
      .fn()
      .mockResolvedValueOnce('registrada')
      .mockResolvedValueOnce('sin_cambios');
    const empresas = servicio({ registrarSuscripcion });
    await expect(empresas.registrarSuscripcion(SESION, 3, 2)).resolves.toEqual({
      id: 3,
      planId: 2,
      registrada: true,
    });
    await expect(empresas.registrarSuscripcion(SESION, 3, 2)).resolves.toMatchObject({
      registrada: false,
    });
  });

  it.each([
    ['con_otro_plan', ConflictException],
    ['interna', ConflictException],
    ['plan_inexistente', BadRequestException],
    ['inexistente', NotFoundException],
    [null, ForbiddenException],
  ])('con %s responde el error que corresponde', async function (resultado, error) {
    const registrarSuscripcion = jest.fn().mockResolvedValue(resultado);
    await expect(
      servicio({ registrarSuscripcion }).registrarSuscripcion(SESION, 3, 2),
    ).rejects.toBeInstanceOf(error);
  });
});
