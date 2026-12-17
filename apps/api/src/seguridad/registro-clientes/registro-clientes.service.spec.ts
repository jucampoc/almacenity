import type { AlertasService } from '../../comun/alertas/alertas.service';
import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ActivacionService } from '../cuentas/activacion.service';
import type { CentralCuentasService } from '../cuentas/central-cuentas.service';
import type { CuentasRepository } from '../cuentas/cuentas.repository';
import {
  MENSAJE_TEXTOS_CAMBIARON,
  MENSAJE_TEXTOS_NO_CONFIGURADOS,
} from '../cuentas/mensajes-cuentas';
import { TareasCuentasService } from '../cuentas/tareas-cuentas';
import type { TextosLegalesService } from '../cuentas/textos-legales';
import * as contrasenas from '../contrasenas/contrasena-cuenta';
import type { EnlacesCuentaService } from '../enlaces/enlaces-cuenta.service';
import type { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import { MENSAJE_ENLACE_NO_VALIDO, MENSAJE_ENVIO_NO_DISPONIBLE } from '../enlaces/mensajes-enlaces';
import type { LimitesCuentasService } from '../limites-cuentas/limites-cuentas.service';
import type { RegistroClientesRepository } from './registro-clientes.repository';
import { RegistroClientesService } from './registro-clientes.service';
import {
  generarCodigoRegistro,
  hashCodigoRegistro,
  MENSAJE_REGISTRO_SOLICITADO,
} from './reglas-registro-clientes';

const TX = { tx: true };
const CORREO = 'ana@correo.test';
const VENCE = new Date('2027-01-01T00:10:00Z');
const CONTEXTO = {
  hostname: 'app',
  origen: 'o',
  ip: '203.0.113.9',
  agente: '',
  cookies: undefined,
};
const TEXTOS = [
  { finalidad: 'terminos', version: 't1', url: 'https://x.test/t' },
  { finalidad: 'aviso_tratamiento', version: 'a1', url: 'https://x.test/a' },
];

describe('reglas del código de reclamo y separación', function () {
  it('genera seis dígitos y el hash depende de la empresa y la cuenta', function () {
    for (let i = 0; i < 50; i += 1) {
      expect(generarCodigoRegistro()).toMatch(/^[0-9]{6}$/);
    }
    expect(hashCodigoRegistro(1, 2, '123456')).not.toBe(hashCodigoRegistro(2, 2, '123456'));
    expect(hashCodigoRegistro(1, 2, '123456')).not.toBe(hashCodigoRegistro(1, 3, '123456'));
    expect(hashCodigoRegistro(1, 2, '123456')).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('RegistroClientesService', function () {
  const repositorio = {
    enEmpresa: jest.fn(),
    bloquearCuentaPorCorreo: jest.fn(),
    correoOcupado: jest.fn(),
    rolCliente: jest.fn(),
    crearPendiente: jest.fn(),
  };
  const enlaces = { emitir: jest.fn(), destinatario: jest.fn(), consumir: jest.fn() };
  const cuentas = {
    registrarAceptaciones: jest.fn(),
    activar: jest.fn(),
    fijarDatosActivacion: jest.fn(),
  };
  const central = { exigir: jest.fn(), empresa: jest.fn(), baseEnlace: jest.fn() };
  const activacion = { continuar: jest.fn() };
  const limites = {
    exigir: jest.fn(),
    registrarSolicitud: jest.fn(),
    registrarFallo: jest.fn(),
    registrarExito: jest.fn(),
  };
  const envio = {
    disponible: jest.fn(),
    enviar: jest.fn(),
    avisar: jest.fn(),
    exigirSinPausa: jest.fn(),
  };
  const textos: {
    textos: unknown;
    promociones: unknown;
    version: (finalidad: string) => string | null;
  } = {
    textos: TEXTOS,
    promociones: { canal: 'correo', version: 'p1', url: 'https://x.test/p' },
    version: function (finalidad: string) {
      return finalidad === 'terminos' ? 't1' : 'a1';
    },
  };
  let tareas: TareasCuentasService;
  let servicio: RegistroClientesService;

  const verificacion = {
    codigoEmpresa: 'tienda',
    token: 't'.repeat(43),
    nombre: ' Ana ',
    contrasena: 'secreta-123',
    aceptaciones: { terminos: 't1', avisoTratamiento: 'a1' },
  };

  beforeEach(function () {
    for (const grupo of [repositorio, enlaces, cuentas, central, activacion, limites, envio]) {
      for (const simulado of Object.values(grupo)) {
        simulado.mockReset();
      }
    }
    textos.textos = TEXTOS;
    repositorio.enEmpresa.mockImplementation(function (
      _empresa: number,
      operacion: (tx: unknown) => Promise<unknown>,
    ) {
      return operacion(TX);
    });
    envio.disponible.mockReturnValue(true);
    central.exigir.mockReturnValue(true);
    central.empresa.mockResolvedValue({ id: 4, codigoEmpresa: 'tienda' });
    central.baseEnlace.mockReturnValue('https://app.x.test/confirmar-registro?empresa=tienda');
    enlaces.emitir.mockResolvedValue({ token: 'secreto', correo: CORREO, venceEn: VENCE });
    enlaces.destinatario.mockResolvedValue(CORREO);
    enlaces.consumir.mockResolvedValue({
      usuarioId: 40,
      proposito: 'registro_cliente',
      correo: CORREO,
    });
    cuentas.activar.mockResolvedValue(true);
    activacion.continuar.mockResolvedValue({ respuesta: { codigoEmpresa: 'tienda' }, cookie: 'c' });
    tareas = new TareasCuentasService({ emitirAgrupada: jest.fn() } as unknown as AlertasService);
    servicio = new RegistroClientesService(
      central as unknown as CentralCuentasService,
      textos as unknown as TextosLegalesService,
      repositorio as unknown as RegistroClientesRepository,
      enlaces as unknown as EnlacesCuentaService,
      cuentas as unknown as CuentasRepository,
      activacion as unknown as ActivacionService,
      limites as unknown as LimitesCuentasService,
      tareas,
      envio as unknown as EnvioEnlacesService,
    );
  });

  it('sin textos legales configurados responde 503 y no registra nada (D138, D140)', async function () {
    textos.textos = null;

    await expect(
      servicio.registrar({ codigoEmpresa: 'tienda', correo: 'a@b.test' }, CONTEXTO),
    ).rejects.toThrow(new ServiceUnavailableException(MENSAJE_TEXTOS_NO_CONFIGURADOS));
    expect(limites.registrarSolicitud).not.toHaveBeenCalled();
  });

  it('con el correo en pausa no crea la cuenta pendiente ni el enlace, ni gasta límites (D205)', async function () {
    envio.exigirSinPausa.mockRejectedValue(new Error('en pausa'));
    await expect(
      servicio.registrar({ codigoEmpresa: 'tienda', correo: 'ana@correo.test' }, CONTEXTO),
    ).rejects.toThrow('en pausa');
    expect(limites.registrarSolicitud).not.toHaveBeenCalled();
    expect(repositorio.enEmpresa).not.toHaveBeenCalled();
    expect(enlaces.emitir).not.toHaveBeenCalled();
  });

  it('crea una cuenta pendiente de esa empresa y envía un enlace, con respuesta genérica', async function () {
    repositorio.bloquearCuentaPorCorreo.mockResolvedValue(null);
    repositorio.rolCliente.mockResolvedValue(6);
    repositorio.crearPendiente.mockResolvedValue(40);

    const respuesta = await servicio.registrar(
      {
        codigoEmpresa: 'Tienda',
        correo: ' Ana@Correo.test ',
      },
      CONTEXTO,
    );
    await tareas.esperar();

    expect(respuesta).toEqual({ mensaje: MENSAJE_REGISTRO_SOLICITADO });
    expect(limites.registrarSolicitud).toHaveBeenCalledWith(
      { operacion: 'registro_cliente', ip: CONTEXTO.ip, empresa: 'tienda', correo: CORREO },
      true,
    );
    expect(repositorio.crearPendiente).toHaveBeenCalledWith(TX, 4, 6, CORREO);
    expect(enlaces.emitir).toHaveBeenCalledWith(
      { empresaId: 4, usuarioId: 40, proposito: 'registro_cliente' },
      TX,
    );
    expect(envio.enviar).toHaveBeenCalledWith({
      proposito: 'registro_cliente',
      destinatario: CORREO,
      base: 'https://app.x.test/confirmar-registro?empresa=tienda',
      token: 'secreto',
      venceEn: VENCE,
    });
    expect(envio.avisar).not.toHaveBeenCalled();
  });

  it('con una cuenta activa del mismo correo no crea otra: solo avisa a ese correo', async function () {
    repositorio.bloquearCuentaPorCorreo.mockResolvedValue({
      id: 3,
      clase: 'cliente',
      activadaEn: new Date(),
    });

    const respuesta = await servicio.registrar(
      {
        codigoEmpresa: 'tienda',
        correo: 'ana@correo.test',
      },
      CONTEXTO,
    );
    await tareas.esperar();

    expect(respuesta).toEqual({ mensaje: MENSAJE_REGISTRO_SOLICITADO });
    expect(repositorio.crearPendiente).not.toHaveBeenCalled();
    expect(envio.enviar).not.toHaveBeenCalled();
    expect(envio.avisar).toHaveBeenCalledWith('registro_existente', 'ana@correo.test');
  });

  it('con una dirección de recuperación de otra cuenta responde igual, no crea la cuenta y solo avisa (D246)', async function () {
    repositorio.bloquearCuentaPorCorreo.mockResolvedValue(null);
    repositorio.correoOcupado.mockResolvedValue(true);

    const respuesta = await servicio.registrar(
      { codigoEmpresa: 'tienda', correo: CORREO },
      CONTEXTO,
    );
    await tareas.esperar();

    expect(respuesta).toEqual({ mensaje: MENSAJE_REGISTRO_SOLICITADO });
    expect(repositorio.correoOcupado).toHaveBeenCalledWith(TX, 4, CORREO);
    expect(repositorio.crearPendiente).not.toHaveBeenCalled();
    expect(enlaces.emitir).not.toHaveBeenCalled();
    expect(envio.avisar).toHaveBeenCalledWith('direccion_no_disponible', CORREO);
  });

  it('con un código de empresa desconocido responde igual y no hace nada', async function () {
    central.empresa.mockResolvedValue(null);

    const respuesta = await servicio.registrar(
      {
        codigoEmpresa: 'otra',
        correo: 'ana@correo.test',
      },
      CONTEXTO,
    );
    await tareas.esperar();

    expect(respuesta).toEqual({ mensaje: MENSAJE_REGISTRO_SOLICITADO });
    expect(repositorio.enEmpresa).not.toHaveBeenCalled();
  });

  it('rechaza versiones de textos distintas de las vigentes', async function () {
    await expect(
      servicio.verificar(
        { ...verificacion, aceptaciones: { terminos: 'viejo', avisoTratamiento: 'a1' } },
        CONTEXTO,
      ),
    ).rejects.toThrow(new ConflictException(MENSAJE_TEXTOS_CAMBIARON));
    expect(repositorio.enEmpresa).not.toHaveBeenCalled();
  });

  it.each([
    ['un enlace desconocido', null, { id: 4, codigoEmpresa: 'tienda' }],
    ['un código de empresa inexistente', CORREO, null],
  ])('%s solo cuenta por IP y responde igual (D228)', async function (_caso, correo, empresa) {
    enlaces.destinatario.mockResolvedValue(correo);
    central.empresa.mockResolvedValue(empresa);
    await expect(servicio.verificar(verificacion, CONTEXTO)).rejects.toThrow(
      new BadRequestException(MENSAJE_ENLACE_NO_VALIDO),
    );
    expect(limites.registrarFallo.mock.calls).toEqual([
      [{ operacion: 'verificacion_correo', ip: CONTEXTO.ip, empresa: 'tienda', correo: null }],
    ]);
    expect(enlaces.consumir).not.toHaveBeenCalled();
  });

  it('un enlace de la cuenta vencido o ya usado cuenta contra ella y no fija nada (D80, D228)', async function () {
    enlaces.consumir.mockResolvedValue(null);
    await expect(servicio.verificar(verificacion, CONTEXTO)).rejects.toThrow(
      new BadRequestException(MENSAJE_ENLACE_NO_VALIDO),
    );
    expect(limites.registrarFallo).toHaveBeenCalledWith(
      expect.objectContaining({ operacion: 'verificacion_correo', correo: CORREO }),
    );
    expect(cuentas.fijarDatosActivacion).not.toHaveBeenCalled();
    expect(cuentas.activar).not.toHaveBeenCalled();
  });

  it('con la cuenta en su límite no consume el enlace', async function () {
    limites.exigir.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('límite'));
    await expect(servicio.verificar(verificacion, CONTEXTO)).rejects.toThrow('límite');
    expect(enlaces.consumir).not.toHaveBeenCalled();
  });

  it('consume el enlace, registra las aceptaciones, fija el nombre y la contraseña, activa la cuenta y abre la sesión (D168, D228)', async function () {
    await servicio.verificar(verificacion, CONTEXTO);

    expect(enlaces.consumir).toHaveBeenCalledWith(
      { empresaId: 4, proposito: 'registro_cliente', token: verificacion.token },
      TX,
    );
    expect(cuentas.registrarAceptaciones).toHaveBeenCalledWith(TX, 4, 40, [
      { finalidad: 'terminos', version: 't1' },
      { finalidad: 'aviso_tratamiento', version: 'a1' },
    ]);
    const [, , , nombre, hash] = cuentas.fijarDatosActivacion.mock.calls[0] as [
      unknown,
      number,
      number,
      string,
      string,
    ];
    expect(nombre).toBe('Ana');
    expect((await contrasenas.verificarContrasenaCuenta('secreta-123', hash)).valida).toBe(true);
    expect(cuentas.activar).toHaveBeenCalledWith(TX, 4, 40);
    expect(limites.registrarExito).toHaveBeenCalled();
    expect(activacion.continuar).toHaveBeenCalledWith(
      { id: 4, codigoEmpresa: 'tienda' },
      40,
      false,
      hash,
      CONTEXTO,
      true,
    );
  });

  it('repetir un registro pendiente solo emite otro enlace: no crea otra cuenta ni toca nombre o contraseña (D168)', async function () {
    repositorio.bloquearCuentaPorCorreo.mockResolvedValue({
      id: 40,
      clase: 'cliente',
      activadaEn: null,
    });
    await servicio.registrar({ codigoEmpresa: 'tienda', correo: CORREO }, CONTEXTO);
    await tareas.esperar();

    expect(enlaces.emitir).toHaveBeenCalledTimes(1);
    expect(repositorio.crearPendiente).not.toHaveBeenCalled();
    expect(cuentas.fijarDatosActivacion).not.toHaveBeenCalled();
  });

  it('sin proveedor de correo falla cerrado con 503 y no registra nada (D169)', async function () {
    envio.disponible.mockReturnValue(false);

    await expect(
      servicio.registrar({ codigoEmpresa: 'tienda', correo: 'ana@correo.test' }, CONTEXTO),
    ).rejects.toThrow(new ServiceUnavailableException(MENSAJE_ENVIO_NO_DISPONIBLE));
    expect(repositorio.enEmpresa).not.toHaveBeenCalled();
  });
});
