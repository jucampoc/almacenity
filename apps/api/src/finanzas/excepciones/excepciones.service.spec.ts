import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  PERMISOS_DESARROLLADOR,
  PERMISOS_ROL_PREDETERMINADO,
  type RolPredeterminado,
  type SolicitudAccionExcepcionPago,
} from '@almacenity/tipos';
import { Prisma } from '../../generated/prisma/client';
import { ExcepcionesRepository } from './excepciones.repository';
import {
  coincideConEvento,
  eventoEsperado,
  ExcepcionesService,
  MENSAJE_ACCION_NO_DISPONIBLE,
  MENSAJE_CLAVE_EXCEPCION_REUTILIZADA,
  MENSAJE_CUSTODIA_OBLIGATORIA,
  MENSAJE_DEVOLUCION_OBLIGATORIA,
  MENSAJE_ENTREGA_NO_CUSTODIO,
  MENSAJE_ENTREGA_OBLIGATORIA,
  MENSAJE_FECHA_ANTERIOR,
  MENSAJE_FECHA_FUTURA,
  MENSAJE_PERSONA_INVALIDA,
  MENSAJE_RECEPTOR_IGUAL,
  MENSAJE_RECEPTOR_NO_ELEGIBLE,
  MENSAJE_TRANSFERENCIA_EN_BANCO,
  MENSAJE_VERSION_EXCEPCION,
  validarFechaHecho,
} from './excepciones.service';

const TX = { soy: 'transaccion' };
const ABIERTA_EN = new Date('2026-11-18T10:00:00.000Z');
const CLAVE = '0d3c1f0e-4b7a-4c55-9a51-8e5f1f6b2a10';

function fila(cambios: Record<string, unknown> = {}) {
  return {
    id: 7,
    version: 1,
    estado: 'abierta',
    custodia: 'persona',
    custodioId: 4,
    resultado: null,
    abiertaEn: ABIERTA_EN,
    cargaInicial: false,
    cerradaEn: null,
    custodio: { id: 4, nombre: 'Carlos' },
    abiertaPor: { id: 2, nombre: 'Laura' },
    cerradaPor: null,
    pago: {
      id: 70,
      monto: new Prisma.Decimal('15000.5'),
      medio: 'efectivo',
      fecha: ABIERTA_EN,
      confirmado: false,
      cuadreId: null,
      recibidoPorId: 4,
      recibidoPor: { id: 4, nombre: 'Carlos' },
    },
    factura: { numero: 31, pedido: { numero: 57, cliente: { nombre: 'Tienda' } } },
    _count: { eventos: 1 },
    eventos: [],
    reembolso: null,
    ...cambios,
  };
}

function solicitud(
  cambios: Partial<SolicitudAccionExcepcionPago> = {},
): SolicitudAccionExcepcionPago {
  return {
    accion: 'devolver_al_cliente',
    nota: '  Devuelto en la tienda  ',
    fechaHecho: '2026-11-19T15:00:00.000Z',
    medioSalida: 'efectivo',
    entregadoPorId: 4,
    versionEsperada: 1,
    claveIdempotencia: CLAVE,
    ...cambios,
  };
}

describe('eventoEsperado', function () {
  it('normaliza la nota y la referencia vacía', function () {
    const evento = eventoEsperado(7, solicitud({ referencia: '   ' }), 2);

    expect(evento).toMatchObject({
      excepcionId: 7,
      tipo: 'devuelta',
      registradoPorId: 2,
      entregadoPorId: 4,
      nota: 'Devuelto en la tienda',
      referencia: null,
      medioSalida: 'efectivo',
    });
  });

  it.each([
    [{ accion: 'verificar_recepcion' as const }, MENSAJE_CUSTODIA_OBLIGATORIA],
    [
      { accion: 'verificar_recepcion' as const, custodia: 'persona' as const },
      'Indica la persona que tiene el dinero',
    ],
    [
      { accion: 'entregar_a_bodega' as const, recibidoPorId: undefined },
      MENSAJE_ENTREGA_OBLIGATORIA,
    ],
    [
      { accion: 'devolver_al_cliente' as const, medioSalida: undefined },
      MENSAJE_DEVOLUCION_OBLIGATORIA,
    ],
  ])('rechaza con 400 los datos faltantes de %o', function (cambios, mensaje) {
    expect(function () {
      eventoEsperado(7, solicitud(cambios), 2);
    }).toThrow(new BadRequestException([mensaje]));
  });

  it('entregar a la bodega deja la custodia en quien recibe', function () {
    expect(
      eventoEsperado(
        7,
        solicitud({ accion: 'entregar_a_bodega', entregadoPorId: 4, recibidoPorId: 2 }),
        9,
      ),
    ).toMatchObject({
      tipo: 'entregado_a_bodega',
      entregadoPorId: 4,
      recibidoPorId: 2,
      custodiaResultante: 'persona',
      custodioResultanteId: 2,
      registradoPorId: 9,
    });
  });
});

describe('coincideConEvento', function () {
  const esperado = eventoEsperado(7, solicitud({ referencia: 'R-1' }), 2);
  const existente = {
    id: 1,
    excepcionId: 7,
    tipo: 'devuelta' as const,
    registradoPorId: 2,
    entregadoPorId: 4,
    recibidoPorId: null,
    custodiaResultante: null,
    custodioResultanteId: null,
    nota: 'Devuelto en la tienda',
    referencia: 'R-1',
    fechaHecho: new Date('2026-11-19T15:00:00.000Z'),
    reembolso: { medioSalida: 'efectivo' as const },
  };

  it('acepta el mismo cuerpo', function () {
    expect(coincideConEvento(existente, esperado)).toBe(true);
  });

  it.each([
    ['otra excepción', { excepcionId: 8 }],
    ['otro usuario', { registradoPorId: 3 }],
    ['otra nota', { nota: 'Otra' }],
    ['otra referencia', { referencia: 'R-2' }],
    ['otra fecha', { fechaHecho: new Date('2026-11-19T15:00:01.000Z') }],
    ['otro medio de salida', { reembolso: { medioSalida: 'transferencia' as const } }],
    ['otra persona que entrega', { entregadoPorId: 5 }],
  ])('rechaza %s', function (_caso, cambios) {
    expect(coincideConEvento({ ...existente, ...cambios }, esperado)).toBe(false);
  });
});

describe('validarFechaHecho', function () {
  const ahora = new Date('2026-11-20T12:00:00.000Z');

  it('acepta desde la apertura hasta un minuto en el futuro', function () {
    expect(function () {
      validarFechaHecho(ABIERTA_EN, ABIERTA_EN, ahora);
      validarFechaHecho(new Date('2026-11-20T12:01:00.000Z'), ABIERTA_EN, ahora);
    }).not.toThrow();
  });

  it('rechaza una fecha futura y una anterior a la anulación', function () {
    expect(function () {
      validarFechaHecho(new Date('2026-11-20T12:01:01.000Z'), ABIERTA_EN, ahora);
    }).toThrow(new BadRequestException([MENSAJE_FECHA_FUTURA]));
    expect(function () {
      validarFechaHecho(new Date('2026-11-18T09:59:59.999Z'), ABIERTA_EN, ahora);
    }).toThrow(new BadRequestException([MENSAJE_FECHA_ANTERIOR]));
  });
});

describe('ExcepcionesService.ejecutarAccion', function () {
  let servicio: ExcepcionesService;
  const orden: string[] = [];
  const repositorio = {
    listar: jest.fn(),
    buscarDetalle: jest.fn(),
    enTransaccion: jest.fn(),
    bloquearClave: jest.fn(),
    buscarEventoPorClave: jest.fn(),
    bloquearExcepcion: jest.fn(),
    buscarUsuario: jest.fn(),
    crearEvento: jest.fn(),
    crearReembolso: jest.fn(),
    actualizarExcepcion: jest.fn(),
  };

  function usuario(
    id: number,
    rol: RolPredeterminado | 'desarrollador' = 'encargada',
    agregados: string[] = [],
    activo = true,
  ) {
    const delRol: readonly string[] =
      rol === 'desarrollador' ? PERMISOS_DESARROLLADOR : PERMISOS_ROL_PREDETERMINADO[rol];
    return {
      id,
      activo,
      clase: rol === 'dueno' || rol === 'cliente' || rol === 'desarrollador' ? rol : 'empleado',
      rolAsignado: {
        permisos: [...delRol, ...agregados].map(function (permiso: string) {
          return { permiso };
        }),
      },
    };
  }

  beforeEach(async function () {
    orden.length = 0;
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.enTransaccion.mockImplementation(function (
      operacion: (tx: unknown) => Promise<unknown>,
    ) {
      return operacion(TX);
    });
    repositorio.bloquearClave.mockImplementation(function () {
      orden.push('clave');
      return Promise.resolve();
    });
    repositorio.buscarEventoPorClave.mockResolvedValue(null);
    repositorio.bloquearExcepcion.mockImplementation(function () {
      orden.push('excepcion');
      return Promise.resolve(true);
    });
    repositorio.buscarDetalle.mockResolvedValue(fila());
    repositorio.buscarUsuario.mockImplementation(function (_tx: unknown, id: number) {
      return Promise.resolve(usuario(id));
    });
    repositorio.crearEvento.mockImplementation(function () {
      orden.push('evento');
      return Promise.resolve({ id: 33 });
    });
    repositorio.crearReembolso.mockImplementation(function () {
      orden.push('reembolso');
      return Promise.resolve();
    });
    repositorio.actualizarExcepcion.mockImplementation(function () {
      orden.push('actualizar');
      return Promise.resolve();
    });
    const modulo = await Test.createTestingModule({
      providers: [ExcepcionesService, { provide: ExcepcionesRepository, useValue: repositorio }],
    }).compile();
    servicio = modulo.get(ExcepcionesService);
  });

  it('devolver registra el evento, un reembolso por el monto total y cierra, en ese orden', async function () {
    const resultado = await servicio.ejecutarAccion(7, solicitud(), 2);

    expect(resultado.creado).toBe(true);
    expect(orden).toEqual(['clave', 'excepcion', 'evento', 'reembolso', 'actualizar']);
    expect(repositorio.crearReembolso).toHaveBeenCalledWith(TX, {
      pagoId: 70,
      excepcionId: 7,
      eventoId: 33,
      monto: new Prisma.Decimal('15000.5'),
      medioSalida: 'efectivo',
      entregadoPorId: 4,
      registradoPorId: 2,
      fechaDevolucion: new Date('2026-11-19T15:00:00.000Z'),
      referencia: null,
    });
    expect(repositorio.actualizarExcepcion).toHaveBeenCalledWith(TX, 7, {
      custodia: 'persona',
      custodioId: 4,
      cierre: { resultado: 'devuelta', cerradaPorId: 2, cerradaEn: expect.any(Date) as Date },
    });
  });

  it('una versión distinta responde 409 con la versión actual sin escribir', async function () {
    repositorio.buscarDetalle.mockResolvedValue(fila({ version: 3 }));

    await expect(servicio.ejecutarAccion(7, solicitud(), 2)).rejects.toEqual(
      new ConflictException({
        statusCode: 409,
        message: MENSAJE_VERSION_EXCEPCION,
        error: 'Conflict',
        version: 3,
      }),
    );
    expect(repositorio.crearEvento).not.toHaveBeenCalled();
  });

  it('una excepción inexistente responde 404', async function () {
    repositorio.bloquearExcepcion.mockResolvedValue(false);

    await expect(servicio.ejecutarAccion(7, solicitud(), 2)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('una acción fuera de la matriz responde 409', async function () {
    await expect(
      servicio.ejecutarAccion(7, solicitud({ accion: 'marcar_no_recibida' }), 2),
    ).rejects.toEqual(new ConflictException(MENSAJE_ACCION_NO_DISPONIBLE));
    expect(repositorio.crearEvento).not.toHaveBeenCalled();
  });

  it('un reintento idéntico devuelve el estado actual sin escribir', async function () {
    repositorio.buscarEventoPorClave.mockResolvedValue({
      id: 33,
      excepcionId: 7,
      tipo: 'devuelta',
      registradoPorId: 2,
      entregadoPorId: 4,
      recibidoPorId: null,
      custodiaResultante: null,
      custodioResultanteId: null,
      nota: 'Devuelto en la tienda',
      referencia: null,
      fechaHecho: new Date('2026-11-19T15:00:00.000Z'),
      reembolso: { medioSalida: 'efectivo' },
    });
    repositorio.buscarDetalle.mockResolvedValue(fila({ version: 2, estado: 'cerrada' }));

    const resultado = await servicio.ejecutarAccion(7, solicitud(), 2);

    expect(resultado.creado).toBe(false);
    expect(repositorio.bloquearExcepcion).not.toHaveBeenCalled();
    expect(repositorio.crearEvento).not.toHaveBeenCalled();
  });

  it('la misma clave con otro cuerpo responde 409', async function () {
    repositorio.buscarEventoPorClave.mockResolvedValue({
      id: 33,
      excepcionId: 7,
      tipo: 'devuelta',
      registradoPorId: 2,
      entregadoPorId: 4,
      recibidoPorId: null,
      custodiaResultante: null,
      custodioResultanteId: null,
      nota: 'Otra nota',
      referencia: null,
      fechaHecho: new Date('2026-11-19T15:00:00.000Z'),
      reembolso: { medioSalida: 'efectivo' },
    });

    await expect(servicio.ejecutarAccion(7, solicitud(), 2)).rejects.toEqual(
      new ConflictException(MENSAJE_CLAVE_EXCEPCION_REUTILIZADA),
    );
  });

  it('si la clave choca al insertar, relee fuera de la transacción y compara el cuerpo', async function () {
    const choque = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '7.10.0',
      meta: {
        driverAdapterError: {
          cause: {
            table: 'excepciones_pago_eventos',
            constraint: { index: 'excepciones_pago_eventos_clave_idempotencia_key' },
          },
        },
      },
    });
    repositorio.crearEvento.mockRejectedValue(choque);
    repositorio.buscarEventoPorClave.mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: 34,
      excepcionId: 7,
      tipo: 'devuelta',
      registradoPorId: 2,
      entregadoPorId: 4,
      recibidoPorId: null,
      custodiaResultante: null,
      custodioResultanteId: null,
      nota: 'Devuelto en la tienda',
      referencia: null,
      fechaHecho: new Date('2026-11-19T15:00:00.000Z'),
      reembolso: { medioSalida: 'efectivo' },
    });

    const resultado = await servicio.ejecutarAccion(7, solicitud(), 2);

    expect(resultado.creado).toBe(false);
    expect(repositorio.buscarEventoPorClave).toHaveBeenLastCalledWith(CLAVE);
    expect(repositorio.buscarDetalle).toHaveBeenLastCalledWith(7, undefined);
  });

  it('si la clave choca con un evento que la empresa no ve, responde 409 sin datos del evento ajeno', async function () {
    const choque = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '7.10.0',
      meta: {
        driverAdapterError: {
          cause: {
            table: 'excepciones_pago_eventos',
            constraint: { index: 'excepciones_pago_eventos_clave_idempotencia_key' },
          },
        },
      },
    });
    repositorio.crearEvento.mockRejectedValue(choque);
    repositorio.buscarEventoPorClave.mockResolvedValue(null);

    await expect(servicio.ejecutarAccion(7, solicitud(), 2)).rejects.toThrow(
      new ConflictException(MENSAJE_CLAVE_EXCEPCION_REUTILIZADA),
    );
  });

  describe('entregar a la bodega', function () {
    function entrega(cambios: Partial<SolicitudAccionExcepcionPago> = {}) {
      return solicitud({
        accion: 'entregar_a_bodega',
        entregadoPorId: 4,
        recibidoPorId: 2,
        ...cambios,
      });
    }

    it('pasa la custodia a quien recibe sin cerrar', async function () {
      await servicio.ejecutarAccion(7, entrega(), 2);

      expect(repositorio.actualizarExcepcion).toHaveBeenCalledWith(TX, 7, {
        custodia: 'persona',
        custodioId: 2,
        cierre: null,
      });
      expect(repositorio.crearReembolso).not.toHaveBeenCalled();
    });

    it.each([
      ['quien entrega no es el custodio', { entregadoPorId: 9 }, MENSAJE_ENTREGA_NO_CUSTODIO],
      ['quien recibe es el mismo', { recibidoPorId: 4 }, MENSAJE_RECEPTOR_IGUAL],
    ])('rechaza cuando %s', async function (_caso, cambios, mensaje) {
      await expect(servicio.ejecutarAccion(7, entrega(cambios), 2)).rejects.toEqual(
        new ConflictException(mensaje),
      );
    });

    it('rechaza a un receptor inactivo, sin permiso o con solo la concesión retirada cuadres.registrar, y acepta uno con pagos.resolver_anulados concedido', async function () {
      repositorio.buscarUsuario.mockResolvedValueOnce(usuario(2, 'encargada', [], false));
      await expect(servicio.ejecutarAccion(7, entrega(), 2)).rejects.toEqual(
        new ConflictException(MENSAJE_PERSONA_INVALIDA),
      );
      repositorio.buscarUsuario.mockResolvedValueOnce(usuario(2, 'empacador'));
      await expect(servicio.ejecutarAccion(7, entrega(), 2)).rejects.toEqual(
        new ConflictException(MENSAJE_RECEPTOR_NO_ELEGIBLE),
      );
      repositorio.buscarUsuario.mockResolvedValueOnce(usuario(2, 'desarrollador'));
      await expect(servicio.ejecutarAccion(7, entrega(), 2)).rejects.toEqual(
        new ConflictException(MENSAJE_RECEPTOR_NO_ELEGIBLE),
      );
      repositorio.buscarUsuario.mockResolvedValueOnce(
        usuario(2, 'empacador', ['cuadres.registrar']),
      );
      await expect(servicio.ejecutarAccion(7, entrega(), 2)).rejects.toEqual(
        new ConflictException(MENSAJE_RECEPTOR_NO_ELEGIBLE),
      );
      repositorio.buscarUsuario.mockResolvedValueOnce(
        usuario(2, 'empacador', ['pagos.resolver_anulados']),
      );
      await expect(servicio.ejecutarAccion(7, entrega(), 2)).resolves.toMatchObject({
        creado: true,
      });
    });
  });

  it('la devolución de efectivo la entrega quien lo tiene; desde el banco, cualquier persona activa', async function () {
    await expect(servicio.ejecutarAccion(7, solicitud({ entregadoPorId: 9 }), 2)).rejects.toEqual(
      new ConflictException(MENSAJE_ENTREGA_NO_CUSTODIO),
    );

    repositorio.buscarDetalle.mockResolvedValue(
      fila({ custodia: 'banco', custodioId: null, custodio: null }),
    );
    await expect(
      servicio.ejecutarAccion(7, solicitud({ entregadoPorId: 9, medioSalida: 'transferencia' }), 2),
    ).resolves.toMatchObject({ creado: true });
    expect(repositorio.buscarUsuario).toHaveBeenLastCalledWith(TX, 9);
  });

  it('verificar una transferencia exige que quede en el banco', async function () {
    repositorio.buscarDetalle.mockResolvedValue(
      fila({
        custodia: 'sin_verificar',
        custodioId: null,
        custodio: null,
        pago: { ...fila().pago, medio: 'transferencia' },
      }),
    );

    await expect(
      servicio.ejecutarAccion(
        7,
        solicitud({ accion: 'verificar_recepcion', custodia: 'persona', custodioId: 4 }),
        2,
      ),
    ).rejects.toEqual(new ConflictException(MENSAJE_TRANSFERENCIA_EN_BANCO));
  });
});
