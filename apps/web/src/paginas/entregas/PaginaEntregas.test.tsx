import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  PERMISOS_POR_ROL,
  type PedidoEntrega,
  type PerfilUsuario,
  type TableroEntregas,
  type UsuarioSesion,
} from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { obtenerDespachoEntregas, obtenerTableroEntregas } from '../../api/ventas';
import { renderizarComo } from '../../pruebas/catalogo';

vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, obtenerTableroEntregas: vi.fn(), obtenerDespachoEntregas: vi.fn() };
});

const obtenerSimulado = vi.mocked(obtenerTableroEntregas);
const despachoSimulado = vi.mocked(obtenerDespachoEntregas);

const DISTRIBUIDOR: UsuarioSesion = {
  id: 4,
  nombre: 'Distribuidor de prueba',
  rol: 'distribuidor',
};
const ENCARGADA: UsuarioSesion = { id: 2, nombre: 'Encargada de prueba', rol: 'encargada' };
const DISTRIBUIDOR_SIN_PERMISO: PerfilUsuario = {
  ...DISTRIBUIDOR,
  permisos: PERMISOS_POR_ROL.distribuidor.filter(function (permiso) {
    return permiso !== 'entregas.gestionar';
  }),
};
const EMPACADOR: UsuarioSesion = { id: 3, nombre: 'Empacador de prueba', rol: 'empacador' };
const DUENO: UsuarioSesion = { id: 1, nombre: 'Dueño de prueba', rol: 'dueno' };
const ENCARGADA_SIN_ASIGNAR: PerfilUsuario = {
  ...ENCARGADA,
  permisos: PERMISOS_POR_ROL.encargada.filter(function (permiso) {
    return permiso !== 'entregas.asignar';
  }),
};
const ENCARGADA_CON_PERMISO: PerfilUsuario = {
  ...ENCARGADA,
  permisos: [...PERMISOS_POR_ROL.encargada, 'entregas.gestionar'],
};

function crearPedido(cambios: Partial<PedidoEntrega> = {}): PedidoEntrega {
  return {
    numero: 15,
    estado: 'en_reparto',
    fecha: '2026-11-01T15:00:00.000Z',
    fechaEntrega: null,
    cliente: {
      id: 4,
      nombre: 'Tienda La Esquina',
      telefono: '300 000-0101',
      direccion: 'Calle 10 # 5-20, Barrio Centro',
    },
    nota: 'Timbrar dos veces',
    lineas: [
      {
        varianteId: 1,
        codigo: 'P-001',
        nombre: 'Escoba plástica',
        variante: null,
        codigoVariante: null,
        cantidad: 2,
      },
      {
        varianteId: 8,
        codigo: 'P-007',
        nombre: 'Toalla de baño',
        variante: 'Azul',
        codigoVariante: 'T-AZ',
        cantidad: 1,
      },
    ],
    ...cambios,
  };
}

const PROPIO = crearPedido();
const LIBRE = crearPedido({
  numero: 22,
  estado: 'empacado',
  nota: null,
  cliente: {
    id: 7,
    nombre: 'Miscelánea Don Pepe',
    telefono: '3011112233',
    direccion: 'Carrera 5 # 2-10',
  },
  lineas: [
    {
      varianteId: 3,
      codigo: 'P-003',
      nombre: 'Balde',
      variante: null,
      codigoVariante: null,
      cantidad: 4,
    },
  ],
});

function tablero(cambios: Partial<TableroEntregas> = {}): TableroEntregas {
  return { disponibles: [LIBRE], asignadas: [PROPIO], ...cambios };
}

function grupo(nombre: 'Mis entregas' | 'Disponibles') {
  return screen.getByRole('region', { name: new RegExp(`^${nombre}`) });
}

function tarjeta(numero: number) {
  return screen.getByRole('listitem', { name: `Pedido #${numero}` });
}

async function abrir(usuario: UsuarioSesion | PerfilUsuario = DISTRIBUIDOR) {
  renderizarComo(usuario, '/entregas');
  return screen.findByRole('heading', { level: 1, name: 'Entregas' });
}

describe('PaginaEntregas', function () {
  beforeEach(function () {
    obtenerSimulado.mockReset();
    obtenerSimulado.mockResolvedValue(tablero());
    despachoSimulado.mockReset();
    despachoSimulado.mockResolvedValue({ sinAsignar: [], asignados: [], repartidores: [] });
  });

  describe('datos', function () {
    it('separa mis entregas de las disponibles, con su conteo', async function () {
      await abrir();
      await screen.findByRole('list', { name: 'Mis entregas' });

      expect(grupo('Mis entregas')).toHaveAccessibleName('Mis entregas (1)');
      expect(grupo('Disponibles')).toHaveAccessibleName('Disponibles (1)');
      expect(
        within(grupo('Mis entregas')).getByRole('listitem', { name: 'Pedido #15' }),
      ).toBeInTheDocument();
      expect(
        within(grupo('Mis entregas')).queryByRole('listitem', { name: 'Pedido #22' }),
      ).not.toBeInTheDocument();
      expect(
        within(grupo('Disponibles')).getByRole('listitem', { name: 'Pedido #22' }),
      ).toBeInTheDocument();
      expect(
        within(grupo('Disponibles')).queryByRole('listitem', { name: 'Pedido #15' }),
      ).not.toBeInTheDocument();
      expect(obtenerSimulado).toHaveBeenCalledTimes(1);
    });

    it('muestra pedido, estado, cliente, dirección, teléfono, indicaciones y productos con cantidades', async function () {
      await abrir();
      await screen.findByRole('list', { name: 'Mis entregas' });

      const card = tarjeta(15);
      expect(within(card).getByRole('heading', { name: 'Pedido #15' })).toBeInTheDocument();
      expect(card).toHaveTextContent('En reparto');
      expect(card).toHaveTextContent('Tienda La Esquina');
      expect(card).toHaveTextContent('Calle 10 # 5-20, Barrio Centro');
      expect(card).toHaveTextContent('300 000-0101');
      expect(card).toHaveTextContent('IndicacionesTimbrar dos veces');
      expect(
        within(within(card).getByRole('list', { name: 'Productos del pedido #15' }))
          .getAllByRole('listitem')
          .map(function (item) {
            return item.textContent;
          }),
      ).toEqual(['2 ×Escoba plástica', '1 ×Toalla de baño (Azul)']);
      expect(tarjeta(22)).toHaveTextContent('Empacado');
      expect(tarjeta(22)).not.toHaveTextContent('Indicaciones');
      expect(screen.getByRole('main').textContent).not.toMatch(/\$|precio|costo|total/i);
    });

    it('ofrece llamar con tel: y abrir la dirección en mapas, con áreas táctiles de 48 px', async function () {
      await abrir();
      await screen.findByRole('list', { name: 'Mis entregas' });
      const card = tarjeta(15);

      const llamar = within(card).getByRole('link', { name: 'Llamar a Tienda La Esquina' });
      const mapas = within(card).getByRole('link', {
        name: 'Ver en mapas la dirección de Tienda La Esquina',
      });

      expect(llamar).toHaveAttribute('href', 'tel:3000000101');
      expect(mapas).toHaveAttribute(
        'href',
        `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Calle 10 # 5-20, Barrio Centro')}`,
      );
      expect(mapas).toHaveAttribute('target', '_blank');
      expect(mapas).toHaveAttribute('rel', 'noreferrer');
      for (const enlace of [llamar, mapas]) {
        expect(enlace.className).toContain('min-h-12');
      }
      expect(
        within(tarjeta(22)).getByRole('link', { name: 'Llamar a Miscelánea Don Pepe' }),
      ).toHaveAttribute('href', 'tel:3011112233');
    });
  });

  describe('estados', function () {
    it('muestra la carga mientras consulta', async function () {
      obtenerSimulado.mockReturnValue(new Promise(function () {}));
      await abrir();

      expect(screen.getByRole('status')).toHaveTextContent('Cargando entregas…');
      expect(screen.queryByRole('region', { name: /^Mis entregas/ })).not.toBeInTheDocument();
    });

    it('si falla muestra el error y Reintentar vuelve a consultar', async function () {
      const usuario = userEvent.setup();
      obtenerSimulado.mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']));
      await abrir();

      const alerta = await screen.findByRole('alert');
      expect(alerta).toHaveTextContent('Error del servidor');

      await usuario.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

      expect(await screen.findByRole('list', { name: 'Mis entregas' })).toBeInTheDocument();
      expect(obtenerSimulado).toHaveBeenCalledTimes(2);
    });

    it.each([
      [
        'sin entregas asignadas',
        'asignadas',
        'No tienes entregas asignadas',
        'Mis entregas',
        'Disponibles',
      ],
      [
        'sin pedidos disponibles',
        'disponibles',
        'No hay pedidos disponibles para repartir',
        'Disponibles',
        'Mis entregas',
      ],
    ] as const)(
      '%s muestra el vacío solo en su lista',
      async function (_caso, listaVacia, mensaje, vacio, lleno) {
        obtenerSimulado.mockResolvedValue(tablero({ [listaVacia]: [] }));
        await abrir();
        await screen.findByRole('region', { name: new RegExp(`^${lleno}`) });

        expect(within(grupo(vacio)).getByText(mensaje)).toBeInTheDocument();
        expect(grupo(vacio)).toHaveAccessibleName(`${vacio} (0)`);
        expect(within(grupo(vacio)).queryByRole('list')).not.toBeInTheDocument();
        expect(within(grupo(lleno)).getByRole('list', { name: lleno })).toBeInTheDocument();
        expect(screen.getAllByText(mensaje)).toHaveLength(1);
      },
    );

    it('sin ninguna entrega muestra ambos vacíos', async function () {
      obtenerSimulado.mockResolvedValue({ disponibles: [], asignadas: [] });
      await abrir();

      expect(await screen.findByText('No tienes entregas asignadas')).toBeInTheDocument();
      expect(screen.getByText('No hay pedidos disponibles para repartir')).toBeInTheDocument();
    });
  });

  describe('acceso', function () {
    it.each([
      ['un empacador sin permisos de entregas', EMPACADOR],
      ['un distribuidor al que se le quitó el permiso', DISTRIBUIDOR_SIN_PERMISO],
      ['una encargada a la que se le quitó entregas.asignar', ENCARGADA_SIN_ASIGNAR],
    ])('%s ve la página sin permiso y no consulta', async function (_caso, usuario) {
      renderizarComo(usuario, '/entregas');

      expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
      expect(obtenerSimulado).not.toHaveBeenCalled();
      expect(despachoSimulado).not.toHaveBeenCalled();
    });

    it.each([
      ['la encargada por defecto', ENCARGADA],
      ['el dueño por defecto', DUENO],
    ])(
      '%s entra con entregas.asignar al despacho y no consulta el tablero del repartidor',
      async function (_caso, usuario) {
        await abrir(usuario);

        expect(await screen.findByRole('region', { name: 'Sin asignar (0)' })).toBeInTheDocument();
        expect(screen.queryByText(/estará disponible próximamente/)).not.toBeInTheDocument();
        expect(screen.queryByRole('region', { name: /^Mis entregas/ })).not.toBeInTheDocument();
        expect(despachoSimulado).toHaveBeenCalledTimes(1);
        expect(obtenerSimulado).not.toHaveBeenCalled();
      },
    );

    it('con ambos permisos prioriza el despacho', async function () {
      await abrir(ENCARGADA_CON_PERMISO);

      expect(await screen.findByRole('region', { name: 'Asignados (0)' })).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: /^Mis entregas/ })).not.toBeInTheDocument();
      expect(despachoSimulado).toHaveBeenCalledTimes(1);
      expect(obtenerSimulado).not.toHaveBeenCalled();
    });

    it('con solo entregas.gestionar ve su tablero y no consulta el despacho', async function () {
      await abrir(DISTRIBUIDOR);

      expect(await screen.findByRole('list', { name: 'Mis entregas' })).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: /^Sin asignar/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Aceptar/ })).not.toBeInTheDocument();
      expect(despachoSimulado).not.toHaveBeenCalled();
    });
  });
});
