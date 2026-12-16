import type { ConfigService } from '@nestjs/config';
import { CODIGO_REAUTENTICACION_PENDIENTE } from '@almacenity/tipos';
import type { EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import { ESPERAS_INICIALES_AVISOS } from '../../ventas/compra/reglas-avisos-vinculo';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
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
  const repositorio = { listar: jest.fn(), enRevision: jest.fn(), reenviar: jest.fn() };

  function crear(esperas: string | undefined, canal = true) {
    return new AvisosPlataformaService(
      repositorio as unknown as AvisosPlataformaRepository,
      {
        disponible: function () {
          return canal;
        },
        ambito: function () {
          return { tipo: 'instancia', huella: AMBITO };
        },
      } as EnvioEnlacesService,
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
});
