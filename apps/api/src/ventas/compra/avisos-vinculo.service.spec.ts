import type { ConfigService } from '@nestjs/config';
import {
  AvisoNoEnviado,
  ResultadoAvisoIncierto,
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

const AMBITO = { tipo: 'instancia' as const, huella: 'a'.repeat(64) };
const CLAVE = `${AVISO.identificador}:1`;

describe('AvisosVinculoService (D180, D187, D189, D200, D201)', function () {
  const repositorio = {
    empresasConPendientes: jest.fn(),
    cerrarAgotados: jest.fn(),
    marcarVencidos: jest.fn(),
    aplazarPorAmbito: jest.fn(),
    aplazarAmbito: jest.fn(),
    tomar: jest.fn(),
    tomarConsulta: jest.fn(),
    enviado: jest.fn(),
    incierto: jest.fn(),
    rechazado: jest.fn(),
  };
  const envio = {
    avisar: jest.fn(),
    disponible: jest.fn(),
    ambito: jest.fn(),
    admiteConsulta: jest.fn(),
    consultar: jest.fn(),
  };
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
    envio.ambito.mockReturnValue(AMBITO);
    envio.admiteConsulta.mockReturnValue(false);
    jest.spyOn(Math, 'random').mockReturnValue(0);
    repositorio.empresasConPendientes.mockResolvedValue([4]);
    repositorio.tomar.mockResolvedValue(null);
    repositorio.tomarConsulta.mockResolvedValue(null);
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
    expect(repositorio.tomar).toHaveBeenCalledWith(4, [60_000, 120_000], AMBITO, 20);
    expect(repositorio.enviado).toHaveBeenCalledWith(AVISO);
    expect(repositorio.rechazado).not.toHaveBeenCalled();
    expect(repositorio.incierto).not.toHaveBeenCalled();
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

  it('cada reintento lleva la misma clave', async function () {
    repositorio.tomar.mockResolvedValueOnce(AVISO).mockResolvedValueOnce({ ...AVISO, intentos: 2 });
    envio.avisar.mockRejectedValueOnce(new AvisoNoEnviado());
    await servicio.procesar();
    expect(envio.avisar).toHaveBeenCalledTimes(2);
    expect(envio.avisar.mock.calls[0]).toEqual(envio.avisar.mock.calls[1]);
    expect(repositorio.enviado).toHaveBeenCalledTimes(1);
  });

  it('si la respuesta no se puede guardar, lo intenta otra vez y luego queda incierta', async function () {
    repositorio.tomar.mockResolvedValueOnce(AVISO).mockResolvedValueOnce({ ...AVISO, id: 2 });
    repositorio.enviado
      .mockRejectedValueOnce(new Error())
      .mockResolvedValueOnce(undefined)
      .mockRejectedValue(new Error());
    await servicio.procesar();
    expect(envio.avisar).toHaveBeenCalledTimes(2);
    expect(repositorio.enviado).toHaveBeenCalledTimes(4);
    expect(repositorio.incierto).toHaveBeenCalledTimes(1);
    expect(repositorio.incierto).toHaveBeenCalledWith({ ...AVISO, id: 2 }, false);
  });

  it('un rechazo que no se puede guardar también queda incierto, sin otro envío', async function () {
    repositorio.tomar.mockResolvedValueOnce(AVISO);
    envio.avisar.mockRejectedValue(new AvisoNoEnviado());
    repositorio.rechazado.mockRejectedValue(new Error());
    await servicio.procesar();
    expect(envio.avisar).toHaveBeenCalledTimes(1);
    expect(repositorio.incierto).toHaveBeenCalledWith(AVISO, false);
  });

  it.each([new ResultadoAvisoIncierto(), new Error('conexión cortada')])(
    'sin una respuesta definitiva del proveedor el resultado es incierto, no un rechazo',
    async function (causa) {
      repositorio.tomar.mockResolvedValueOnce(AVISO);
      envio.avisar.mockRejectedValue(causa);
      await servicio.procesar();
      expect(repositorio.incierto).toHaveBeenCalledWith(AVISO, false);
      expect(repositorio.rechazado).not.toHaveBeenCalled();
    },
  );

  it('marca los intentos vencidos y aplaza por el ámbito antes de tomar avisos', async function () {
    await servicio.procesar();
    expect(repositorio.marcarVencidos).toHaveBeenCalledWith(4, false);
    expect(repositorio.aplazarPorAmbito).toHaveBeenCalledWith(4, AMBITO);
    const orden = [
      repositorio.marcarVencidos,
      repositorio.cerrarAgotados,
      repositorio.aplazarPorAmbito,
      repositorio.tomar,
    ].map(function (simulado) {
      return simulado.mock.invocationCallOrder[0];
    });
    expect(
      [...orden].sort(function (a, b) {
        return a - b;
      }),
    ).toEqual(orden);
  });

  it('sin consulta en el canal no intenta reconciliar', async function () {
    await servicio.procesar();
    expect(repositorio.tomarConsulta).not.toHaveBeenCalled();
    expect(envio.consultar).not.toHaveBeenCalled();
  });

  describe('con un doble que admite consultar el resultado', function () {
    beforeEach(function () {
      envio.admiteConsulta.mockReturnValue(true);
      repositorio.tomarConsulta.mockResolvedValueOnce(AVISO);
    });

    it.each(['aceptado', 'entregado'])(
      'un envío %s se marca enviado sin otro correo',
      async function (respuesta) {
        envio.consultar.mockResolvedValue(respuesta);
        await servicio.procesar();
        expect(envio.consultar).toHaveBeenCalledWith(CLAVE);
        expect(repositorio.enviado).toHaveBeenCalledWith(AVISO);
        expect(envio.avisar).not.toHaveBeenCalled();
      },
    );

    it('un envío que no ocurrió vuelve al calendario', async function () {
      envio.consultar.mockResolvedValue('no_enviado');
      await servicio.procesar();
      expect(repositorio.rechazado).toHaveBeenCalledWith(AVISO, 60_000, null, AMBITO);
    });

    it('un resultado desconocido no cambia nada', async function () {
      envio.consultar.mockResolvedValue('desconocido');
      await servicio.procesar();
      expect(repositorio.enviado).not.toHaveBeenCalled();
      expect(repositorio.rechazado).not.toHaveBeenCalled();
      expect(repositorio.aplazarAmbito).not.toHaveBeenCalled();
    });

    it('el Retry-After de una consulta aplaza el ámbito y no resuelve el envío', async function () {
      envio.consultar.mockRejectedValue(new AvisoNoEnviado(900));
      await servicio.procesar();
      expect(repositorio.aplazarAmbito).toHaveBeenCalledWith(4, AMBITO, 900_000);
      expect(repositorio.rechazado).not.toHaveBeenCalled();
    });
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
      crear('60,60,60,60,60,60');
    }).toThrow();
  });

  it.each([
    [1, 60_000],
    [2, 120_000],
    [3, null],
  ])('un rechazo en el intento %i espera %s ms', async function (intentos, espera) {
    const aviso = { ...AVISO, intentos };
    repositorio.tomar.mockResolvedValueOnce(aviso);
    envio.avisar.mockRejectedValue(new AvisoNoEnviado());
    await servicio.procesar();
    expect(repositorio.rechazado).toHaveBeenCalledWith(aviso, espera, null, AMBITO);
    expect(repositorio.enviado).not.toHaveBeenCalled();
  });

  it('entrega el Retry-After del proveedor al guardar el fallo, también en el último intento', async function () {
    const ultimo = { ...AVISO, intentos: 3 };
    repositorio.tomar.mockResolvedValueOnce(AVISO).mockResolvedValueOnce(ultimo);
    envio.avisar.mockRejectedValue(new AvisoNoEnviado(900));
    await servicio.procesar();
    expect(repositorio.rechazado).toHaveBeenNthCalledWith(1, AVISO, 60_000, 900_000, AMBITO);
    expect(repositorio.rechazado).toHaveBeenNthCalledWith(2, ultimo, null, 900_000, AMBITO);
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

  it('reparte por turnos, no pasa del cupo y la siguiente vuelta empieza por quien sigue (D204)', async function () {
    valores.AVISOS_VINCULO_POR_MINUTO = '4';
    servicio = crear('60,120');
    delete valores.AVISOS_VINCULO_POR_MINUTO;
    repositorio.empresasConPendientes.mockResolvedValue([4, 5, 6]);
    repositorio.tomar.mockImplementation(function (empresaId: number) {
      return Promise.resolve({ ...AVISO, empresaId });
    });
    function atendidas() {
      return repositorio.tomar.mock.calls.map(function ([empresaId]: unknown[]) {
        return empresaId;
      });
    }
    await servicio.procesar();
    expect(atendidas()).toEqual([4, 5, 6, 4]);
    expect(envio.avisar).toHaveBeenCalledTimes(4);
    repositorio.tomar.mockClear();
    await servicio.procesar();
    expect(atendidas()).toEqual([5, 6, 4, 5]);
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
