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
const MOTIVO = 'El canal volvió a funcionar';

describe('AvisosPlataformaService (D187, D188, D190 a D192)', function () {
  const repositorio = { listar: jest.fn(), reenviar: jest.fn() };

  function crear(esperas: string | undefined, canal = true) {
    return new AvisosPlataformaService(
      repositorio as unknown as AvisosPlataformaRepository,
      {
        disponible: function () {
          return canal;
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
      21,
      1,
      MOTIVO,
    );
  });

  it.each([
    [null, 403],
    ['invalida', 400],
    ['inexistente', 404],
    ['estado', 409],
    ['sin_correo', 409],
    ['plazo', 409],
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
