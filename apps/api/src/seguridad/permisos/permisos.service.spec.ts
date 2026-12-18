import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CATALOGO_PERMISOS,
  PERMISOS,
  PERMISOS_ROL_PREDETERMINADO,
  type RolPredeterminado,
} from '@almacenity/tipos';
import type { UsuarioConRolYPermisos } from './permisos.repository';
import { PermisosRepository } from './permisos.repository';
import {
  MENSAJE_USUARIO_INEXISTENTE,
  PermisosService,
  POR_PAGINA_HISTORIAL_PERMISOS,
} from './permisos.service';

const DESARROLLADOR = { id: 1, nombre: 'Desarrollador' };

type RolPrueba = RolPredeterminado | 'desarrollador';

const CLASE: Record<RolPrueba, UsuarioConRolYPermisos['clase']> = {
  desarrollador: 'desarrollador',
  dueno: 'dueno',
  encargada: 'empleado',
  empacador: 'empleado',
  distribuidor: 'empleado',
  cliente: 'cliente',
  empleado: 'empleado',
  administrador_tienda: 'empleado',
};

function crearUsuario(
  rol: RolPrueba,
  permisos: readonly string[] = rol === 'desarrollador' ? [] : PERMISOS_ROL_PREDETERMINADO[rol],
): UsuarioConRolYPermisos {
  const clase = CLASE[rol];
  return {
    id: 7,
    clase,
    rolAsignado:
      clase === 'desarrollador'
        ? null
        : {
            id: 3,
            nombre: `Rol ${rol}`,
            clase,
            permisos: permisos.map(function (permiso) {
              return { permiso };
            }),
          },
  };
}

describe('PermisosService', function () {
  let servicio: PermisosService;
  const repositorio = {
    buscarUsuarioConRol: jest.fn(),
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

    it('cada permiso lleva solo su código, nombre, grupo y ámbito: sin exclusividades ni roles fijos', function () {
      for (const permiso of servicio.obtenerCatalogo()) {
        expect(Object.keys(permiso).sort()).toEqual(['ambito', 'codigo', 'grupo', 'nombre']);
      }
    });

    it('incluye facturas.anular en el grupo Facturas', function () {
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
      });
      expect(codigos.indexOf('facturas.anular')).toBe(codigos.indexOf('facturas.ver') + 1);
    });

    it('los permisos reservados se distinguen por su ámbito', function () {
      const reservados = servicio
        .obtenerCatalogo()
        .filter(function (permiso) {
          return permiso.ambito !== 'negocio';
        })
        .map(function (permiso) {
          return [permiso.codigo, permiso.ambito];
        });

      expect(reservados).toEqual([
        ['usuarios.gestionar', 'dueno'],
        ['roles.administrar', 'dueno'],
        ['permisos.administrar', 'plataforma'],
        ['mis_pedidos.crear', 'cliente'],
        ['mis_pedidos.ver', 'cliente'],
        ['mis_pedidos.gestionar', 'cliente'],
      ]);
    });
  });

  describe('obtenerPermisosUsuario', function () {
    it('los efectivos son los guardados en el rol del usuario', async function () {
      repositorio.buscarUsuarioConRol.mockResolvedValue(crearUsuario('encargada'));

      await expect(servicio.obtenerPermisosUsuario(7)).resolves.toEqual({
        usuarioId: 7,
        clase: 'empleado',
        rolAsignado: { id: 3, nombre: 'Rol encargada', clase: 'empleado' },
        efectivos: [...PERMISOS_ROL_PREDETERMINADO.encargada],
      });
      expect(repositorio.buscarUsuarioConRol).toHaveBeenCalledWith(7);
    });

    it('un rol editado cambia los efectivos y la respuesta no trae ajustes individuales', async function () {
      repositorio.buscarUsuarioConRol.mockResolvedValue(
        crearUsuario('empacador', ['productos.ver', 'costos.ver', 'empaque.gestionar']),
      );

      const permisos = await servicio.obtenerPermisosUsuario(7);

      expect(permisos.efectivos).toEqual(['productos.ver', 'costos.ver', 'empaque.gestionar']);
      expect(Object.keys(permisos).sort()).toEqual([
        'clase',
        'efectivos',
        'rolAsignado',
        'usuarioId',
      ]);
    });

    it('el desarrollador muestra solo los de plataforma', async function () {
      repositorio.buscarUsuarioConRol.mockResolvedValue(crearUsuario('desarrollador'));

      const permisos = await servicio.obtenerPermisosUsuario(7);

      expect(permisos.efectivos).toEqual(['permisos.administrar']);
      expect(permisos.rolAsignado).toBeNull();
    });

    it('un permiso de plataforma guardado en un rol de empresa no aparece en los efectivos', async function () {
      repositorio.buscarUsuarioConRol.mockResolvedValue(
        crearUsuario('dueno', [...PERMISOS_ROL_PREDETERMINADO.dueno, 'permisos.administrar']),
      );

      const permisos = await servicio.obtenerPermisosUsuario(7);

      expect(permisos.efectivos).not.toContain('permisos.administrar');
      expect(permisos.efectivos).toEqual([...PERMISOS_ROL_PREDETERMINADO.dueno]);
    });

    it('responde 404 si el usuario no existe', async function () {
      repositorio.buscarUsuarioConRol.mockResolvedValue(null);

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
