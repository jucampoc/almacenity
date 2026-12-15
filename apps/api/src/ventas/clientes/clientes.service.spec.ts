import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE,
  TelefonoClienteNoDisponibleException,
  type RechazoTelefono,
} from '../../comun/clientes/telefono-cliente';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import type { ClaseUsuario } from '../../generated/prisma/client';
import type { Transaccion } from '../../inventario/movimientos/movimientos.repository';
import {
  ClientesRepository,
  type CambiosCliente,
  type ClienteConEstado,
  type ClienteSeleccionado,
  type PerfilSeleccionado,
  type ConsultaClientes,
  type DatosClienteNuevo,
} from './clientes.repository';
import {
  ClientesService,
  MENSAJE_CLIENTE_INEXISTENTE,
  MENSAJE_REACTIVAR_SOLO_ADMINISTRADOR,
  interpretarBusqueda,
} from './clientes.service';

const TX = { soy: 'tx' } as unknown as Transaccion;

function actor(clase: ClaseUsuario, sub = 40): UsuarioAutenticado {
  return {
    sub,
    nombre: 'Actor',
    empresaId: 1,
    clase,
    rolAsignado: null,
    permisos: ['clientes.gestionar'],
  };
}

const ADMINISTRADOR = actor('dueno', 41);

function cliente(id: number, nombre: string, cambios: Partial<PerfilSeleccionado> = {}) {
  return {
    id,
    nombre,
    telefono: `30000001${String(id).padStart(2, '0')}`,
    direccion: `Calle ${id}`,
    usuarioId: null,
    correoContacto: null,
    correoContactoVerificadoEn: null,
    ...cambios,
  };
}

describe('interpretarBusqueda', function () {
  it.each([
    [undefined, { texto: null, digitos: null }],
    ['   ', { texto: null, digitos: null }],
    ['tienda', { texto: 'tienda', digitos: null }],
    ['300 000 0101', { texto: '300 000 0101', digitos: '3000000101' }],
    ['(300) 000-0101', { texto: '(300) 000-0101', digitos: '3000000101' }],
    ['+57 300', { texto: '+57 300', digitos: '57300' }],
    ['Calle 10', { texto: 'Calle 10', digitos: null }],
  ])('"%s" se interpreta como %j', function (busqueda, esperado) {
    expect(interpretarBusqueda(busqueda)).toEqual(esperado);
  });
});

describe('ClientesService', function () {
  let servicio: ClientesService;
  const repositorio = {
    enTransaccion: jest.fn<Promise<unknown>, [(tx: Transaccion) => Promise<unknown>]>(),
    listar: jest.fn<Promise<ClienteSeleccionado[]>, [ConsultaClientes, boolean]>(),
    buscarActivoPorId: jest.fn<Promise<ClienteSeleccionado | null>, [number]>(),
    bloquearTelefono: jest.fn<Promise<void>, [Transaccion, string]>(),
    buscarActivoPorTelefono: jest.fn<Promise<ClienteSeleccionado | null>, [Transaccion, string]>(),
    buscarClasePorTelefono: jest.fn<Promise<ClaseUsuario | null>, [Transaccion, string]>(),
    crear: jest.fn<Promise<ClienteSeleccionado>, [Transaccion, DatosClienteNuevo]>(),
    bloquearActivo: jest.fn<Promise<ClienteSeleccionado | null>, [Transaccion, number]>(),
    actualizar: jest.fn<
      Promise<ClienteSeleccionado>,
      [Transaccion, number, CambiosCliente, number]
    >(),
    bloquear: jest.fn<Promise<ClienteConEstado | null>, [Transaccion, number]>(),
    cambiarEstado: jest.fn<Promise<void>, [Transaccion, number, boolean, number]>(),
    registrarRechazoTelefono: jest.fn<Promise<void>, [RechazoTelefono]>(),
  };

  beforeEach(async function () {
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    repositorio.enTransaccion.mockImplementation(function (operacion) {
      return operacion(TX);
    });
    repositorio.bloquearTelefono.mockResolvedValue(undefined);
    repositorio.buscarActivoPorTelefono.mockResolvedValue(null);
    repositorio.buscarClasePorTelefono.mockResolvedValue(null);
    repositorio.crear.mockImplementation(function (_tx, datos) {
      return Promise.resolve({
        id: 40,
        usuarioId: null,
        correoContactoVerificadoEn: null,
        ...datos,
        correoContacto: datos.correoContacto ?? null,
      });
    });
    repositorio.cambiarEstado.mockResolvedValue(undefined);
    repositorio.actualizar.mockImplementation(function (_tx, id, cambios) {
      return Promise.resolve({ ...cliente(id, 'Base'), ...cambios });
    });
    const modulo = await Test.createTestingModule({
      providers: [ClientesService, { provide: ClientesRepository, useValue: repositorio }],
    }).compile();
    servicio = modulo.get(ClientesService);
  });

  describe('listar', function () {
    it('busca por teléfono comparando solo dígitos y ordena por nombre de forma natural', async function () {
      repositorio.listar.mockResolvedValue([
        cliente(3, 'Tienda 10'),
        cliente(1, 'tienda 2', { usuarioId: 9 }),
        cliente(2, 'Ábaco'),
      ]);

      const resultado = await servicio.listar({ busqueda: ' 300-000 ' });

      expect(repositorio.listar).toHaveBeenCalledWith(
        {
          texto: '300-000',
          digitos: '300000',
        },
        true,
      );
      expect(
        resultado.clientes.map(function (fila) {
          return fila.nombre;
        }),
      ).toEqual(['Ábaco', 'tienda 2', 'Tienda 10']);
      expect(resultado.clientes[1]).toEqual({
        id: 1,
        nombre: 'tienda 2',
        telefono: '3000000101',
        direccion: 'Calle 1',
        tieneCuenta: true,
        correoContacto: null,
        correoContactoVerificado: false,
      });
      expect(resultado).toMatchObject({ total: 3, pagina: 1, porPagina: 20, totalPaginas: 1 });
    });

    it('pagina después de ordenar', async function () {
      repositorio.listar.mockResolvedValue([cliente(1, 'C'), cliente(2, 'A'), cliente(3, 'B')]);

      const resultado = await servicio.listar({ pagina: 2, porPagina: 2 });

      expect(repositorio.listar).toHaveBeenCalledWith({ texto: null, digitos: null }, true);
      expect(resultado.clientes).toHaveLength(1);
      expect(resultado.clientes[0].nombre).toBe('C');
      expect(resultado).toMatchObject({ total: 3, pagina: 2, porPagina: 2, totalPaginas: 2 });
    });
  });

  it('listarInactivos consulta solo perfiles inactivos', async function () {
    repositorio.listar.mockResolvedValue([cliente(5, 'Inactivo')]);

    const resultado = await servicio.listarInactivos({ busqueda: 'ina' });

    expect(repositorio.listar).toHaveBeenCalledWith({ texto: 'ina', digitos: null }, false);
    expect(
      resultado.clientes.map(function (fila) {
        return fila.id;
      }),
    ).toEqual([5]);
  });

  it('obtener responde 404 si el cliente no existe o está inactivo', async function () {
    repositorio.buscarActivoPorId.mockResolvedValue(null);

    await expect(servicio.obtener(9)).rejects.toThrow(
      new NotFoundException(MENSAJE_CLIENTE_INEXISTENTE),
    );
  });

  describe('crear', function () {
    it('bloquea el teléfono por sus dígitos y crea el cliente sin usuario', async function () {
      const creado = await servicio.crear(
        {
          nombre: '  Tienda Nueva ',
          telefono: '3001234567',
          direccion: ' Calle 5 ',
          correoContacto: ' Tienda@Correo.TEST ',
        },
        ADMINISTRADOR,
      );

      expect(repositorio.bloquearTelefono).toHaveBeenCalledWith(TX, '3001234567');
      expect(repositorio.crear).toHaveBeenCalledWith(TX, {
        nombre: 'Tienda Nueva',
        telefono: '3001234567',
        direccion: 'Calle 5',
        correoContacto: 'tienda@correo.test',
      });
      expect(creado).toEqual({
        id: 40,
        nombre: 'Tienda Nueva',
        telefono: '3001234567',
        direccion: 'Calle 5',
        tieneCuenta: false,
        correoContacto: 'tienda@correo.test',
        correoContactoVerificado: false,
      });
    });

    it('con el teléfono de otro perfil activo responde 409 sin datos de ese perfil y guarda el detalle interno (D167)', async function () {
      repositorio.buscarActivoPorTelefono.mockResolvedValue(cliente(2, 'Tienda La Esquina'));

      const error = await servicio
        .crear({ nombre: 'Otra', telefono: '3000000102', direccion: 'Calle' }, ADMINISTRADOR)
        .catch(function (motivo: unknown) {
          return motivo;
        });

      expect((error as ConflictException).getResponse()).toEqual({
        statusCode: 409,
        message: MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE,
        error: 'Conflict',
      });
      expect(repositorio.crear).not.toHaveBeenCalled();
      expect(repositorio.registrarRechazoTelefono).toHaveBeenCalledWith({
        telefono: '3000000102',
        clienteId: 2,
        operacion: 'alta',
        realizadoPorId: 41,
      });
    });

    it.each(['dueno', 'empleado', 'desarrollador'] as const)(
      'si el teléfono es de un usuario de clase %s responde 409 sin revelar sus datos',
      async function (rol) {
        repositorio.buscarClasePorTelefono.mockResolvedValue(rol);

        const error = await servicio
          .crear({ nombre: 'Otra', telefono: '3000000003', direccion: 'Calle' }, ADMINISTRADOR)
          .catch(function (motivo: unknown) {
            return motivo;
          });

        expect((error as ConflictException).message).toBe(MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE);
        expect(JSON.stringify((error as ConflictException).getResponse())).not.toMatch(
          new RegExp(rol, 'i'),
        );
        expect(repositorio.crear).not.toHaveBeenCalled();
      },
    );

    it('si el teléfono es de un usuario cliente sin registro activo, crea el cliente', async function () {
      repositorio.buscarClasePorTelefono.mockResolvedValue('cliente');

      await servicio.crear(
        { nombre: 'Otra', telefono: '3000000099', direccion: 'Calle' },
        ADMINISTRADOR,
      );

      expect(repositorio.crear).toHaveBeenCalled();
    });
  });

  describe('actualizar', function () {
    it('responde 404 si el perfil no existe, es de otra empresa o está inactivo', async function () {
      repositorio.bloquearActivo.mockResolvedValue(null);

      await expect(servicio.actualizar(9, { nombre: 'X' }, ADMINISTRADOR)).rejects.toThrow(
        new NotFoundException(MENSAJE_CLIENTE_INEXISTENTE),
      );
      expect(repositorio.actualizar).not.toHaveBeenCalled();
    });

    it('no revisa el teléfono si sus dígitos no cambian', async function () {
      repositorio.bloquearActivo.mockResolvedValue(cliente(2, 'Tienda'));

      await servicio.actualizar(2, { telefono: '300 000 0102', nombre: ' Nueva ' }, ADMINISTRADOR);

      expect(repositorio.bloquearTelefono).not.toHaveBeenCalled();
      expect(repositorio.actualizar).toHaveBeenCalledWith(
        TX,
        2,
        {
          nombre: 'Nueva',
          telefono: '3000000102',
          direccion: undefined,
        },
        ADMINISTRADOR.sub,
      );
    });

    it('con el teléfono de otro perfil activo responde 409', async function () {
      repositorio.bloquearActivo.mockResolvedValue(cliente(2, 'Tienda'));
      repositorio.buscarActivoPorTelefono.mockResolvedValue(cliente(3, 'Otra'));

      await expect(
        servicio.actualizar(2, { telefono: '3000000103' }, ADMINISTRADOR),
      ).rejects.toBeInstanceOf(TelefonoClienteNoDisponibleException);
      expect(repositorio.actualizar).not.toHaveBeenCalled();
    });
  });

  it('editar el correo de contacto lo normaliza, null lo quita y omitirlo no lo cambia (D164)', async function () {
    repositorio.bloquearActivo.mockResolvedValue(cliente(2, 'Tienda'));

    await servicio.actualizar(2, { correoContacto: ' Ana@Correo.TEST ' }, ADMINISTRADOR);
    await servicio.actualizar(2, { correoContacto: null }, ADMINISTRADOR);
    await servicio.actualizar(2, { nombre: 'Otra' }, ADMINISTRADOR);

    expect(
      repositorio.actualizar.mock.calls.map(function ([, , cambios]) {
        return cambios.correoContacto;
      }),
    ).toEqual(['ana@correo.test', null, undefined]);
  });

  describe('desactivar', function () {
    it('marca el perfil como inactivo sin borrarlo ni tocar la cuenta', async function () {
      repositorio.bloquear.mockResolvedValue({
        ...cliente(2, 'Tienda', { usuarioId: 7 }),
        activo: true,
      });

      await servicio.desactivar(2, actor('empleado', 42));

      expect(repositorio.bloquear).toHaveBeenCalledWith(TX, 2);
      expect(repositorio.cambiarEstado).toHaveBeenCalledWith(TX, 2, false, 42);
      expect(repositorio.actualizar).not.toHaveBeenCalled();
    });

    it('no cambia nada si el perfil ya estaba inactivo', async function () {
      repositorio.bloquear.mockResolvedValue({ ...cliente(2, 'Tienda'), activo: false });

      await servicio.desactivar(2, ADMINISTRADOR);

      expect(repositorio.cambiarEstado).not.toHaveBeenCalled();
    });

    it('responde 404 si el perfil no existe en la empresa', async function () {
      repositorio.bloquear.mockResolvedValue(null);

      await expect(servicio.desactivar(9, ADMINISTRADOR)).rejects.toThrow(
        new NotFoundException(MENSAJE_CLIENTE_INEXISTENTE),
      );
      expect(repositorio.cambiarEstado).not.toHaveBeenCalled();
    });
  });

  describe('reactivar', function () {
    it('reactiva el perfil si su teléfono no está en otro perfil activo', async function () {
      repositorio.bloquear.mockResolvedValue({ ...cliente(2, 'Tienda'), activo: false });

      await servicio.reactivar(2, ADMINISTRADOR);

      expect(repositorio.bloquearTelefono).toHaveBeenCalledWith(TX, '3000000102');
      expect(repositorio.cambiarEstado).toHaveBeenCalledWith(TX, 2, true, 41);
    });

    it('responde 409 si otro perfil activo ya usa el teléfono', async function () {
      repositorio.bloquear.mockResolvedValue({ ...cliente(2, 'Tienda'), activo: false });
      repositorio.buscarActivoPorTelefono.mockResolvedValue(cliente(8, 'Nueva'));

      await expect(servicio.reactivar(2, ADMINISTRADOR)).rejects.toBeInstanceOf(
        TelefonoClienteNoDisponibleException,
      );
      expect(repositorio.cambiarEstado).not.toHaveBeenCalled();
    });

    it('no cambia nada si el perfil ya estaba activo', async function () {
      repositorio.bloquear.mockResolvedValue({ ...cliente(2, 'Tienda'), activo: true });

      await servicio.reactivar(2, ADMINISTRADOR);

      expect(repositorio.bloquearTelefono).not.toHaveBeenCalled();
      expect(repositorio.cambiarEstado).not.toHaveBeenCalled();
    });

    it.each(['empleado', 'desarrollador', 'cliente'] as ClaseUsuario[])(
      'responde 403 a la clase %s aunque tenga clientes.gestionar, sin bloquear el perfil (D157)',
      async function (clase) {
        await expect(servicio.reactivar(2, actor(clase))).rejects.toThrow(
          new ForbiddenException(MENSAJE_REACTIVAR_SOLO_ADMINISTRADOR),
        );
        expect(repositorio.bloquear).not.toHaveBeenCalled();
        expect(repositorio.cambiarEstado).not.toHaveBeenCalled();
      },
    );

    it('responde 404 si el perfil no existe en la empresa', async function () {
      repositorio.bloquear.mockResolvedValue(null);

      await expect(servicio.reactivar(9, ADMINISTRADOR)).rejects.toThrow(
        new NotFoundException(MENSAJE_CLIENTE_INEXISTENTE),
      );
    });
  });
});
