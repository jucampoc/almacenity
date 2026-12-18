import type { AlertasService } from '../../comun/alertas/alertas.service';
import { BadRequestException } from '@nestjs/common';
import { generarTokenVerificacion } from '../../plataforma/verificacion-correo/token-verificacion';
import { verificarContrasenaCuenta } from '../contrasenas/contrasena-cuenta';
import { EnlaceNoEmitido, type EnlacesCuentaService } from '../enlaces/enlaces-cuenta.service';
import type { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import type { LimitesCuentasService } from '../limites-cuentas/limites-cuentas.service';
import type { IngresosMfaService } from '../mfa/ingresos-mfa.service';
import {
  DemasiadosIntentosEnlace,
  type LimitesEnlacesService,
} from '../enlaces/limites-enlaces.service';
import { MENSAJE_ENLACE_NO_VALIDO } from '../enlaces/mensajes-enlaces';
import type { Transaccion } from '../seguridad.repository';
import type { CentralCuentasService, ContextoCentral } from './central-cuentas.service';
import type { CuentasRepository } from './cuentas.repository';
import { MENSAJE_RESTABLECIMIENTO_SOLICITADO } from './mensajes-cuentas';
import { RestablecimientoService } from './restablecimiento.service';
import { TareasCuentasService } from './tareas-cuentas';

const TX = {
  $queryRaw: function () {
    return Promise.resolve([{ correo: 'ana@bodega.test' }, { correo: 'respaldo@bodega.test' }]);
  },
} as unknown as Transaccion;
const VENCE = new Date('2027-01-01T00:00:00Z');
const CONTEXTO: ContextoCentral = {
  hostname: 'app.ejemplo.test',
  origen: 'https://app.ejemplo.test',
  ip: '203.0.113.7',
  agente: 'Navegador',
  cookies: undefined,
};

describe('RestablecimientoService', function () {
  const token = generarTokenVerificacion();
  const central = { exigir: jest.fn(), empresa: jest.fn(), baseEnlace: jest.fn() };
  const repositorio = {
    cuentaParaRestablecer: jest.fn(),
    enEmpresa: jest.fn(),
    fijarContrasena: jest.fn(),
    quitarVinculoGoogle: jest.fn(),
    invalidarPendientes: jest.fn(),
    requisitos: jest.fn(),
  };
  const enlaces = { emitir: jest.fn(), consumir: jest.fn() };
  const envio = { enviar: jest.fn(), avisar: jest.fn(), exigirSinPausa: jest.fn() };
  const limites = {
    registrarSolicitud: jest.fn(),
    registrarCapacidad: jest.fn(),
    exigirConsumo: jest.fn(),
    registrarFalloConsumo: jest.fn(),
  };
  const limitesCuentas = { registrarExito: jest.fn() };
  const ingresosMfa = { crear: jest.fn() };
  const solicitud = { codigoEmpresa: 'bodega', token, contrasena: 'clave-nueva-9' };
  let tareas: TareasCuentasService;
  let servicio: RestablecimientoService;

  beforeEach(function () {
    jest.resetAllMocks();
    central.exigir.mockReturnValue(true);
    central.empresa.mockResolvedValue({ id: 4, codigoEmpresa: 'bodega' });
    central.baseEnlace.mockReturnValue(
      'https://app.ejemplo.test/restablecer-contrasena?empresa=bodega',
    );
    repositorio.cuentaParaRestablecer.mockResolvedValue(9);
    repositorio.enEmpresa.mockImplementation(function (
      _empresa: number,
      operacion: (tx: Transaccion) => Promise<unknown>,
    ) {
      return operacion(TX);
    });
    enlaces.emitir.mockResolvedValue({
      token: 'secreto',
      correo: 'ana@bodega.test',
      venceEn: VENCE,
    });
    enlaces.consumir.mockResolvedValue({
      usuarioId: 9,
      proposito: 'restablecimiento_contrasena',
      correo: 'ana@bodega.test',
    });
    repositorio.requisitos.mockResolvedValue({ clase: 'empleado', permisos: [] });
    tareas = new TareasCuentasService({ emitirAgrupada: jest.fn() } as unknown as AlertasService);
    servicio = new RestablecimientoService(
      central as unknown as CentralCuentasService,
      repositorio as unknown as CuentasRepository,
      enlaces as unknown as EnlacesCuentaService,
      envio as unknown as EnvioEnlacesService,
      limites as unknown as LimitesEnlacesService,
      tareas,
      limitesCuentas as unknown as LimitesCuentasService,
      ingresosMfa as unknown as IngresosMfaService,
    );
  });

  describe('solicitar', function () {
    it.each([
      ['una cuenta con correo verificado', 9, { id: 4, codigoEmpresa: 'bodega' }],
      ['un correo sin cuenta', null, { id: 4, codigoEmpresa: 'bodega' }],
      ['un código de empresa inexistente', 9, null],
    ])('responde lo mismo para %s', async function (_caso, cuenta, empresa) {
      repositorio.cuentaParaRestablecer.mockResolvedValue(cuenta);
      central.empresa.mockResolvedValue(empresa);

      await expect(
        servicio.solicitar({ codigoEmpresa: 'bodega', correo: ' Ana@Bodega.test ' }, CONTEXTO),
      ).resolves.toEqual({ mensaje: MENSAJE_RESTABLECIMIENTO_SOLICITADO });
      expect(limites.registrarSolicitud).toHaveBeenCalledWith({
        proposito: 'restablecimiento_contrasena',
        ip: CONTEXTO.ip,
        empresaId: empresa ? 4 : 0,
        correo: 'ana@bodega.test',
      });
    });

    it('emite y envía en segundo plano solo si hay una cuenta que se puede restablecer', async function () {
      await servicio.solicitar({ codigoEmpresa: 'bodega', correo: 'ana@bodega.test' }, CONTEXTO);
      await tareas.esperar();
      expect(repositorio.cuentaParaRestablecer).toHaveBeenCalledWith(4, 'ana@bodega.test');
      expect(repositorio.enEmpresa).toHaveBeenCalledWith(4, expect.any(Function));
      expect(enlaces.emitir).toHaveBeenCalledWith(
        { empresaId: 4, usuarioId: 9, proposito: 'restablecimiento_contrasena' },
        TX,
      );
      expect(envio.enviar).toHaveBeenCalledWith({
        proposito: 'restablecimiento_contrasena',
        destinatario: 'ana@bodega.test',
        base: 'https://app.ejemplo.test/restablecer-contrasena?empresa=bodega',
        token: 'secreto',
        venceEn: VENCE,
      });

      envio.enviar.mockClear();
      repositorio.cuentaParaRestablecer.mockResolvedValue(null);
      await servicio.solicitar({ codigoEmpresa: 'bodega', correo: 'otro@bodega.test' }, CONTEXTO);
      await tareas.esperar();
      expect(envio.enviar).not.toHaveBeenCalled();

      enlaces.emitir.mockRejectedValue(new EnlaceNoEmitido('correo_sin_verificar'));
      repositorio.cuentaParaRestablecer.mockResolvedValue(9);
      await servicio.solicitar({ codigoEmpresa: 'bodega', correo: 'ana@bodega.test' }, CONTEXTO);
      await tareas.esperar();
      expect(envio.enviar).not.toHaveBeenCalled();
    });

    it('con el correo en pausa responde igual para todos, sin buscar la cuenta ni gastar límites (D205)', async function () {
      envio.exigirSinPausa.mockRejectedValue(new Error('en pausa'));
      await expect(
        servicio.solicitar({ codigoEmpresa: 'bodega', correo: 'ana@bodega.test' }, CONTEXTO),
      ).rejects.toThrow('en pausa');
      expect(central.empresa).not.toHaveBeenCalled();
      expect(limites.registrarSolicitud).not.toHaveBeenCalled();
      expect(enlaces.emitir).not.toHaveBeenCalled();
    });

    it('pedirlo no quita ningún bloqueo, y sin cuenta no gasta la capacidad de la empresa (D224, D225)', async function () {
      repositorio.cuentaParaRestablecer.mockResolvedValue(null);
      await servicio.solicitar({ codigoEmpresa: 'bodega', correo: 'otro@bodega.test' }, CONTEXTO);
      await tareas.esperar();
      expect(limites.registrarCapacidad).not.toHaveBeenCalled();

      repositorio.cuentaParaRestablecer.mockResolvedValue(9);
      await servicio.solicitar({ codigoEmpresa: 'bodega', correo: 'ana@bodega.test' }, CONTEXTO);
      await tareas.esperar();
      expect(limites.registrarCapacidad.mock.calls).toEqual([
        [{ proposito: 'restablecimiento_contrasena', empresaId: 4, correo: 'ana@bodega.test' }],
      ]);
      expect(limitesCuentas.registrarExito).not.toHaveBeenCalled();
    });

    it('sin capacidad responde igual, no envía nada (D224, D229)', async function () {
      limites.registrarCapacidad.mockRejectedValue(new DemasiadosIntentosEnlace(60));
      await expect(
        servicio.solicitar({ codigoEmpresa: 'bodega', correo: 'ana@bodega.test' }, CONTEXTO),
      ).resolves.toEqual({ mensaje: MENSAJE_RESTABLECIMIENTO_SOLICITADO });
      await tareas.esperar();
      expect(enlaces.emitir).not.toHaveBeenCalled();
      expect(envio.enviar).not.toHaveBeenCalled();
    });

    it('un fallo del envío no cambia la respuesta', async function () {
      envio.enviar.mockRejectedValue(new Error('sin proveedor'));
      await expect(
        servicio.solicitar({ codigoEmpresa: 'bodega', correo: 'ana@bodega.test' }, CONTEXTO),
      ).resolves.toEqual({ mensaje: MENSAJE_RESTABLECIMIENTO_SOLICITADO });
      await expect(tareas.esperar()).resolves.toBeUndefined();
    });
  });

  describe('completar', function () {
    it('consume el enlace, guarda Argon2id e invalida los demás enlaces de la cuenta', async function () {
      await servicio.completar(
        { codigoEmpresa: 'bodega', token, contrasena: 'clave-nueva-9' },
        CONTEXTO,
      );

      expect(enlaces.consumir).toHaveBeenCalledWith(
        { empresaId: 4, proposito: 'restablecimiento_contrasena', token },
        TX,
      );
      const [, , usuarioId, hash] = repositorio.fijarContrasena.mock.calls[0] as [
        unknown,
        number,
        number,
        string,
      ];
      expect(usuarioId).toBe(9);
      await expect(verificarContrasenaCuenta('clave-nueva-9', hash)).resolves.toMatchObject({
        valida: true,
      });
      expect(repositorio.invalidarPendientes).toHaveBeenCalledWith(TX, 4, 9, [
        'restablecimiento_contrasena',
        'cambio_correo',
      ]);
    });

    it.each([
      [
        'un enlace usado o vencido',
        { consumido: null, empresa: { id: 4, codigoEmpresa: 'bodega' } },
      ],
      ['otra empresa', { consumido: undefined, empresa: null }],
    ])('con %s responde 400 sin cambiar la contraseña', async function (_caso, datos) {
      if (datos.consumido === null) {
        enlaces.consumir.mockResolvedValue(null);
      }
      central.empresa.mockResolvedValue(datos.empresa);
      await expect(
        servicio.completar(
          { codigoEmpresa: 'bodega', token, contrasena: 'clave-nueva-9' },
          CONTEXTO,
        ),
      ).rejects.toThrow(new BadRequestException(MENSAJE_ENLACE_NO_VALIDO));
      expect(repositorio.fijarContrasena).not.toHaveBeenCalled();
      expect(limitesCuentas.registrarExito).not.toHaveBeenCalled();
    });

    it('sin MFA exigido quita solo el bloqueo de inicio de sesión de esa cuenta (D225)', async function () {
      await expect(servicio.completar(solicitud, CONTEXTO)).resolves.toEqual({
        codigoEmpresa: 'bodega',
        mfa: null,
      });
      expect(limitesCuentas.registrarExito.mock.calls).toEqual([
        [
          {
            operacion: 'inicio_sesion',
            ip: CONTEXTO.ip,
            empresa: 'bodega',
            correo: 'ana@bodega.test',
          },
        ],
      ]);
      expect(ingresosMfa.crear).not.toHaveBeenCalled();
    });

    it.each([
      [true, ['ana@bodega.test', 'respaldo@bodega.test']],
      [false, []],
    ])(
      'quita el vínculo de Google en la misma transacción y avisa solo si lo había (%s)',
      async function (teniaGoogle, avisados) {
        repositorio.quitarVinculoGoogle.mockResolvedValue(teniaGoogle);
        envio.avisar.mockRejectedValue(new Error('sin proveedor'));
        await expect(servicio.completar(solicitud, CONTEXTO)).resolves.toMatchObject({ mfa: null });
        await tareas.esperar();
        expect(repositorio.quitarVinculoGoogle).toHaveBeenCalledWith(TX, 4, 9);
        expect(
          envio.avisar.mock.calls.map(function ([aviso, direccion]: unknown[]) {
            expect(aviso).toBe('google_retirado');
            return direccion;
          }),
        ).toEqual(avisados);
      },
    );

    it('con MFA exigido pide el factor y conserva el bloqueo hasta completarlo (D225)', async function () {
      const mfa = { token: '4.x', venceEn: VENCE.toISOString(), requiere: 'verificacion' };
      repositorio.requisitos.mockResolvedValue({ clase: 'dueno', permisos: [] });
      ingresosMfa.crear.mockResolvedValue(mfa);
      await expect(servicio.completar(solicitud, CONTEXTO)).resolves.toEqual({
        codigoEmpresa: 'bodega',
        mfa,
      });
      expect(ingresosMfa.crear).toHaveBeenCalledWith(
        expect.objectContaining({ empresaId: 4, usuarioId: 9, metodo: 'central' }),
      );
      expect(limitesCuentas.registrarExito).not.toHaveBeenCalled();
    });

    it('si no se puede quitar el bloqueo, el cambio ya hecho no se informa como fallo', async function () {
      limitesCuentas.registrarExito.mockRejectedValue(new Error('sin almacén'));
      await expect(servicio.completar(solicitud, CONTEXTO)).resolves.toMatchObject({ mfa: null });
    });

    it('un token con formato inválido no consulta la base y cuenta el fallo', async function () {
      await expect(
        servicio.completar(
          { codigoEmpresa: 'bodega', token: 'x', contrasena: 'clave-nueva-9' },
          CONTEXTO,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(repositorio.enEmpresa).not.toHaveBeenCalled();
      expect(limites.registrarFalloConsumo).toHaveBeenCalled();
    });
  });
});
