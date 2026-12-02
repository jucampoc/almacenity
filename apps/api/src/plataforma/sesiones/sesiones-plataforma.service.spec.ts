import { Logger } from '@nestjs/common';
import type {
  ClientePlataforma,
  ConexionPlataformaService,
} from '../conexion/conexion-plataforma.service';
import {
  ErrorSesionesNoDisponibles,
  esFormatoDeIdentificadorSesion,
  generarIdentificadorSesion,
  hashDeIdentificadorSesion,
  MENSAJE_SESIONES_NO_DISPONIBLES,
  SesionesPlataformaService,
} from './sesiones-plataforma.service';

interface Consulta {
  texto: string;
  valores: unknown[];
}

function conexionFalsa(respuesta: () => Promise<unknown>) {
  const consultas: Consulta[] = [];
  const cliente = {
    $queryRaw: function (partes: TemplateStringsArray, ...valores: unknown[]) {
      consultas.push({ texto: partes.join('?'), valores });
      return respuesta();
    },
  } as unknown as ClientePlataforma;
  const ejecutar = jest.fn(function (operacion: (cliente: ClientePlataforma) => Promise<unknown>) {
    return operacion(cliente);
  });
  return { conexion: { ejecutar } as unknown as ConexionPlataformaService, consultas, ejecutar };
}

describe('SesionesPlataformaService', function () {
  const registros: jest.SpyInstance[] = [];

  beforeEach(function () {
    for (const metodo of ['log', 'error', 'warn', 'debug', 'verbose', 'fatal'] as const) {
      registros.push(jest.spyOn(Logger.prototype, metodo).mockImplementation());
      registros.push(jest.spyOn(Logger, metodo).mockImplementation());
    }
    for (const metodo of ['log', 'error', 'warn', 'info', 'debug'] as const) {
      registros.push(jest.spyOn(console, metodo).mockImplementation());
    }
  });

  afterEach(function () {
    for (const registro of registros) {
      expect(registro).not.toHaveBeenCalled();
      registro.mockRestore();
    }
    registros.length = 0;
  });

  it('genera identificadores de 32 bytes en base64url, distintos y con hash SHA-256', function () {
    const identificadores = Array.from({ length: 500 }, function () {
      return generarIdentificadorSesion();
    });

    expect(new Set(identificadores).size).toBe(identificadores.length);
    for (const identificador of identificadores) {
      expect(esFormatoDeIdentificadorSesion(identificador)).toBe(true);
      expect(Buffer.from(identificador, 'base64url')).toHaveLength(32);
      expect(hashDeIdentificadorSesion(identificador)).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('crear envía solo el hash y entrega el identificador una vez', async function () {
    const { conexion, consultas } = conexionFalsa(function () {
      return Promise.resolve([{ id: 12 }]);
    });

    const creada = await new SesionesPlataformaService(conexion).crear(7);

    expect(creada).not.toBeNull();
    const identificador = (creada as { identificador: string }).identificador;
    expect(esFormatoDeIdentificadorSesion(identificador)).toBe(true);
    expect(Object.keys(creada as object)).toEqual(['identificador']);
    expect(consultas).toHaveLength(1);
    expect(consultas[0].texto).toContain('public.crear_sesion_operador(');
    expect(consultas[0].valores).toEqual([7, hashDeIdentificadorSesion(identificador)]);
    expect(JSON.stringify(consultas)).not.toContain(identificador);
  });

  it('crear devuelve null si la función no crea la sesión o el operador no es un entero positivo', async function () {
    const { conexion, ejecutar } = conexionFalsa(function () {
      return Promise.resolve([{ id: null }]);
    });
    const servicio = new SesionesPlataformaService(conexion);

    expect(await servicio.crear(7)).toBeNull();
    expect(await servicio.crear(0)).toBeNull();
    expect(await servicio.crear(1.5)).toBeNull();
    expect(ejecutar).toHaveBeenCalledTimes(1);
  });

  it('validar traduce la fila y devuelve null si no hay fila', async function () {
    const vence = new Date('2026-12-02T00:00:00Z');
    let filas: unknown[] = [
      { operador_id: 3, version_credencial: 2, mfa_completado: false, vence_en: vence },
    ];
    const { conexion, consultas } = conexionFalsa(function () {
      return Promise.resolve(filas);
    });
    const servicio = new SesionesPlataformaService(conexion);
    const identificador = generarIdentificadorSesion();

    expect(await servicio.validar(identificador)).toEqual({
      operadorId: 3,
      versionCredencial: 2,
      mfaCompletado: false,
      venceEn: vence,
    });
    filas = [];
    expect(await servicio.validar(identificador)).toBeNull();
    expect(consultas[0].valores).toEqual([hashDeIdentificadorSesion(identificador)]);
    expect(consultas[0].texto).toContain('public.validar_sesion_operador(');
  });

  it.each([
    ['vacío', ''],
    ['corto', 'a'.repeat(42)],
    ['con relleno', `${'a'.repeat(42)}=`],
    ['un hash', 'a'.repeat(64)],
    ['nulo', null],
    ['numérico', 5],
    ['objeto', {}],
  ])('un identificador %s no consulta la base', async function (_caso, identificador) {
    const { conexion, ejecutar } = conexionFalsa(function () {
      return Promise.resolve([{ cerrada: true }]);
    });
    const servicio = new SesionesPlataformaService(conexion);

    expect(await servicio.validar(identificador)).toBeNull();
    expect(await servicio.cerrar(identificador)).toBe(false);
    expect(await servicio.revocarTodas(identificador)).toBe(0);
    expect(ejecutar).not.toHaveBeenCalled();
  });

  it('cerrar y revocar devuelven lo que informa la función', async function () {
    let filas: unknown[] = [{ cerrada: true }];
    const { conexion } = conexionFalsa(function () {
      return Promise.resolve(filas);
    });
    const servicio = new SesionesPlataformaService(conexion);
    const identificador = generarIdentificadorSesion();

    expect(await servicio.cerrar(identificador)).toBe(true);
    filas = [{ cerrada: false }];
    expect(await servicio.cerrar(identificador)).toBe(false);
    filas = [{ total: 3 }];
    expect(await servicio.revocarTodas(identificador)).toBe(3);
    filas = [];
    expect(await servicio.revocarTodas(identificador)).toBe(0);
  });

  it('un fallo de la base se convierte en un error fijo, sin causa ni secretos', async function () {
    const identificador = generarIdentificadorSesion();
    const hash = hashDeIdentificadorSesion(identificador);
    const { conexion } = conexionFalsa(function () {
      return Promise.reject(
        new Error(`fallo con ${identificador} ${hash} postgresql://u:clave@h/b`),
      );
    });
    const servicio = new SesionesPlataformaService(conexion);

    for (const operacion of [
      function () {
        return servicio.crear(1);
      },
      function () {
        return servicio.validar(identificador);
      },
      function () {
        return servicio.cerrar(identificador);
      },
      function () {
        return servicio.revocarTodas(identificador);
      },
    ]) {
      const error = (await operacion().catch(function (fallo: unknown) {
        return fallo;
      })) as Error;
      expect(error).toBeInstanceOf(ErrorSesionesNoDisponibles);
      expect(error.message).toBe(MENSAJE_SESIONES_NO_DISPONIBLES);
      expect(error.cause).toBeUndefined();
      const texto = JSON.stringify(error) + String(error.stack);
      for (const secreto of [identificador, hash, 'postgresql://', 'clave']) {
        expect(texto).not.toContain(secreto);
      }
    }
  });
});
