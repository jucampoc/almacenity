import type { ConfigService } from '@nestjs/config';
import { CODIGO_REAUTENTICACION_PENDIENTE } from '@almacenity/tipos';
import {
  AvisoNoEnviado,
  ResultadoAvisoIncierto,
  type EnvioEnlacesService,
} from '../../seguridad/enlaces/envio-enlaces.service';
import { ESPERAS_INICIALES_AVISOS } from '../../ventas/compra/reglas-avisos-vinculo';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import type { RechazosSoporteService } from '../rechazos-soporte/rechazos-soporte.service';
import type { AvisosPlataformaRepository } from './avisos-plataforma.repository';
import { AvisosPlataformaService } from './avisos-plataforma.service';

const SESION: SesionPlataformaActual = {
  identificador: 'identificador-de-prueba',
  operadorId: 3,
  versionCredencial: 1,
  mfaCompletado: true,
  venceEn: new Date(),
};
const AMBITO = 'a'.repeat(64);
const MOTIVO = 'El canal volvió a funcionar';

describe('AvisosPlataformaService (D187, D188, D190 a D192, D200 a D202)', function () {
  const repositorio = {
    listar: jest.fn(),
    enRevision: jest.fn(),
    reenviar: jest.fn(),
    prepararCierre: jest.fn(),
    cerrar: jest.fn(),
  };
  const rechazos = { registrar: jest.fn() };
  const envio = { admiteConsulta: jest.fn(), consultar: jest.fn() };

  function crear(esperas: string | undefined, canal = true) {
    return new AvisosPlataformaService(
      repositorio as unknown as AvisosPlataformaRepository,
      {
        ...envio,
        disponible: function () {
          return canal;
        },
        ambito: function () {
          return { tipo: 'instancia', huella: AMBITO };
        },
      } as unknown as EnvioEnlacesService,
      rechazos as unknown as RechazosSoporteService,
      {
        get: function () {
          return esperas;
        },
      } as unknown as ConfigService,
    );
  }

  beforeEach(function () {
    repositorio.listar.mockReset().mockResolvedValue([]);
    repositorio.reenviar.mockReset();
    rechazos.registrar.mockReset().mockResolvedValue(undefined);
    repositorio.cerrar.mockReset().mockResolvedValue('registrada');
    repositorio.prepararCierre
      .mockReset()
      .mockResolvedValue({ resultado: 'lista', identificador: 'aviso-1', ambito: AMBITO });
    envio.admiteConsulta.mockReset().mockReturnValue(true);
    envio.consultar.mockReset().mockResolvedValue('entregado');
  });

  it.each([
    [undefined, true, 'sin_calendario'],
    [ESPERAS_INICIALES_AVISOS, false, 'sin_canal'],
    [ESPERAS_INICIALES_AVISOS, true, null],
  ])('informa el bloqueo operativo (%s, %s): %s', async function (esperas, canal, bloqueo) {
    await expect(crear(esperas, canal).listar('hash', { reclamoId: 7 })).resolves.toEqual({
      avisos: [],
      bloqueoAvisos: bloqueo,
    });
  });

  it('reenvía con el hash de la sesión, la generación vista y el motivo recortado', async function () {
    repositorio.reenviar.mockResolvedValue({ resultado: 'registrada', generacion: 2 });
    await expect(
      crear(undefined).reenviar(SESION, 21, { generacion: 1, motivo: ` ${MOTIVO} ` }),
    ).resolves.toEqual({ id: 21, generacion: 2 });
    expect(repositorio.reenviar).toHaveBeenCalledWith(
      hashDeIdentificadorSesion(SESION.identificador),
      { id: 21, generacion: 1, motivo: MOTIVO, ambito: AMBITO, aceptaDuplicado: false },
    );
  });

  it('solo acepta el posible duplicado si quien reenvía lo pide de forma expresa', async function () {
    repositorio.reenviar.mockResolvedValue({ resultado: 'registrada', generacion: 2 });
    await crear(undefined).reenviar(SESION, 21, {
      generacion: 1,
      motivo: MOTIVO,
      aceptaDuplicado: true,
    });
    expect(repositorio.reenviar).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ aceptaDuplicado: true }),
    );
  });

  it('lista los avisos en revisión por páginas, sin el total de cada fila', async function () {
    const fecha = new Date('2026-12-15T15:00:00.000Z');
    const fila = {
      id: 21,
      empresa: 'Bodega de prueba',
      tipo: 'perfil_separado',
      correccionId: 4,
      reclamoId: null,
      generacion: 1,
      intentos: 1,
      revisionDesde: fecha,
      motivoRevision: 'resultado_incierto',
      plazoProveedorEn: null,
      ultimoIntento: {
        generacion: 1,
        estado: 'incierto',
        iniciadoEn: '2026-12-15T10:00:00-05:00',
        resueltoEn: null,
      },
      destinatarioVerificado: true,
      reenvioDisponibleEn: null,
    };
    repositorio.enRevision.mockReset().mockResolvedValue([{ ...fila, total: 41 }]);
    await expect(crear(undefined).enRevision(SESION, 'resultado_incierto', 3)).resolves.toEqual({
      avisos: [
        {
          ...fila,
          revisionDesde: fecha.toISOString(),
          ultimoIntento: { ...fila.ultimoIntento, iniciadoEn: fecha.toISOString() },
        },
      ],
      total: 41,
      pagina: 3,
      porPagina: 20,
    });
    expect(repositorio.enRevision).toHaveBeenCalledWith(
      hashDeIdentificadorSesion(SESION.identificador),
      'resultado_incierto',
      AMBITO,
      40,
      20,
    );
  });

  it.each([
    [null, 403],
    ['invalida', 400],
    ['inexistente', 404],
    ['estado', 409],
    ['sin_correo', 409],
    ['plazo', 409],
    ['incierto', 409],
    ['limite', 429],
  ])('%s responde %i', async function (resultado, status) {
    repositorio.reenviar.mockResolvedValue(resultado && { resultado, generacion: null });
    await expect(
      crear(undefined).reenviar(SESION, 21, { generacion: 1, motivo: MOTIVO }),
    ).rejects.toMatchObject({ status });
  });

  it('sin reautenticación reciente la pide', async function () {
    repositorio.reenviar.mockResolvedValue({ resultado: 'reautenticacion', generacion: null });
    await expect(
      crear(undefined).reenviar(SESION, 21, { generacion: 1, motivo: MOTIVO }),
    ).rejects.toMatchObject({
      status: 403,
      response: { codigo: CODIGO_REAUTENTICACION_PENDIENTE },
    });
  });

  describe('cierre sin reenvío de un resultado incierto (D203)', function () {
    const CONFIRMADA = { generacion: 1, resultado: 'entrega_confirmada' as const, motivo: MOTIVO };
    const SIN_CONFIRMAR = { ...CONFIRMADA, resultado: 'entrega_no_confirmada' as const };

    it('sin confirmar no consulta al proveedor ni afirma que llegó', async function () {
      await expect(crear(undefined).cerrar(SESION, 21, SIN_CONFIRMAR)).resolves.toEqual({
        id: 21,
        resultado: 'entrega_no_confirmada',
      });
      expect(envio.consultar).not.toHaveBeenCalled();
      expect(repositorio.cerrar).toHaveBeenCalledWith(
        hashDeIdentificadorSesion(SESION.identificador),
        { id: 21, ...SIN_CONFIRMAR },
      );
    });

    it('con la entrega confirmada pregunta por ese envío y solo entonces lo registra', async function () {
      await crear(undefined).cerrar(SESION, 21, CONFIRMADA);
      expect(envio.consultar).toHaveBeenCalledWith('aviso-1:1');
      expect(repositorio.cerrar).toHaveBeenCalledWith(expect.any(String), {
        id: 21,
        ...CONFIRMADA,
      });
    });

    it.each(['aceptado', 'no_enviado', 'desconocido'])(
      'si el proveedor responde «%s» no hay evidencia de entrega y no cambia nada',
      async function (respuesta) {
        envio.consultar.mockResolvedValue(respuesta);
        await expect(crear(undefined).cerrar(SESION, 21, CONFIRMADA)).rejects.toMatchObject({
          status: 409,
          response: { impedimento: 'sin_evidencia' },
        });
        expect(repositorio.cerrar).not.toHaveBeenCalled();
      },
    );

    it('sin consulta en el canal, o con un envío de otro ámbito, no admite confirmar', async function () {
      envio.admiteConsulta.mockReturnValue(false);
      await expect(crear(undefined).cerrar(SESION, 21, CONFIRMADA)).rejects.toMatchObject({
        status: 409,
      });
      envio.admiteConsulta.mockReturnValue(true);
      repositorio.prepararCierre.mockResolvedValue({
        resultado: 'lista',
        identificador: 'aviso-1',
        ambito: 'b'.repeat(64),
      });
      await expect(crear(undefined).cerrar(SESION, 21, CONFIRMADA)).rejects.toMatchObject({
        status: 409,
      });
      expect(envio.consultar).not.toHaveBeenCalled();
      expect(repositorio.cerrar).not.toHaveBeenCalled();
    });

    it.each([
      [new AvisoNoEnviado(900), 409],
      [new AvisoNoEnviado(), 503],
      [new ResultadoAvisoIncierto(), 503],
    ])('si la consulta falla el aviso no cambia', async function (causa, status) {
      envio.consultar.mockRejectedValue(causa);
      await expect(crear(undefined).cerrar(SESION, 21, CONFIRMADA)).rejects.toMatchObject({
        status,
      });
      expect(repositorio.cerrar).not.toHaveBeenCalled();
    });

    it.each([
      [null, 403],
      ['reautenticacion', 403],
      ['inexistente', 404],
      ['estado', 409],
    ])(
      '%s responde %i, también antes de consultar al proveedor',
      async function (resultado, status) {
        repositorio.cerrar.mockResolvedValue(resultado);
        repositorio.prepararCierre.mockResolvedValue(resultado && { resultado });
        for (const solicitud of [SIN_CONFIRMAR, CONFIRMADA]) {
          await expect(crear(undefined).cerrar(SESION, 21, solicitud)).rejects.toMatchObject({
            status,
          });
        }
        expect(envio.consultar).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['reautenticacion', 'sin_reautenticacion'],
      ['inexistente', 'objeto_inexistente'],
      ['estado', 'estado_no_admitido'],
      ['invalida', 'motivo_no_admitido'],
      [null, 'sin_permiso'],
    ])(
      'el rechazo %s se audita como %s, sin el motivo escrito (D209)',
      async function (resultado, codigo) {
        repositorio.cerrar.mockResolvedValue(resultado);
        await expect(crear(undefined).cerrar(SESION, 21, SIN_CONFIRMAR)).rejects.toThrow();
        expect(rechazos.registrar.mock.calls).toEqual([[SESION, 'cierre_aviso', '21', codigo]]);
      },
    );

    it('audita la falta de evidencia y el plazo del proveedor, pero no una consulta caída ni un cierre aceptado', async function () {
      envio.consultar.mockResolvedValue('aceptado');
      await expect(crear(undefined).cerrar(SESION, 21, CONFIRMADA)).rejects.toThrow();
      envio.consultar.mockRejectedValue(new AvisoNoEnviado(900));
      await expect(crear(undefined).cerrar(SESION, 21, CONFIRMADA)).rejects.toThrow();
      envio.consultar.mockRejectedValue(new ResultadoAvisoIncierto());
      await expect(crear(undefined).cerrar(SESION, 21, CONFIRMADA)).rejects.toThrow();
      await crear(undefined).cerrar(SESION, 21, SIN_CONFIRMAR);
      expect(rechazos.registrar.mock.calls).toEqual([
        [SESION, 'cierre_aviso', '21', 'sin_evidencia'],
        [SESION, 'cierre_aviso', '21', 'plazo_proveedor'],
      ]);
    });

    it('un motivo que la base no admite responde 400', async function () {
      repositorio.cerrar.mockResolvedValue('invalida');
      await expect(crear(undefined).cerrar(SESION, 21, SIN_CONFIRMAR)).rejects.toMatchObject({
        status: 400,
      });
    });
  });
});
