import type { ConfigService } from '@nestjs/config';
import {
  AvisoNoEnviado,
  type EnvioEnlacesService,
} from '../../seguridad/enlaces/envio-enlaces.service';
import type { AvisosVinculoRepository } from './avisos-vinculo.repository';
import { AvisosVinculoService } from './avisos-vinculo.service';
import { INTERVALO_AVISOS_MS } from './reglas-avisos-vinculo';

const AVISO = {
  id: 1,
  empresaId: 4,
  identificador: '7d4c1c0e-0b0f-4a55-9f7e-3f6f0a1b2c3d',
  tipo: 'perfil_separado' as const,
  primerVinculo: false,
  generacion: 1,
  intentos: 1,
  correo: 'Ana@Acceso.test',
};

const CLAVE = `${AVISO.identificador}:1`;

describe('AvisosVinculoService (D180, D187)', function () {
  const repositorio = {
    empresasConPendientes: jest.fn(),
    cerrarAgotados: jest.fn(),
    tomar: jest.fn(),
    enviado: jest.fn(),
    fallido: jest.fn(),
  };
  const envio = { avisar: jest.fn(), disponible: jest.fn() };
  const valores: Record<string, string | undefined> = {};
  const configuracion = {
    get: function (variable: string) {
      return valores[variable];
    },
  };
  let servicio: AvisosVinculoService;

  function crear(esperas: string | undefined) {
    valores.AVISOS_VINCULO_ESPERAS_SEGUNDOS = esperas;
    return new AvisosVinculoService(
      repositorio as unknown as AvisosVinculoRepository,
      envio as unknown as EnvioEnlacesService,
      configuracion as unknown as ConfigService,
    );
  }

  beforeEach(function () {
    for (const grupo of [repositorio, envio]) {
      for (const simulado of Object.values(grupo)) {
        simulado.mockReset();
      }
    }
    envio.disponible.mockReturnValue(true);
    jest.spyOn(Math, 'random').mockReturnValue(0);
    repositorio.empresasConPendientes.mockResolvedValue([4]);
    repositorio.tomar.mockResolvedValue(null);
    delete valores.AVISOS_VINCULO;
    servicio = crear('60,120');
  });

  afterEach(async function () {
    await servicio.onModuleDestroy();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('envía cada aviso al correo de acceso y lo marca enviado', async function () {
    repositorio.tomar.mockResolvedValueOnce(AVISO);
    await servicio.procesar();
    expect(envio.avisar).toHaveBeenCalledWith('perfil_separado', 'ana@acceso.test', CLAVE);
    expect(repositorio.tomar).toHaveBeenCalledWith(4, [60_000, 120_000]);
    expect(repositorio.enviado).toHaveBeenCalledWith(AVISO);
    expect(repositorio.fallido).not.toHaveBeenCalled();
  });

  it('el primer vínculo usa su propio texto', async function () {
    repositorio.tomar.mockResolvedValueOnce({
      ...AVISO,
      tipo: 'perfil_recibido',
      primerVinculo: true,
    });
    await servicio.procesar();
    expect(envio.avisar).toHaveBeenCalledWith('perfil_vinculado', 'ana@acceso.test', CLAVE);
  });

  it('cada reintento lleva la misma clave, también si falla al marcarlo', async function () {
    repositorio.tomar.mockResolvedValueOnce(AVISO).mockResolvedValueOnce({ ...AVISO, intentos: 2 });
    repositorio.enviado.mockRejectedValueOnce(new Error());
    await servicio.procesar();
    await servicio.procesar();
    expect(envio.avisar).toHaveBeenCalledTimes(2);
    expect(envio.avisar.mock.calls[0]).toEqual(envio.avisar.mock.calls[1]);
    expect(repositorio.enviado).toHaveBeenCalledTimes(2);
  });

  it('cierra los avisos con los intentos agotados antes de tomar otros', async function () {
    await servicio.procesar();
    expect(repositorio.cerrarAgotados).toHaveBeenCalledWith(4, 3);
  });

  it('sin esperas configuradas deja la cola pendiente y no la revisa', async function () {
    jest.useFakeTimers();
    servicio = crear(undefined);
    servicio.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(INTERVALO_AVISOS_MS);
    await servicio.procesar();
    expect(repositorio.empresasConPendientes).not.toHaveBeenCalled();
  });

  it('no arranca con esperas fuera de los límites', function () {
    expect(function () {
      crear('300,60');
    }).toThrow();
  });

  it('sin correo verificado no envía y lo cierra como no entregado', async function () {
    const aviso = { ...AVISO, correo: null };
    repositorio.tomar.mockResolvedValueOnce(aviso);
    await servicio.procesar();
    expect(envio.avisar).not.toHaveBeenCalled();
    expect(repositorio.fallido).toHaveBeenCalledWith(aviso, 'sin_correo_verificado', null);
  });

  it.each([
    [1, 60_000],
    [2, 120_000],
    [3, null],
  ])('un fallo en el intento %i espera %s ms', async function (intentos, espera) {
    const aviso = { ...AVISO, intentos };
    repositorio.tomar.mockResolvedValueOnce(aviso);
    envio.avisar.mockRejectedValue(new Error());
    await servicio.procesar();
    expect(repositorio.fallido).toHaveBeenCalledWith(aviso, 'envio_fallido', espera);
    expect(repositorio.enviado).not.toHaveBeenCalled();
  });

  it('usa el Retry-After del proveedor cuando es mayor, sin abrir más intentos', async function () {
    const ultimo = { ...AVISO, intentos: 3 };
    repositorio.tomar.mockResolvedValueOnce(AVISO).mockResolvedValueOnce(ultimo);
    envio.avisar.mockRejectedValue(new AvisoNoEnviado(900));
    await servicio.procesar();
    expect(repositorio.fallido).toHaveBeenNthCalledWith(1, AVISO, 'envio_fallido', 900_000);
    expect(repositorio.fallido).toHaveBeenNthCalledWith(2, ultimo, 'envio_fallido', null);
  });

  it('una generación nueva usa otra clave', async function () {
    repositorio.tomar.mockResolvedValueOnce({ ...AVISO, generacion: 2 });
    await servicio.procesar();
    expect(envio.avisar).toHaveBeenCalledWith(
      'perfil_separado',
      'ana@acceso.test',
      `${AVISO.identificador}:2`,
    );
  });

  it('sin canal de correo no gasta intentos: la cola sigue pendiente', async function () {
    envio.disponible.mockReturnValue(false);
    servicio.onApplicationBootstrap();
    await servicio.procesar();
    expect(repositorio.empresasConPendientes).not.toHaveBeenCalled();
  });

  it('el error de una empresa no detiene a las demás', async function () {
    repositorio.empresasConPendientes.mockResolvedValue([4, 5]);
    repositorio.tomar.mockRejectedValueOnce(new Error()).mockResolvedValueOnce(AVISO);
    await servicio.procesar();
    expect(repositorio.enviado).toHaveBeenCalledTimes(1);
  });

  it('revisa la cola periódicamente, salvo que se desactive', async function () {
    jest.useFakeTimers();
    valores.AVISOS_VINCULO = 'desactivados';
    servicio.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(INTERVALO_AVISOS_MS);
    expect(repositorio.empresasConPendientes).not.toHaveBeenCalled();
    delete valores.AVISOS_VINCULO;
    servicio.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(INTERVALO_AVISOS_MS);
    expect(repositorio.empresasConPendientes).toHaveBeenCalledTimes(1);
  });
});
