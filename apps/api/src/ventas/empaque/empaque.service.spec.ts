import { Test } from '@nestjs/testing';
import { EmpaqueRepository } from './empaque.repository';
import { EmpaqueService, POR_PAGINA_EMPAQUE } from './empaque.service';

const UBICACION = { id: 3, cuarto: 'Cuarto 1', caja: 'Caja 2' };

function crearFila() {
  return {
    numero: 15,
    creadoEn: new Date('2026-11-01T15:00:00.000Z'),
    nota: 'Empacar aparte',
    cliente: { id: 4, nombre: 'Tienda La Esquina' },
    detalles: [
      {
        varianteId: 10,
        cantidad: 2,
        variante: {
          nombre: 'Azul',
          codigo: 'T-AZ',
          producto: {
            codigo: 'P-007',
            nombre: 'Toalla',
            manejaVariantes: true,
            ubicacion: UBICACION,
          },
        },
      },
      {
        varianteId: 11,
        cantidad: 1,
        variante: {
          nombre: 'Única',
          codigo: null,
          producto: {
            codigo: 'P-001',
            nombre: 'Escoba',
            manejaVariantes: false,
            ubicacion: null,
          },
        },
      },
    ],
  };
}

describe('EmpaqueService', function () {
  let servicio: EmpaqueService;
  const repositorio = { listarPorEmpacar: jest.fn() };

  beforeEach(async function () {
    repositorio.listarPorEmpacar.mockReset();
    const modulo = await Test.createTestingModule({
      providers: [EmpaqueService, { provide: EmpaqueRepository, useValue: repositorio }],
    }).compile();
    servicio = modulo.get(EmpaqueService);
  });

  it('usa la página 1 y el tamaño por defecto', async function () {
    repositorio.listarPorEmpacar.mockResolvedValue([[], 0]);

    await expect(servicio.listarPorEmpacar({})).resolves.toEqual({
      pedidos: [],
      total: 0,
      pagina: 1,
      porPagina: POR_PAGINA_EMPAQUE,
      totalPaginas: 0,
    });
    expect(repositorio.listarPorEmpacar).toHaveBeenCalledWith({ saltar: 0, tomar: 20 });
  });

  it('calcula el salto y el total de páginas', async function () {
    repositorio.listarPorEmpacar.mockResolvedValue([[], 11]);

    const pagina = await servicio.listarPorEmpacar({ pagina: 3, porPagina: 5 });

    expect(repositorio.listarPorEmpacar).toHaveBeenCalledWith({ saltar: 10, tomar: 5 });
    expect(pagina).toMatchObject({ total: 11, pagina: 3, porPagina: 5, totalPaginas: 3 });
  });

  it('mapea cliente, fecha, nota, líneas y ubicación, y oculta el nombre de la variante única', async function () {
    repositorio.listarPorEmpacar.mockResolvedValue([[crearFila()], 1]);

    const { pedidos } = await servicio.listarPorEmpacar({});

    expect(pedidos).toEqual([
      {
        numero: 15,
        fecha: '2026-11-01T15:00:00.000Z',
        cliente: { id: 4, nombre: 'Tienda La Esquina' },
        nota: 'Empacar aparte',
        lineas: [
          {
            varianteId: 10,
            codigo: 'P-007',
            nombre: 'Toalla',
            variante: 'Azul',
            codigoVariante: 'T-AZ',
            cantidad: 2,
            ubicacion: UBICACION,
          },
          {
            varianteId: 11,
            codigo: 'P-001',
            nombre: 'Escoba',
            variante: null,
            codigoVariante: null,
            cantidad: 1,
            ubicacion: null,
          },
        ],
      },
    ]);
  });
});
