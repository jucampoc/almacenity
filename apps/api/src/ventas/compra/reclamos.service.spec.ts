import type { AlertasService } from '../../comun/alertas/alertas.service';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { TareasCuentasService } from '../../seguridad/cuentas/tareas-cuentas';
import type { EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import type { LimitesCuentasService } from '../../seguridad/limites-cuentas/limites-cuentas.service';
import { hashCodigoRegistro } from '../../seguridad/registro-clientes/reglas-registro-clientes';
import type { CompraRepository } from './compra.repository';
import {
  MENSAJE_CUENTA_CON_PERFIL,
  MENSAJE_PERFIL_VINCULADO,
  MENSAJE_RECLAMO_CODIGO_NO_VALIDO,
  MENSAJE_RECLAMO_CODIGO_SOLICITADO,
  MENSAJE_RECLAMO_REGISTRADO,
} from './reglas-compra';
import type { ReclamosRepository } from './reclamos.repository';
import { evaluarReclamo, ReclamosService } from './reclamos.service';

const TX = { tx: true };
const CORREO = 'ana@contacto.test';
const CODIGO = '123456';
const LIBRE = {
  id: 8,
  usuarioId: null,
  activo: true,
  conPedidos: false,
  separado: false,
  contactoCambiado: false,
};

function usuario(clase: UsuarioAutenticado['clase'] = 'cliente'): UsuarioAutenticado {
  return { sub: 9, nombre: 'Ana', empresaId: 4, clase, rolAsignado: null, permisos: [] };
}

describe('evaluarReclamo', function () {
  it.each([
    ['sin candidatos', [], 'sin_coincidencia', false],
    ['un perfil libre', [LIBRE], 'contacto_no_verificable', false],
    ['un perfil libre con pedidos (D176)', [{ ...LIBRE, conPedidos: true }], 'conflicto', true],
    ['varios perfiles libres', [LIBRE, { ...LIBRE, id: 9 }], 'conflicto', false],
    ['un perfil inactivo', [{ ...LIBRE, activo: false }], 'conflicto', false],
    ['un perfil ajeno sin pedidos', [{ ...LIBRE, usuarioId: 3 }], 'conflicto', false],
    [
      'un perfil ajeno con pedidos',
      [{ ...LIBRE, usuarioId: 3, conPedidos: true }],
      'conflicto',
      true,
    ],
    [
      'un perfil con el contacto cambiado desde su creación (D181)',
      [{ ...LIBRE, contactoCambiado: true }],
      'conflicto',
      false,
    ],
    [
      'un perfil con el contacto cambiado y pedidos',
      [{ ...LIBRE, contactoCambiado: true, conPedidos: true }],
      'conflicto',
      true,
    ],
    ['un perfil que el soporte separó', [{ ...LIBRE, separado: true }], 'conflicto', false],
    [
      'un perfil separado con pedidos',
      [{ ...LIBRE, separado: true, conPedidos: true }],
      'conflicto',
      true,
    ],
  ] as const)('%s', function (_caso, candidatos, motivo, segunda) {
    expect(evaluarReclamo([...candidatos])).toEqual({
      motivo,
      requiereSegundaAprobacion: segunda,
    });
  });
});

describe('ReclamosService', function () {
  const repositorio = {
    enEmpresa: jest.fn(),
    candidatosPorTelefono: jest.fn(),
    candidatosPorCorreo: jest.fn(),
    tienePerfil: jest.fn(),
    bloquearPerfil: jest.fn(),
    vincular: jest.fn(),
    registrarCaso: jest.fn(),
    registrarEvidencia: jest.fn(),
  };
  const compras = { bloquearCuentaCliente: jest.fn() };
  const codigos = {
    invalidarPendientes: jest.fn(),
    emitir: jest.fn(),
    bloquearPendiente: jest.fn(),
    clientePendiente: jest.fn(),
    registrarIntentoFallido: jest.fn(),
    usar: jest.fn(),
  };
  const limites = {
    exigir: jest.fn(),
    registrarSolicitud: jest.fn(),
    registrarFallo: jest.fn(),
    registrarExito: jest.fn(),
  };
  const envio = {
    disponible: jest.fn(),
    enviarCodigoReclamo: jest.fn(),
    exigirSinPausa: jest.fn(),
  };
  let tareas: TareasCuentasService;
  let servicio: ReclamosService;

  function pendiente(cambios: object = {}) {
    return {
      id: 70,
      codigoHash: hashCodigoRegistro(4, 9, CODIGO),
      intentos: 0,
      vigente: true,
      clienteId: 8,
      correo: CORREO,
      ...cambios,
    };
  }

  function confirmar(codigo = CODIGO, correo = CORREO) {
    return servicio.confirmar(usuario(), { correo, codigo }, 'ip');
  }

  beforeEach(function () {
    for (const grupo of [repositorio, compras, codigos, limites, envio]) {
      for (const simulado of Object.values(grupo)) {
        simulado.mockReset();
      }
    }
    repositorio.enEmpresa.mockImplementation(function (
      _empresa: number,
      operacion: (tx: unknown) => Promise<unknown>,
    ) {
      return operacion(TX);
    });
    repositorio.candidatosPorCorreo.mockResolvedValue([LIBRE]);
    repositorio.tienePerfil.mockResolvedValue(false);
    repositorio.registrarCaso.mockResolvedValue(55);
    repositorio.bloquearPerfil.mockResolvedValue({ ...LIBRE, correoContacto: CORREO });
    compras.bloquearCuentaCliente.mockResolvedValue(true);
    codigos.bloquearPendiente.mockResolvedValue(pendiente());
    codigos.clientePendiente.mockResolvedValue(8);
    envio.disponible.mockReturnValue(true);
    tareas = new TareasCuentasService({ emitirAgrupada: jest.fn() } as unknown as AlertasService);
    servicio = new ReclamosService(
      repositorio as unknown as ReclamosRepository,
      compras as unknown as CompraRepository,
      codigos,
      limites as unknown as LimitesCuentasService,
      tareas,
      envio as unknown as EnvioEnlacesService,
    );
  });

  it('solo las cuentas de clientes reclaman perfiles', async function () {
    for (const clase of ['empleado', 'dueno', 'desarrollador'] as const) {
      await expect(
        servicio.porTelefono(usuario(clase), { telefono: '3001234567', confirmo: true }, 'ip'),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        servicio.porCorreo(usuario(clase), { correo: CORREO, confirmo: true }, 'ip'),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        servicio.confirmar(usuario(clase), { correo: CORREO, codigo: CODIGO }, 'ip'),
      ).rejects.toThrow(ForbiddenException);
    }
    expect(repositorio.enEmpresa).not.toHaveBeenCalled();
  });

  describe('cuenta que ya tiene un perfil en la empresa (D174)', function () {
    const reclamos: [string, () => Promise<unknown>][] = [
      [
        'por teléfono',
        function () {
          return servicio.porTelefono(usuario(), { telefono: '3001234567', confirmo: true }, 'ip');
        },
      ],
      [
        'por correo',
        function () {
          return servicio.porCorreo(usuario(), { correo: CORREO, confirmo: true }, 'ip');
        },
      ],
      ['con un código pendiente', confirmar],
    ];

    function nadaRegistrado() {
      for (const accion of [
        repositorio.vincular,
        repositorio.registrarCaso,
        repositorio.registrarEvidencia,
        codigos.emitir,
        codigos.usar,
        envio.enviarCodigoReclamo,
      ]) {
        expect(accion).not.toHaveBeenCalled();
      }
    }

    it.each(reclamos)('%s la rechaza sin buscar otros perfiles', async function (_caso, reclamar) {
      repositorio.tienePerfil.mockResolvedValue(true);
      await expect(reclamar()).rejects.toThrow(new ConflictException(MENSAJE_CUENTA_CON_PERFIL));
      await tareas.esperar();
      expect(repositorio.candidatosPorCorreo).not.toHaveBeenCalled();
      expect(repositorio.candidatosPorTelefono).not.toHaveBeenCalled();
      nadaRegistrado();
    });

    it.each(reclamos)(
      '%s vuelve a comprobarlo con la cuenta bloqueada',
      async function (caso, reclamar) {
        repositorio.tienePerfil.mockResolvedValueOnce(false).mockResolvedValue(true);
        if (caso === 'por correo') {
          await expect(reclamar()).resolves.toEqual({ mensaje: MENSAJE_RECLAMO_CODIGO_SOLICITADO });
        } else {
          await expect(reclamar()).rejects.toThrow(ConflictException);
        }
        await tareas.esperar();
        expect(compras.bloquearCuentaCliente).toHaveBeenCalledWith(TX, 9);
        nadaRegistrado();
      },
    );
  });

  it('por teléfono nunca vincula: registra el caso y responde igual con o sin coincidencia', async function () {
    repositorio.candidatosPorTelefono.mockResolvedValueOnce([LIBRE]).mockResolvedValueOnce([]);

    const con = await servicio.porTelefono(
      usuario(),
      { telefono: '300 123 4567', confirmo: true },
      'ip',
    );
    const sin = await servicio.porTelefono(
      usuario(),
      { telefono: '3009999999', confirmo: true },
      'ip',
    );

    expect(con).toEqual(sin);
    expect(repositorio.registrarCaso).toHaveBeenNthCalledWith(1, TX, 4, {
      usuarioId: 9,
      clienteId: 8,
      telefono: '3001234567',
      motivo: 'contacto_no_verificable',
      requiereSegundaAprobacion: false,
    });
    expect(repositorio.vincular).not.toHaveBeenCalled();
  });

  it('envía el código solo al correo de contacto de un único perfil activo y no vincula al pedirlo', async function () {
    const respuesta = await servicio.porCorreo(
      usuario(),
      { correo: ' Ana@Contacto.TEST ', confirmo: true },
      'ip',
    );
    await tareas.esperar();

    expect(respuesta).toEqual({ mensaje: MENSAJE_RECLAMO_CODIGO_SOLICITADO });
    const [, , , proposito, hash, , destino] = codigos.emitir.mock.calls[0] as [
      unknown,
      number,
      number,
      string,
      string,
      number,
      unknown,
    ];
    const [destinatario, codigo] = envio.enviarCodigoReclamo.mock.calls[0] as [string, string];
    expect(proposito).toBe('reclamo_perfil');
    expect(destino).toEqual({ clienteId: 8, correo: CORREO });
    expect(destinatario).toBe(CORREO);
    expect(hash).toBe(hashCodigoRegistro(4, 9, codigo));
    expect(repositorio.vincular).not.toHaveBeenCalled();
  });

  it('con el correo en pausa no emite el código ni gasta límites (D205)', async function () {
    envio.exigirSinPausa.mockRejectedValue(new Error('en pausa'));
    await expect(
      servicio.porCorreo(usuario(), { correo: CORREO, confirmo: true }, 'ip'),
    ).rejects.toThrow('en pausa');
    await tareas.esperar();
    expect(limites.registrarSolicitud).not.toHaveBeenCalled();
    expect(repositorio.enEmpresa).not.toHaveBeenCalled();
    expect(codigos.emitir).not.toHaveBeenCalled();
  });

  it.each([
    ['sin coincidencia', [], 'sin_coincidencia'],
    ['con varios perfiles', [LIBRE, { ...LIBRE, id: 9 }], 'conflicto'],
    ['con un perfil inactivo', [{ ...LIBRE, activo: false }], 'conflicto'],
  ])(
    '%s responde igual, no envía nada y deja el caso pendiente',
    async function (_caso, candidatos, motivo) {
      repositorio.candidatosPorCorreo.mockResolvedValue(candidatos);

      const respuesta = await servicio.porCorreo(
        usuario(),
        { correo: CORREO, confirmo: true },
        'ip',
      );
      await tareas.esperar();

      expect(respuesta).toEqual({ mensaje: MENSAJE_RECLAMO_CODIGO_SOLICITADO });
      expect(envio.enviarCodigoReclamo).not.toHaveBeenCalled();
      expect(repositorio.registrarCaso).toHaveBeenCalledWith(
        TX,
        4,
        expect.objectContaining({ motivo, correo: CORREO }),
      );
      expect(repositorio.registrarEvidencia).not.toHaveBeenCalled();
    },
  );

  it('si el contacto ya no es el pedido, no emite ni envía el código', async function () {
    repositorio.bloquearPerfil.mockResolvedValue({
      ...LIBRE,
      correoContacto: 'otro@contacto.test',
    });
    await servicio.porCorreo(usuario(), { correo: CORREO, confirmo: true }, 'ip');
    await tareas.esperar();
    expect(codigos.emitir).not.toHaveBeenCalled();
    expect(envio.enviarCodigoReclamo).not.toHaveBeenCalled();
  });

  it('con el código correcto, sin pedidos ni cambios de contacto, vincula el perfil', async function () {
    await expect(confirmar()).resolves.toEqual({
      vinculado: true,
      mensaje: MENSAJE_PERFIL_VINCULADO,
    });
    expect(codigos.usar).toHaveBeenCalledWith(TX, 70);
    expect(repositorio.vincular).toHaveBeenCalledWith(TX, 4, 8, 9);
    expect(limites.registrarExito).toHaveBeenCalled();
    expect(limites.exigir).toHaveBeenCalledWith(
      expect.objectContaining({ operacion: 'reclamo_perfil' }),
    );
    expect(limites.registrarSolicitud).not.toHaveBeenCalled();
    await servicio.porCorreo(usuario(), { correo: CORREO, confirmo: true }, 'ip');
    await tareas.esperar();
    expect(limites.registrarSolicitud).toHaveBeenCalledWith(
      expect.objectContaining({ operacion: 'reclamo_perfil', empresa: '4', correo: 'cuenta:9' }),
      true,
      CORREO,
    );
  });

  it.each([
    ['el contacto cambió alguna vez', [{ ...LIBRE, contactoCambiado: true }], false],
    ['el perfil libre ya tiene pedidos', [{ ...LIBRE, conPedidos: true }], true],
    ['el soporte separó antes el perfil', [{ ...LIBRE, separado: true }], false],
    ['el perfil ya es de otra cuenta', [{ ...LIBRE, usuarioId: 3 }], false],
    ['el perfil ajeno tiene pedidos', [{ ...LIBRE, usuarioId: 3, conPedidos: true }], true],
  ])(
    'si %s no vincula, guarda la prueba y pide la segunda aprobación solo si tiene pedidos (D165, D172, D176, D181)',
    async function (_caso, candidatos, segunda) {
      repositorio.candidatosPorCorreo.mockResolvedValue(candidatos);

      await expect(confirmar()).resolves.toEqual({
        vinculado: false,
        mensaje: MENSAJE_RECLAMO_REGISTRADO,
      });
      expect(repositorio.vincular).not.toHaveBeenCalled();
      expect(repositorio.registrarCaso).toHaveBeenCalledWith(TX, 4, {
        usuarioId: 9,
        clienteId: 8,
        correo: CORREO,
        motivo: 'conflicto',
        requiereSegundaAprobacion: segunda,
      });
      expect(repositorio.registrarEvidencia).toHaveBeenCalledWith(TX, 4, 55, 8);
    },
  );

  it.each([
    ['sin código pendiente', null, CODIGO, CORREO, null],
    ['código incorrecto', pendiente(), '000000', CORREO, false],
    ['quinto intento', pendiente({ intentos: 4 }), '000000', CORREO, true],
    ['código vencido', pendiente({ vigente: false }), CODIGO, CORREO, true],
    ['otro correo', pendiente(), CODIGO, 'otro@contacto.test', false],
  ])(
    '%s responde el mismo 400 y no vincula',
    async function (_caso, guardado, codigo, correo, agotado) {
      codigos.bloquearPendiente.mockResolvedValue(guardado);

      await expect(confirmar(codigo, correo)).rejects.toThrow(
        new BadRequestException(MENSAJE_RECLAMO_CODIGO_NO_VALIDO),
      );
      expect(limites.registrarFallo).toHaveBeenCalledTimes(1);
      expect(repositorio.vincular).not.toHaveBeenCalled();
      if (agotado !== null) {
        expect(codigos.registrarIntentoFallido).toHaveBeenCalledWith(TX, 70, agotado);
      }
    },
  );

  it('si la empresa cambió el correo o desactivó el perfil después del envío, el código no sirve', async function () {
    for (const cambio of [{ correoContacto: 'nuevo@contacto.test' }, { activo: false }]) {
      repositorio.bloquearPerfil.mockResolvedValue({
        ...LIBRE,
        correoContacto: CORREO,
        ...cambio,
      });
      await expect(confirmar()).rejects.toThrow(
        new BadRequestException(MENSAJE_RECLAMO_CODIGO_NO_VALIDO),
      );
    }
    expect(repositorio.vincular).not.toHaveBeenCalled();
  });
});
