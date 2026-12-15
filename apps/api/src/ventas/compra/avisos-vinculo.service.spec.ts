import type { ConfigService } from '@nestjs/config';
import type { EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import type { AvisosVinculoRepository } from './avisos-vinculo.repository';
import {
  AvisosVinculoService,
  INTERVALO_AVISOS_MS,
  MAXIMO_INTENTOS_AVISO,
} from './avisos-vinculo.service';

const AVISO = {
  id: 1,
  empresaId: 4,
  tipo: 'perfil_separado' as const,
  intentos: 1,
  correo: 'Ana@Acceso.test',
};

describe('AvisosVinculoService (D180)', function () {
  const repositorio = {
    empresasConPendientes: jest.fn(),
    tomar: jest.fn(),
    enviado: jest.fn(),
    fallido: jest.fn(),
  };
  const envio = { avisar: jest.fn() };
  const configuracion = { get: jest.fn() };
  const servicio = new AvisosVinculoService(
    repositorio as unknown as AvisosVinculoRepository,
    envio as unknown as EnvioEnlacesService,
    configuracion as unknown as ConfigService,
  );

  beforeEach(function () {
    for (const grupo of [repositorio, envio, configuracion]) {
      for (const simulado of Object.values(grupo)) {
        simulado.mockReset();
      }
    }
    repositorio.empresasConPendientes.mockResolvedValue([4]);
    repositorio.tomar.mockResolvedValue(null);
  });

  afterEach(async function () {
    await servicio.onModuleDestroy();
    jest.useRealTimers();
  });

  it('envía cada aviso al correo de acceso y lo marca enviado', async function () {
    repositorio.tomar.mockResolvedValueOnce(AVISO);
    await servicio.procesar();
    expect(envio.avisar).toHaveBeenCalledWith('perfil_separado', 'ana@acceso.test');
    expect(repositorio.enviado).toHaveBeenCalledWith(AVISO);
    expect(repositorio.fallido).not.toHaveBeenCalled();
  });

  it('sin correo verificado no envía y lo cierra como no entregado', async function () {
    const aviso = { ...AVISO, correo: null };
    repositorio.tomar.mockResolvedValueOnce(aviso);
    await servicio.procesar();
    expect(envio.avisar).not.toHaveBeenCalled();
    expect(repositorio.fallido).toHaveBeenCalledWith(aviso, 'sin_correo_verificado', true);
  });

  it.each([
    [1, false],
    [MAXIMO_INTENTOS_AVISO - 1, false],
    [MAXIMO_INTENTOS_AVISO, true],
  ])('un fallo en el intento %i es definitivo: %s', async function (intentos, definitivo) {
    const aviso = { ...AVISO, intentos };
    repositorio.tomar.mockResolvedValueOnce(aviso);
    envio.avisar.mockRejectedValue(new Error());
    await servicio.procesar();
    expect(repositorio.fallido).toHaveBeenCalledWith(aviso, 'envio_fallido', definitivo);
    expect(repositorio.enviado).not.toHaveBeenCalled();
  });

  it('el error de una empresa no detiene a las demás', async function () {
    repositorio.empresasConPendientes.mockResolvedValue([4, 5]);
    repositorio.tomar.mockRejectedValueOnce(new Error()).mockResolvedValueOnce(AVISO);
    await servicio.procesar();
    expect(repositorio.enviado).toHaveBeenCalledTimes(1);
  });

  it('revisa la cola periódicamente, salvo que se desactive', async function () {
    jest.useFakeTimers();
    configuracion.get.mockReturnValue('desactivados');
    servicio.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(INTERVALO_AVISOS_MS);
    expect(repositorio.empresasConPendientes).not.toHaveBeenCalled();
    configuracion.get.mockReturnValue(undefined);
    servicio.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(INTERVALO_AVISOS_MS);
    expect(repositorio.empresasConPendientes).toHaveBeenCalledTimes(1);
  });
});
