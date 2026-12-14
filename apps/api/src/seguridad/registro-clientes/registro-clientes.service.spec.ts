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
import type { LimitesCuentasService } from '../limites-cuentas/limites-cuentas.service';
import type { RegistroClientesRepository } from './registro-clientes.repository';
import { RegistroClientesService } from './registro-clientes.service';
import {
  esFormatoCodigoRegistro,
  generarCodigoRegistro,
  hashCodigoRegistro,
  MENSAJE_CODIGO_NO_VALIDO,
  MENSAJE_PROMOCIONES_CAMBIARON,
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
    actualizarPendiente: jest.fn(),
    invalidarCodigos: jest.fn(),
    crearCodigo: jest.fn(),
    bloquearCodigoPendiente: jest.fn(),
    registrarIntentoFallido: jest.fn(),
    usarCodigo: jest.fn(),
    verificarCorreo: jest.fn(),
    autorizarPromociones: jest.fn(),
  };
  const cuentas = { registrarAceptaciones: jest.fn(), activar: jest.fn() };
  const central = { exigir: jest.fn(), empresa: jest.fn() };
  const activacion = { continuar: jest.fn() };
  const limites = { exigir: jest.fn(), registrarFallo: jest.fn(), registrarExito: jest.fn() };
  const envio = { enviarCodigoRegistro: jest.fn(), avisar: jest.fn() };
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
    contrasena: 'secreta-123',
    codigo: '123456',
    aceptaciones: { terminos: 't1', avisoTratamiento: 'a1' },
  };

  beforeEach(function () {
    for (const grupo of [repositorio, cuentas, central, activacion, limites, envio]) {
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
    central.exigir.mockReturnValue(true);
    central.empresa.mockResolvedValue({ id: 4, codigoEmpresa: 'tienda' });
    cuentas.activar.mockResolvedValue(true);
    activacion.continuar.mockResolvedValue({ respuesta: { codigoEmpresa: 'tienda' }, cookie: 'c' });
    tareas = new TareasCuentasService();
    servicio = new RegistroClientesService(
      central as unknown as CentralCuentasService,
      textos as unknown as TextosLegalesService,
      repositorio as unknown as RegistroClientesRepository,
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
      servicio.registrar(
        { codigoEmpresa: 'tienda', nombre: 'Ana', correo: 'a@b.test', contrasena: 'secreta-123' },
        CONTEXTO,
      ),
    ).rejects.toThrow(new ServiceUnavailableException(MENSAJE_TEXTOS_NO_CONFIGURADOS));
    expect(limites.exigir).not.toHaveBeenCalled();
  });

  it('crea una cuenta pendiente de esa empresa y envía un código, con respuesta genérica', async function () {
    repositorio.bloquearCuentaPorCorreo.mockResolvedValue(null);
    repositorio.rolCliente.mockResolvedValue(6);
    repositorio.crearPendiente.mockResolvedValue(40);

    const respuesta = await servicio.registrar(
      {
        codigoEmpresa: 'Tienda',
        nombre: ' Ana ',
        correo: ' Ana@Correo.test ',
        contrasena: 'secreta-123',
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
    expect(repositorio.crearPendiente).toHaveBeenCalledWith(
      TX,
      4,
      6,
      expect.objectContaining({ nombre: 'Ana', correo: 'ana@correo.test' }),
    );
    const [, , , codigoHash, vigencia] = repositorio.crearCodigo.mock.calls[0] as [
      unknown,
      number,
      number,
      string,
      number,
    ];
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
      contrasenaHash: 'h',
    });

    const respuesta = await servicio.registrar(
      {
        codigoEmpresa: 'tienda',
        nombre: 'Ana',
        correo: 'ana@correo.test',
        contrasena: 'secreta-123',
      },
      CONTEXTO,
    );
    await tareas.esperar();

    expect(respuesta).toEqual({ mensaje: MENSAJE_REGISTRO_SOLICITADO });
    expect(repositorio.crearPendiente).not.toHaveBeenCalled();
    expect(repositorio.actualizarPendiente).not.toHaveBeenCalled();
    expect(envio.enviarCodigoRegistro).not.toHaveBeenCalled();
    expect(envio.avisar).toHaveBeenCalledWith('registro_existente', 'ana@correo.test');
  });

  it('con un código de empresa desconocido responde igual y no hace nada', async function () {
    central.empresa.mockResolvedValue(null);

    const respuesta = await servicio.registrar(
      {
        codigoEmpresa: 'otra',
        nombre: 'Ana',
        correo: 'ana@correo.test',
        contrasena: 'secreta-123',
      },
      CONTEXTO,
    );
    await tareas.esperar();

    expect(respuesta).toEqual({ mensaje: MENSAJE_REGISTRO_SOLICITADO });
    expect(repositorio.enEmpresa).not.toHaveBeenCalled();
  });

  it('rechaza versiones de textos o de promociones distintas de las vigentes', async function () {
    await expect(
      servicio.verificar(
        { ...verificacion, aceptaciones: { terminos: 'viejo', avisoTratamiento: 'a1' } },
        CONTEXTO,
      ),
    ).rejects.toThrow(new ConflictException(MENSAJE_TEXTOS_CAMBIARON));
    await expect(
      servicio.verificar({ ...verificacion, promociones: 'p0' }, CONTEXTO),
    ).rejects.toThrow(new ConflictException(MENSAJE_PROMOCIONES_CAMBIARON));
    expect(repositorio.enEmpresa).not.toHaveBeenCalled();
  });

  async function prepararCuenta(codigo: string, intentos = 0, vigente = true) {
    const hash = await contrasenas.hashearContrasenaCuenta('secreta-123');
    repositorio.bloquearCuentaPorCorreo.mockResolvedValue({
      id: 40,
      clase: 'cliente',
      activadaEn: null,
      contrasenaHash: hash,
    });
    repositorio.bloquearCodigoPendiente.mockResolvedValue({
      id: 70,
      codigoHash: hashCodigoRegistro(4, 40, codigo),
      intentos,
      vigente,
    });
    return hash;
  }

  it('un código incorrecto cuenta el intento y el quinto lo invalida, sin activar', async function () {
    await prepararCuenta('654321');

    await expect(servicio.verificar(verificacion, CONTEXTO)).rejects.toThrow(
      new BadRequestException(MENSAJE_CODIGO_NO_VALIDO),
    );
    expect(repositorio.registrarIntentoFallido).toHaveBeenCalledWith(TX, 70, false);
    expect(limites.registrarFallo).toHaveBeenCalledTimes(1);

    await prepararCuenta('654321', 4);
    await expect(servicio.verificar(verificacion, CONTEXTO)).rejects.toThrow(BadRequestException);
    expect(repositorio.registrarIntentoFallido).toHaveBeenLastCalledWith(TX, 70, true);
    expect(cuentas.activar).not.toHaveBeenCalled();
    expect(repositorio.usarCodigo).not.toHaveBeenCalled();
  });

  it('un código correcto con otra contraseña o vencido no activa la cuenta', async function () {
    await prepararCuenta('123456');
    await expect(
      servicio.verificar({ ...verificacion, contrasena: 'otra-clave-1' }, CONTEXTO),
    ).rejects.toThrow(BadRequestException);

    await prepararCuenta('123456', 0, false);
    await expect(servicio.verificar(verificacion, CONTEXTO)).rejects.toThrow(BadRequestException);
    expect(repositorio.registrarIntentoFallido).toHaveBeenLastCalledWith(TX, 70, true);
    expect(cuentas.activar).not.toHaveBeenCalled();
  });

  it('verifica el correo, registra las aceptaciones, activa la cuenta y abre la sesión sin promociones', async function () {
    const hash = await prepararCuenta('123456');

    await servicio.verificar(verificacion, CONTEXTO);

    expect(repositorio.usarCodigo).toHaveBeenCalledWith(TX, 70);
    expect(repositorio.verificarCorreo).toHaveBeenCalledWith(TX, 4, 40);
    expect(cuentas.registrarAceptaciones).toHaveBeenCalledWith(TX, 4, 40, [
      { finalidad: 'terminos', version: 't1' },
      { finalidad: 'aviso_tratamiento', version: 'a1' },
    ]);
    expect(repositorio.autorizarPromociones).not.toHaveBeenCalled();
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

  it('solo registra promociones si la persona las marcó, con la versión vigente', async function () {
    await prepararCuenta('123456');

    await servicio.verificar({ ...verificacion, promociones: 'p1' }, CONTEXTO);

    expect(repositorio.autorizarPromociones).toHaveBeenCalledWith(TX, 4, 40, 'p1');
  });
});
