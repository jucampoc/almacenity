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
import type { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import { MENSAJE_ENVIO_NO_DISPONIBLE } from '../enlaces/mensajes-enlaces';
import type { LimitesCuentasService } from '../limites-cuentas/limites-cuentas.service';
import type { RegistroClientesRepository } from './registro-clientes.repository';
import { RegistroClientesService } from './registro-clientes.service';
import {
  esFormatoCodigoRegistro,
  generarCodigoRegistro,
  hashCodigoRegistro,
  MENSAJE_CODIGO_NO_VALIDO,
  MENSAJE_REGISTRO_SOLICITADO,
} from './reglas-registro-clientes';

const TX = { tx: true };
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

describe('reglas del código de registro', function () {
  it('genera seis dígitos y el hash depende de la empresa y la cuenta', function () {
    for (let i = 0; i < 50; i += 1) {
      expect(esFormatoCodigoRegistro(generarCodigoRegistro())).toBe(true);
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
    rolCliente: jest.fn(),
    crearPendiente: jest.fn(),
    verificarCorreo: jest.fn(),
  };
  const codigos = {
    invalidarPendientes: jest.fn(),
    emitir: jest.fn(),
    bloquearPendiente: jest.fn(),
    clientePendiente: jest.fn(),
    registrarIntentoFallido: jest.fn(),
    usar: jest.fn(),
  };
  const cuentas = {
    registrarAceptaciones: jest.fn(),
    activar: jest.fn(),
    fijarDatosActivacion: jest.fn(),
  };
  const central = { exigir: jest.fn(), empresa: jest.fn() };
  const activacion = { continuar: jest.fn() };
  const limites = { exigir: jest.fn(), registrarFallo: jest.fn(), registrarExito: jest.fn() };
  const envio = {
    disponible: jest.fn(),
    enviarCodigoRegistro: jest.fn(),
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
    correo: 'Ana@Correo.test',
    nombre: ' Ana ',
    contrasena: 'secreta-123',
    codigo: '123456',
    aceptaciones: { terminos: 't1', avisoTratamiento: 'a1' },
  };

  beforeEach(function () {
    for (const grupo of [repositorio, codigos, cuentas, central, activacion, limites, envio]) {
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
    cuentas.activar.mockResolvedValue(true);
    activacion.continuar.mockResolvedValue({ respuesta: { codigoEmpresa: 'tienda' }, cookie: 'c' });
    tareas = new TareasCuentasService();
    servicio = new RegistroClientesService(
      central as unknown as CentralCuentasService,
      textos as unknown as TextosLegalesService,
      repositorio as unknown as RegistroClientesRepository,
      codigos,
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
    expect(limites.exigir).not.toHaveBeenCalled();
  });

  it('con el correo en pausa no crea la cuenta pendiente ni el código, ni gasta límites (D205)', async function () {
    envio.exigirSinPausa.mockRejectedValue(new Error('en pausa'));
    await expect(
      servicio.registrar({ codigoEmpresa: 'tienda', correo: 'ana@correo.test' }, CONTEXTO),
    ).rejects.toThrow('en pausa');
    expect(limites.registrarFallo).not.toHaveBeenCalled();
    expect(repositorio.enEmpresa).not.toHaveBeenCalled();
    expect(codigos.emitir).not.toHaveBeenCalled();
  });

  it('crea una cuenta pendiente de esa empresa y envía un código, con respuesta genérica', async function () {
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
    expect(limites.exigir).toHaveBeenCalledWith({
      operacion: 'registro_cliente',
      ip: CONTEXTO.ip,
      empresa: 'tienda',
      correo: 'ana@correo.test',
    });
    expect(repositorio.crearPendiente).toHaveBeenCalledWith(TX, 4, 6, 'ana@correo.test');
    const [, , , proposito, codigoHash, vigencia] = codigos.emitir.mock.calls[0] as [
      unknown,
      number,
      number,
      string,
      string,
      number,
    ];
    expect(proposito).toBe('registro_cliente');
    expect(vigencia).toBe(10 * 60_000);
    const [destinatario, codigo] = envio.enviarCodigoRegistro.mock.calls[0] as [string, string];
    expect(destinatario).toBe('ana@correo.test');
    expect(codigoHash).toBe(hashCodigoRegistro(4, 40, codigo));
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
    expect(envio.enviarCodigoRegistro).not.toHaveBeenCalled();
    expect(envio.avisar).toHaveBeenCalledWith('registro_existente', 'ana@correo.test');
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

  function prepararCuenta(codigo: string, intentos = 0, vigente = true) {
    repositorio.bloquearCuentaPorCorreo.mockResolvedValue({
      id: 40,
      clase: 'cliente',
      activadaEn: null,
    });
    codigos.bloquearPendiente.mockResolvedValue({
      id: 70,
      codigoHash: hashCodigoRegistro(4, 40, codigo),
      intentos,
      vigente,
    });
  }

  it('un código incorrecto cuenta el intento y el quinto lo invalida, sin activar', async function () {
    prepararCuenta('654321');

    await expect(servicio.verificar(verificacion, CONTEXTO)).rejects.toThrow(
      new BadRequestException(MENSAJE_CODIGO_NO_VALIDO),
    );
    expect(codigos.registrarIntentoFallido).toHaveBeenCalledWith(TX, 70, false);
    expect(limites.registrarFallo).toHaveBeenCalledTimes(1);

    prepararCuenta('654321', 4);
    await expect(servicio.verificar(verificacion, CONTEXTO)).rejects.toThrow(BadRequestException);
    expect(codigos.registrarIntentoFallido).toHaveBeenLastCalledWith(TX, 70, true);
    expect(cuentas.activar).not.toHaveBeenCalled();
    expect(codigos.usar).not.toHaveBeenCalled();
  });

  it('un código correcto pero vencido no activa la cuenta ni fija la contraseña', async function () {
    prepararCuenta('123456', 0, false);
    await expect(servicio.verificar(verificacion, CONTEXTO)).rejects.toThrow(BadRequestException);
    expect(codigos.registrarIntentoFallido).toHaveBeenLastCalledWith(TX, 70, true);
    expect(cuentas.activar).not.toHaveBeenCalled();
    expect(cuentas.fijarDatosActivacion).not.toHaveBeenCalled();
  });

  it('verifica el correo, registra las aceptaciones, fija el nombre y la contraseña, activa la cuenta y abre la sesión (D168)', async function () {
    prepararCuenta('123456');

    await servicio.verificar(verificacion, CONTEXTO);

    expect(codigos.usar).toHaveBeenCalledWith(TX, 70);
    expect(repositorio.verificarCorreo).toHaveBeenCalledWith(TX, 4, 40);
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

  it('repetir un registro pendiente solo emite otro código: no crea otra cuenta ni toca nombre o contraseña (D168)', async function () {
    prepararCuenta('123456');

    await servicio.registrar({ codigoEmpresa: 'tienda', correo: 'ana@correo.test' }, CONTEXTO);
    await tareas.esperar();

    expect(codigos.emitir).toHaveBeenCalledTimes(1);
    expect(repositorio.crearPendiente).not.toHaveBeenCalled();
    expect(cuentas.fijarDatosActivacion).not.toHaveBeenCalled();
    expect(limites.registrarFallo).toHaveBeenCalledTimes(1);
  });

  it('sin proveedor de correo falla cerrado con 503 y no registra nada (D169)', async function () {
    envio.disponible.mockReturnValue(false);

    await expect(
      servicio.registrar({ codigoEmpresa: 'tienda', correo: 'ana@correo.test' }, CONTEXTO),
    ).rejects.toThrow(new ServiceUnavailableException(MENSAJE_ENVIO_NO_DISPONIBLE));
    expect(repositorio.enEmpresa).not.toHaveBeenCalled();
  });
});
