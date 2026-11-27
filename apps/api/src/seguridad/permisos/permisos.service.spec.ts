import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { CATALOGO_PERMISOS, PERMISOS, PERMISOS_POR_ROL, ROLES, type Rol } from '@almacenity/tipos';
import type { UsuarioConAjustes } from './permisos.repository';
import { PermisosRepository } from './permisos.repository';
import {
  MENSAJE_USUARIO_INEXISTENTE,
  PermisosService,
  POR_PAGINA_HISTORIAL_PERMISOS,
} from './permisos.service';

const FECHA = new Date('2026-10-14T15:30:00.000Z');
const DESARROLLADOR = { id: 1, nombre: 'Desarrollador' };

function crearUsuario(
  rol: Rol,
  permisos: { permiso: string; tipo: 'concedido' | 'quitado' }[] = [],
): UsuarioConAjustes {
  return {
    id: 7,
    rol,
    permisos: permisos.map(function (ajuste) {
      return { ...ajuste, actualizadoEn: FECHA, asignadoPor: DESARROLLADOR };
    }),
  };
}

describe('PermisosService', function () {
  let servicio: PermisosService;
  const repositorio = {
    buscarUsuarioConAjustes: jest.fn(),
    existeUsuario: jest.fn(),
    listarHistorial: jest.fn(),
  };

  beforeEach(async function () {
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    const modulo = await Test.createTestingModule({
      providers: [PermisosService, { provide: PermisosRepository, useValue: repositorio }],
    }).compile();
    servicio = modulo.get(PermisosService);
  });

  describe('obtenerCatalogo', function () {
    it('expone cada permiso del catálogo en su orden, con nombre y grupo', function () {
      const catalogo = servicio.obtenerCatalogo();

      expect(
        catalogo.map(function (permiso) {
          return permiso.codigo;
        }),
      ).toEqual([...PERMISOS]);
      expect(catalogo[0]).toMatchObject({
        codigo: CATALOGO_PERMISOS[0].codigo,
        nombre: CATALOGO_PERMISOS[0].nombre,
        grupo: CATALOGO_PERMISOS[0].grupo,
      });
    });

    it('deriva los roles por defecto de PERMISOS_POR_ROL', function () {
      const catalogo = servicio.obtenerCatalogo();

      for (const permiso of catalogo) {
        expect(permiso.rolesPorDefecto).toEqual(
          ROLES.filter(function (rol) {
            return PERMISOS_POR_ROL[rol].includes(permiso.codigo);
          }),
        );
        expect(permiso.rolesPorDefecto).toContain('desarrollador');
      }
      expect(
        catalogo.find(function (permiso) {
          return permiso.codigo === 'costos.ver';
        })?.rolesPorDefecto,
      ).toEqual(['desarrollador', 'dueno', 'encargada']);
    });

    it('incluye facturas.anular en el grupo Facturas con sus roles por defecto', function () {
      const catalogo = servicio.obtenerCatalogo();
      const codigos = catalogo.map(function (permiso) {
        return permiso.codigo;
      });

      expect(
        catalogo.find(function (permiso) {
          return permiso.codigo === 'facturas.anular';
        }),
      ).toEqual({
        codigo: 'facturas.anular',
        nombre: 'Anular facturas',
        grupo: 'Facturas',
        ambito: 'negocio',
        exclusivoDe: null,
        rolesPorDefecto: ['desarrollador', 'dueno', 'encargada'],
      });
      expect(codigos.indexOf('facturas.anular')).toBe(codigos.indexOf('facturas.ver') + 1);
    });

    it('marca los exclusivos según la definición y deja null en los demás', function () {
      const exclusivos = servicio
        .obtenerCatalogo()
        .filter(function (permiso) {
          return permiso.exclusivoDe !== null;
        })
        .map(function (permiso) {
          return [permiso.codigo, permiso.exclusivoDe];
        });

      expect(exclusivos).toEqual([
        ['roles.administrar', 'dueno'],
        ['permisos.administrar', 'desarrollador'],
        ['mis_pedidos.crear', 'cliente'],
        ['mis_pedidos.ver', 'cliente'],
        ['mis_pedidos.gestionar', 'cliente'],
      ]);
    });
  });

  describe('obtenerPermisosUsuario', function () {
    it('sin ajustes, los efectivos son los del rol', async function () {
      repositorio.buscarUsuarioConAjustes.mockResolvedValue(crearUsuario('encargada'));

      await expect(servicio.obtenerPermisosUsuario(7)).resolves.toEqual({
        usuarioId: 7,
        rol: 'encargada',
        efectivos: [...PERMISOS_POR_ROL.encargada],
        porDefecto: [...PERMISOS_POR_ROL.encargada],
        ajustes: [],
      });
      expect(repositorio.buscarUsuarioConAjustes).toHaveBeenCalledWith(7);
    });

    it('aplica concedidos y quitados y devuelve cada ajuste con quién lo asignó y su fecha', async function () {
      repositorio.buscarUsuarioConAjustes.mockResolvedValue(
        crearUsuario('empacador', [
          { permiso: 'costos.ver', tipo: 'concedido' },
          { permiso: 'ubicaciones.gestionar', tipo: 'quitado' },
        ]),
      );

      const permisos = await servicio.obtenerPermisosUsuario(7);

      expect(permisos.porDefecto).toEqual([...PERMISOS_POR_ROL.empacador]);
      expect(permisos.efectivos).toEqual(['productos.ver', 'costos.ver', 'empaque.gestionar']);
      expect(permisos.ajustes).toEqual([
        {
          permiso: 'costos.ver',
          tipo: 'concedido',
          asignadoPor: DESARROLLADOR,
          fecha: '2026-10-14T15:30:00.000Z',
        },
        {
          permiso: 'ubicaciones.gestionar',
          tipo: 'quitado',
          asignadoPor: DESARROLLADOR,
          fecha: '2026-10-14T15:30:00.000Z',
        },
      ]);
    });

    it('el desarrollador muestra todos los efectivos aunque tenga quitados, y conserva sus ajustes tal cual', async function () {
      repositorio.buscarUsuarioConAjustes.mockResolvedValue(
        crearUsuario('desarrollador', [{ permiso: 'usuarios.gestionar', tipo: 'quitado' }]),
      );

      const permisos = await servicio.obtenerPermisosUsuario(7);

      expect(permisos.efectivos).toEqual([...PERMISOS]);
      expect(permisos.porDefecto).toEqual([...PERMISOS]);
      expect(permisos.ajustes).toHaveLength(1);
    });

    it('un exclusivo concedido a otro rol se muestra como ajuste pero no en los efectivos', async function () {
      repositorio.buscarUsuarioConAjustes.mockResolvedValue(
        crearUsuario('dueno', [{ permiso: 'permisos.administrar', tipo: 'concedido' }]),
      );

      const permisos = await servicio.obtenerPermisosUsuario(7);

      expect(permisos.efectivos).not.toContain('permisos.administrar');
      expect(permisos.efectivos).toEqual([...PERMISOS_POR_ROL.dueno]);
      expect(permisos.ajustes[0]).toMatchObject({
        permiso: 'permisos.administrar',
        tipo: 'concedido',
      });
    });

    it('responde 404 si el usuario no existe', async function () {
      repositorio.buscarUsuarioConAjustes.mockResolvedValue(null);

      await expect(servicio.obtenerPermisosUsuario(999)).rejects.toThrow(
        new NotFoundException(MENSAJE_USUARIO_INEXISTENTE),
      );
    });
  });

  describe('listarHistorial', function () {
    const AFECTADO = { id: 7, nombre: 'Empacador' };

    function crearEntrada(
      id: number,
      accion: 'conceder' | 'quitar' | 'restablecer',
      fecha: string,
    ) {
      return {
        id,
        permiso: 'costos.ver',
        accion,
        fecha: new Date(fecha),
        usuario: AFECTADO,
        realizadoPor: DESARROLLADOR,
      };
    }

    it('responde 404 si el usuario no existe, sin consultar el historial', async function () {
      repositorio.existeUsuario.mockResolvedValue(false);

      await expect(servicio.listarHistorial(999, {})).rejects.toThrow(
        new NotFoundException(MENSAJE_USUARIO_INEXISTENTE),
      );
      expect(repositorio.listarHistorial).not.toHaveBeenCalled();
    });

    it('usa la página 1 y 20 por página por defecto', async function () {
      repositorio.existeUsuario.mockResolvedValue(true);
      repositorio.listarHistorial.mockResolvedValue([[], 0]);

      await expect(servicio.listarHistorial(7, {})).resolves.toEqual({
        entradas: [],
        total: 0,
        pagina: 1,
        porPagina: POR_PAGINA_HISTORIAL_PERMISOS,
        totalPaginas: 0,
      });
      expect(repositorio.listarHistorial).toHaveBeenCalledWith({
        usuarioId: 7,
        saltar: 0,
        tomar: 20,
      });
    });

    it('calcula el salto y el total de páginas', async function () {
      repositorio.existeUsuario.mockResolvedValue(true);
      repositorio.listarHistorial.mockResolvedValue([[], 11]);

      const pagina = await servicio.listarHistorial(7, { pagina: 3, porPagina: 5 });

      expect(repositorio.listarHistorial).toHaveBeenCalledWith({
        usuarioId: 7,
        saltar: 10,
        tomar: 5,
      });
      expect(pagina).toMatchObject({ total: 11, pagina: 3, porPagina: 5, totalPaginas: 3 });
    });

    it('conserva el orden del repositorio y mapea el usuario, el autor y la fecha', async function () {
      repositorio.existeUsuario.mockResolvedValue(true);
      repositorio.listarHistorial.mockResolvedValue([
        [
          crearEntrada(2, 'quitar', '2026-10-14T16:00:00.000Z'),
          crearEntrada(1, 'conceder', '2026-10-14T15:00:00.000Z'),
        ],
        2,
      ]);

      const pagina = await servicio.listarHistorial(7, {});

      expect(pagina.entradas).toEqual([
        {
          id: 2,
          usuario: AFECTADO,
          permiso: 'costos.ver',
          accion: 'quitar',
          fecha: '2026-10-14T16:00:00.000Z',
          realizadoPor: DESARROLLADOR,
        },
        {
          id: 1,
          usuario: AFECTADO,
          permiso: 'costos.ver',
          accion: 'conceder',
          fecha: '2026-10-14T15:00:00.000Z',
          realizadoPor: DESARROLLADOR,
        },
      ]);
    });
  });
});
