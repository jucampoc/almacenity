import { Logger } from '@nestjs/common';
import type {
  ClientePlataforma,
  ConexionPlataformaService,
} from '../conexion/conexion-plataforma.service';
import {
  ConsumoVerificacionCorreoService,
  ErrorVerificacionNoDisponible,
  MENSAJE_VERIFICACION_NO_DISPONIBLE,
} from './consumo-verificacion-correo.service';
import { calcularHashToken, generarTokenVerificacion } from './token-verificacion';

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
  const conexion = { ejecutar } as unknown as ConexionPlataformaService;
  return { conexion, consultas, ejecutar };
}

describe('ConsumoVerificacionCorreoService', function () {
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

  it('envía a la función solo el hash del token y devuelve verificado si la función lo confirma', async function () {
    const token = generarTokenVerificacion();
    const { conexion, consultas } = conexionFalsa(function () {
      return Promise.resolve([{ verificado: true }]);
    });

    const resultado = await new ConsumoVerificacionCorreoService(conexion).consumir(token);

    expect(resultado).toEqual({ verificado: true });
    expect(consultas).toEqual([
      {
        texto: expect.stringContaining(
          'SELECT public.consumir_verificacion_correo_operador(?) AS "verificado"',
        ) as string,
        valores: [calcularHashToken(token)],
      },
    ]);
    expect(JSON.stringify(consultas)).not.toContain(token);
  });

  it.each([
    ['falso', [{ verificado: false }]],
    ['nulo', [{ verificado: null }]],
    ['sin filas', []],
  ])('un resultado %s de la función es el resultado genérico', async function (_caso, filas) {
    const { conexion } = conexionFalsa(function () {
      return Promise.resolve(filas);
    });

    const resultado = await new ConsumoVerificacionCorreoService(conexion).consumir(
      generarTokenVerificacion(),
    );

    expect(resultado).toEqual({ verificado: false });
  });

  it.each([
    ['vacío', ''],
    ['corto', 'a'.repeat(42)],
    ['largo', 'a'.repeat(44)],
    ['con relleno', `${'a'.repeat(42)}=`],
    ['con caracteres de base64 estándar', `${'a'.repeat(42)}+`],
    ['que es un hash', 'a'.repeat(64)],
    ['nulo', null],
    ['numérico', 42],
    ['objeto', { token: 'a'.repeat(43) }],
  ])('un token %s da el resultado genérico sin consultar la base', async function (_caso, token) {
    const { conexion, ejecutar } = conexionFalsa(function () {
      return Promise.resolve([{ verificado: true }]);
    });

    const resultado = await new ConsumoVerificacionCorreoService(conexion).consumir(token);

    expect(resultado).toEqual({ verificado: false });
    expect(ejecutar).not.toHaveBeenCalled();
  });

  it('todos los fallos de token devuelven el mismo objeto, que no se puede modificar', async function () {
    const { conexion } = conexionFalsa(function () {
      return Promise.resolve([{ verificado: false }]);
    });
    const servicio = new ConsumoVerificacionCorreoService(conexion);

    const porFormato = await servicio.consumir('x');
    const porFuncion = await servicio.consumir(generarTokenVerificacion());

    expect(porFormato).toBe(porFuncion);
    expect(Object.isFrozen(porFormato)).toBe(true);
  });

  it('un error de la base se convierte en un error fijo, sin causa ni secretos', async function () {
    const token = generarTokenVerificacion();
    const hash = calcularHashToken(token);
    const { conexion } = conexionFalsa(function () {
      return Promise.reject(
        Object.assign(new Error(`fallo con ${token} y ${hash} en postgresql://u:clave@h/b`), {
          meta: { hash },
        }),
      );
    });

    const error = await new ConsumoVerificacionCorreoService(conexion)
      .consumir(token)
      .catch(function (fallo: unknown) {
        return fallo;
      });

    expect(error).toBeInstanceOf(ErrorVerificacionNoDisponible);
    const detalle = error as Error;
    expect(detalle.message).toBe(MENSAJE_VERIFICACION_NO_DISPONIBLE);
    expect(detalle.cause).toBeUndefined();
    const texto = JSON.stringify(detalle) + String(detalle.stack) + detalle.message;
    for (const secreto of [token, hash, 'postgresql://', 'clave']) {
      expect(texto).not.toContain(secreto);
    }
  });

  it('un error al abrir la conexión también se convierte en el error fijo', async function () {
    const conexion = {
      ejecutar: function () {
        throw new Error('La conexión de plataforma ya se cerró.');
      },
    } as unknown as ConexionPlataformaService;

    await expect(
      new ConsumoVerificacionCorreoService(conexion).consumir(generarTokenVerificacion()),
    ).rejects.toThrow(new ErrorVerificacionNoDisponible());
  });
});
