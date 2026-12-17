import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { TextoLegal } from '@almacenity/tipos';
import {
  calcularHashToken,
  generarTokenVerificacion,
} from '../../plataforma/verificacion-correo/token-verificacion';
import { verificarContrasenaCuenta } from '../contrasenas/contrasena-cuenta';
import type { EnlacesCuentaService } from '../enlaces/enlaces-cuenta.service';
import type { LimitesEnlacesService } from '../enlaces/limites-enlaces.service';
import { MENSAJE_ENLACE_NO_VALIDO } from '../enlaces/mensajes-enlaces';
import type { IngresosMfaService } from '../mfa/ingresos-mfa.service';
import type { SesionesCuentaService } from '../sesiones/sesiones-cuenta.service';
import type { Transaccion } from '../seguridad.repository';
import type { TextosLegalesService } from './textos-legales';
import { ActivacionService } from './activacion.service';
import type { CentralCuentasService, ContextoCentral } from './central-cuentas.service';
import type { CuentasRepository, RequisitosCuenta } from './cuentas.repository';
import { MENSAJE_TEXTOS_CAMBIARON, MENSAJE_TEXTOS_NO_CONFIGURADOS } from './mensajes-cuentas';

const TX = { soy: 'tx' } as unknown as Transaccion;
const VENCE = new Date('2027-01-01T00:00:00Z');
const TEXTOS: TextoLegal[] = [
  { finalidad: 'terminos', version: 'terminos-prueba', url: 'https://t.ejemplo.test/t' },
  { finalidad: 'aviso_tratamiento', version: 'aviso-prueba', url: 'https://t.ejemplo.test/a' },
];
const CONTEXTO: ContextoCentral = {
  hostname: 'app.ejemplo.test',
  origen: 'https://app.ejemplo.test',
  ip: '203.0.113.5',
  agente: 'Navegador',
  cookies: undefined,
};

function requisitos(cambios: Partial<RequisitosCuenta> = {}): RequisitosCuenta {
  return {
    id: 9,
    clase: 'empleado',
    permisos: ['pedidos.ver'],
    activo: false,
    activadaEn: null,
    correo: 'ana@bodega.test',
    verificado: true,
    tieneContrasena: true,
    ...cambios,
  };
}

describe('ActivacionService', function () {
  const token = generarTokenVerificacion();
  const central = {
    exigir: jest.fn(),
    empresa: jest.fn(),
  };
  const textosLegales = { textos: TEXTOS as TextoLegal[] | null, version: jest.fn() };
  const repositorio = {
    enEmpresa: jest.fn(),
    invitacionVigente: jest.fn(),
    fijarDatosActivacion: jest.fn(),
    registrarAceptaciones: jest.fn(),
    requisitos: jest.fn(),
    activar: jest.fn(),
  };
  const enlaces = { consumir: jest.fn() };
  const limites = { exigirConsumo: jest.fn(), registrarFalloConsumo: jest.fn() };
  const ingresosMfa = { crear: jest.fn() };
  const sesiones = { crear: jest.fn(), cerrarPorIdentificador: jest.fn() };
  let servicio: ActivacionService;

  function solicitud(cambios: Record<string, unknown> = {}) {
    return {
      codigoEmpresa: 'bodega',
      token,
      nombre: ' Ana Pérez ',
      contrasena: 'clave-segura-1',
      aceptaciones: { terminos: 'terminos-prueba', avisoTratamiento: 'aviso-prueba' },
      ...cambios,
    };
  }

  beforeEach(function () {
    jest.resetAllMocks();
    textosLegales.textos = TEXTOS;
    textosLegales.version.mockImplementation(function (finalidad: string) {
      return TEXTOS.find(function (texto) {
        return texto.finalidad === finalidad;
      })?.version;
    });
    central.exigir.mockReturnValue(true);
    central.empresa.mockResolvedValue({ id: 4, codigoEmpresa: 'bodega' });
    repositorio.enEmpresa.mockImplementation(function (
      _empresa: number,
      operacion: (tx: Transaccion) => Promise<unknown>,
    ) {
      return operacion(TX);
    });
    repositorio.requisitos.mockResolvedValue(requisitos());
    repositorio.activar.mockResolvedValue(true);
    enlaces.consumir.mockResolvedValue({
      usuarioId: 9,
      proposito: 'invitacion_empleado',
      correo: 'ana@bodega.test',
    });
    ingresosMfa.crear.mockResolvedValue({
      token: '4.t',
      venceEn: VENCE.toISOString(),
      requiere: 'enrolamiento',
    });
    sesiones.crear.mockResolvedValue({ id: 1, identificador: 'id-sesion', venceEn: VENCE });
    servicio = new ActivacionService(
      central as unknown as CentralCuentasService,
      textosLegales as unknown as TextosLegalesService,
      repositorio as unknown as CuentasRepository,
      enlaces as unknown as EnlacesCuentaService,
      limites as unknown as LimitesEnlacesService,
      ingresosMfa as unknown as IngresosMfaService,
      sesiones as unknown as SesionesCuentaService,
    );
  });

  describe('consultar', function () {
    it('fuera de la entrada central responde lo que exige el origen, sin consultar nada', async function () {
      central.exigir.mockImplementation(function () {
        throw new NotFoundException();
      });
      await expect(
        servicio.consultar({ codigoEmpresa: 'bodega', token }, CONTEXTO),
      ).rejects.toThrow(NotFoundException);
      expect(central.empresa).not.toHaveBeenCalled();
    });

    it('sin textos legales configurados responde 503', async function () {
      textosLegales.textos = null;
      await expect(
        servicio.consultar({ codigoEmpresa: 'bodega', token }, CONTEXTO),
      ).rejects.toThrow(new ServiceUnavailableException(MENSAJE_TEXTOS_NO_CONFIGURADOS));
    });

    it('con un código inexistente responde el mismo 400 que un enlace no válido', async function () {
      central.empresa.mockResolvedValue(null);
      await expect(servicio.consultar({ codigoEmpresa: 'otra', token }, CONTEXTO)).rejects.toThrow(
        new BadRequestException(MENSAJE_ENLACE_NO_VALIDO),
      );
    });

    it('un enlace que no es una invitación vigente cuenta como fallo de consumo', async function () {
      repositorio.invitacionVigente.mockResolvedValue(null);
      await expect(
        servicio.consultar({ codigoEmpresa: 'bodega', token }, CONTEXTO),
      ).rejects.toThrow(new BadRequestException(MENSAJE_ENLACE_NO_VALIDO));
      expect(repositorio.invitacionVigente).toHaveBeenCalledWith(4, calcularHashToken(token));
      expect(limites.registrarFalloConsumo).toHaveBeenCalledWith({
        proposito: 'invitacion_empleado',
        ip: CONTEXTO.ip,
      });
    });

    it('un token con formato inválido no consulta la base', async function () {
      await expect(
        servicio.consultar({ codigoEmpresa: 'bodega', token: 'no' }, CONTEXTO),
      ).rejects.toThrow(BadRequestException);
      expect(repositorio.invitacionVigente).not.toHaveBeenCalled();
    });

    it('no consume la invitación y dice si la cuenta exigirá MFA', async function () {
      repositorio.invitacionVigente.mockResolvedValue({
        usuarioId: 9,
        nombre: 'Ana',
        correo: 'ana@bodega.test',
        clase: 'empleado',
        permisos: ['empleados.gestionar'],
      });
      await expect(
        servicio.consultar({ codigoEmpresa: 'bodega', token }, CONTEXTO),
      ).resolves.toEqual({
        nombre: 'Ana',
        correo: 'ana@bodega.test',
        requiereMfa: true,
        textos: TEXTOS,
      });
      expect(enlaces.consumir).not.toHaveBeenCalled();
    });
  });

  describe('aceptar', function () {
    it('rechaza con 409 versiones aceptadas distintas de las vigentes sin consumir el enlace', async function () {
      await expect(
        servicio.aceptar(
          solicitud({ aceptaciones: { terminos: 'vieja', avisoTratamiento: 'aviso-prueba' } }),
          CONTEXTO,
        ),
      ).rejects.toThrow(new ConflictException(MENSAJE_TEXTOS_CAMBIARON));
      expect(enlaces.consumir).not.toHaveBeenCalled();
    });

    it('un enlace usado, vencido o ajeno responde 400 y cuenta el fallo', async function () {
      enlaces.consumir.mockResolvedValue(null);
      await expect(servicio.aceptar(solicitud(), CONTEXTO)).rejects.toThrow(
        new BadRequestException(MENSAJE_ENLACE_NO_VALIDO),
      );
      expect(repositorio.fijarDatosActivacion).not.toHaveBeenCalled();
      expect(limites.registrarFalloConsumo).toHaveBeenCalled();
      expect(sesiones.crear).not.toHaveBeenCalled();
    });

    it('sin MFA consume la invitación, guarda Argon2id y las aceptaciones, activa y abre la sesión', async function () {
      const realizada = await servicio.aceptar(solicitud(), CONTEXTO);

      expect(enlaces.consumir).toHaveBeenCalledWith(
        {
          empresaId: 4,
          proposito: ['invitacion_primer_administrador', 'invitacion_empleado', 'migracion_cuenta'],
          token,
        },
        TX,
      );
      const [, , usuarioId, nombre, hash] = repositorio.fijarDatosActivacion.mock.calls[0] as [
        unknown,
        number,
        number,
        string,
        string,
      ];
      expect([usuarioId, nombre]).toEqual([9, 'Ana Pérez']);
      expect(hash.startsWith('$argon2id$')).toBe(true);
      await expect(verificarContrasenaCuenta('clave-segura-1', hash)).resolves.toMatchObject({
        valida: true,
      });
      expect(repositorio.registrarAceptaciones).toHaveBeenCalledWith(TX, 4, 9, [
        { finalidad: 'terminos', version: 'terminos-prueba' },
        { finalidad: 'aviso_tratamiento', version: 'aviso-prueba' },
      ]);
      expect(repositorio.activar).toHaveBeenCalledWith(TX, 4, 9);
      expect(sesiones.crear).toHaveBeenCalledWith(
        expect.objectContaining({ empresaId: 4, usuarioId: 9 }),
      );
      expect(realizada.respuesta).toEqual({
        codigoEmpresa: 'bodega',
        venceEn: VENCE.toISOString(),
      });
      expect(realizada.cookie).toContain('__Host-almacenity_sesion_bodega=');
      expect(ingresosMfa.crear).not.toHaveBeenCalled();
    });

    it.each([
      ['el Administrador de la empresa', requisitos({ clase: 'dueno', permisos: [] })],
      ['el Administrador de tienda', requisitos({ permisos: ['empleados.gestionar'] })],
    ])('%s queda pendiente hasta completar el MFA de la entrega 6', async function (_caso, cuenta) {
      repositorio.requisitos.mockResolvedValue(cuenta);

      const realizada = await servicio.aceptar(solicitud(), CONTEXTO);

      expect(repositorio.activar).not.toHaveBeenCalled();
      expect(sesiones.crear).not.toHaveBeenCalled();
      expect(ingresosMfa.crear).toHaveBeenCalledWith(
        expect.objectContaining({ empresaId: 4, usuarioId: 9, metodo: 'central' }),
      );
      expect(realizada.cookie).toBeNull();
      expect(realizada.respuesta).toMatchObject({ codigoEmpresa: 'bodega', mfa: { token: '4.t' } });
    });

    it.each([
      ['una cuenta sin MFA abre la sesión', requisitos({ activo: true, activadaEn: VENCE }), 1],
      [
        'un Administrador sigue con el MFA',
        requisitos({ clase: 'dueno', permisos: [], activo: true, activadaEn: VENCE }),
        0,
      ],
    ])(
      'al confirmar una cuenta que ya existía (D147), %s y la cuenta no se activa otra vez',
      async function (_caso, cuenta, sesionesAbiertas) {
        enlaces.consumir.mockResolvedValue({
          usuarioId: 9,
          proposito: 'migracion_cuenta',
          correo: 'ana@bodega.test',
        });
        repositorio.requisitos.mockResolvedValue(cuenta);

        await servicio.aceptar(solicitud(), CONTEXTO);

        expect((repositorio.fijarDatosActivacion.mock.calls[0] as unknown[])[5]).toBe(true);
        expect(repositorio.registrarAceptaciones).toHaveBeenCalledTimes(1);
        expect(repositorio.activar).not.toHaveBeenCalled();
        expect(sesiones.crear).toHaveBeenCalledTimes(sesionesAbiertas);
        expect(ingresosMfa.crear).toHaveBeenCalledTimes(1 - sesionesAbiertas);
      },
    );
  });

  describe('resolverPendiente', function () {
    it('no activa una cuenta sin contraseña, sin verificar o ya activada', async function () {
      for (const cuenta of [
        requisitos({ tieneContrasena: false }),
        requisitos({ verificado: false }),
        requisitos({ activadaEn: VENCE }),
        null,
      ]) {
        repositorio.requisitos.mockResolvedValue(cuenta);
        await expect(servicio.resolverPendiente(4, 9)).resolves.toEqual({
          requiereMfa: false,
          activada: false,
        });
      }
      expect(repositorio.activar).not.toHaveBeenCalled();
    });

    it('exige MFA si el rol actual lo requiere y activa en otro caso', async function () {
      repositorio.requisitos.mockResolvedValue(requisitos({ clase: 'dueno' }));
      await expect(servicio.resolverPendiente(4, 9)).resolves.toEqual({
        requiereMfa: true,
        activada: false,
      });
      repositorio.requisitos.mockResolvedValue(requisitos());
      await expect(servicio.resolverPendiente(4, 9)).resolves.toEqual({
        requiereMfa: false,
        activada: true,
      });
    });
  });
});
