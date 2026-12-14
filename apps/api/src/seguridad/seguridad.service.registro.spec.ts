import { ConflictException, ForbiddenException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { compareSync } from 'bcryptjs';
import { CODIGO_EMPRESA_SUSPENDIDA, type SolicitudRegistroCliente } from '@almacenity/tipos';
import { Prisma, type Usuario } from '../generated/prisma/client';
import { SeguridadRepository } from './seguridad.repository';
import { SeguridadService } from './seguridad.service';
import { IngresosMfaService } from './mfa/ingresos-mfa.service';

const TRANSACCION = { simulada: true };
const EMPRESA = 1;

function crearErrorUnico(indice: string) {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '7.10.0',
    meta: {
      driverAdapterError: {
        name: 'DriverAdapterError',
        cause: {
          kind: 'UniqueConstraintViolation',
          constraint: { index: indice },
          table: 'usuarios',
        },
      },
      modelName: 'Usuario',
    },
  });
}

function crearUsuario(cambios: Partial<Usuario>): Usuario {
  return {
    id: 50,
    empresaId: 1,
    nombre: 'Cliente nuevo',
    telefono: '3101234567',
    correo: null,
    correoVerificadoEn: null,
    versionCredencial: 1,
    contrasenaHash: 'hash',
    clase: 'cliente',
    rolId: 5,
    activo: true,
    activadaEn: new Date('2026-10-12T12:00:00.000Z'),
    creadoEn: new Date('2026-10-12T12:00:00.000Z'),
    actualizadoEn: new Date('2026-10-12T12:00:00.000Z'),
    ...cambios,
  };
}

describe('SeguridadService.registrarCliente', function () {
  let servicio: SeguridadService;
  const repositorio = {
    buscarUsuarioPorTelefonoEnEmpresaPublica: jest.fn(),
    buscarUsuarioPorCorreoEnEmpresaPublica: jest.fn(),
    enTransaccionDeRegistroPublico: jest.fn(),
    buscarRolCliente: jest.fn(),
    crearUsuarioEnTransaccion: jest.fn(),
    perfilesSinCuentaConTelefono: jest.fn(),
    registrarColisionDeRegistro: jest.fn(),
    crearCliente: jest.fn(),
  };
  const jwt = { signAsync: jest.fn() };
  const solicitud: SolicitudRegistroCliente = {
    nombre: 'Cliente nuevo',
    telefono: '3101234567',
    direccion: 'Calle 1 # 2-3',
    contrasena: 'secreta-123',
  };

  beforeEach(async function () {
    Object.values(repositorio).forEach(function (simulado) {
      simulado.mockReset();
    });
    jwt.signAsync.mockReset();
    jwt.signAsync.mockResolvedValue('token.firmado');
    repositorio.buscarUsuarioPorTelefonoEnEmpresaPublica.mockResolvedValue(null);
    repositorio.buscarUsuarioPorCorreoEnEmpresaPublica.mockResolvedValue(null);
    repositorio.enTransaccionDeRegistroPublico.mockImplementation(function (
      _empresaId: number,
      operacion: (tx: unknown) => Promise<unknown>,
    ) {
      return operacion(TRANSACCION);
    });
    repositorio.crearUsuarioEnTransaccion.mockImplementation(function (
      _tx: unknown,
      _empresaId: number,
      datos: Partial<Usuario>,
    ) {
      return Promise.resolve(crearUsuario(datos));
    });
    repositorio.perfilesSinCuentaConTelefono.mockResolvedValue([]);
    repositorio.buscarRolCliente.mockResolvedValue({
      id: 5,
      nombre: 'Cliente',
      clase: 'cliente',
      rolOrigen: 'cliente',
    });
    const modulo = await Test.createTestingModule({
      providers: [
        SeguridadService,
        { provide: SeguridadRepository, useValue: repositorio },
        { provide: JwtService, useValue: jwt },
        { provide: IngresosMfaService, useValue: {} },
      ],
    }).compile();
    servicio = modulo.get(SeguridadService);
  });

  it('con la empresa suspendida responde 403 EMPRESA_SUSPENDIDA sin consultar ni crear nada (15j)', async function () {
    const error = await servicio.registrarCliente(solicitud, EMPRESA, true).catch(function (
      fallo: unknown,
    ) {
      return fallo;
    });

    expect(error).toBeInstanceOf(ForbiddenException);
    expect((error as ForbiddenException).getResponse()).toEqual(
      expect.objectContaining({ codigo: CODIGO_EMPRESA_SUSPENDIDA }),
    );
    expect(repositorio.buscarUsuarioPorTelefonoEnEmpresaPublica).not.toHaveBeenCalled();
    expect(repositorio.enTransaccionDeRegistroPublico).not.toHaveBeenCalled();
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });

  it('crea el usuario cliente y un cliente nuevo, y devuelve la sesión', async function () {
    const respuesta = await servicio.registrarCliente(
      { ...solicitud, correo: ' Ana@Correo.COM ' },
      EMPRESA,
    );

    const [, , datos] = repositorio.crearUsuarioEnTransaccion.mock.calls[0] as [
      unknown,
      number,
      { contrasenaHash: string },
    ];
    expect(repositorio.crearUsuarioEnTransaccion).toHaveBeenCalledWith(TRANSACCION, EMPRESA, {
      nombre: 'Cliente nuevo',
      telefono: '3101234567',
      correo: 'ana@correo.com',
      contrasenaHash: expect.any(String) as string,
      clase: 'cliente',
      rolId: 5,
    });
    expect(repositorio.buscarRolCliente).toHaveBeenCalledWith(TRANSACCION, 1);
    expect(compareSync('secreta-123', datos.contrasenaHash)).toBe(true);
    expect(repositorio.crearCliente).toHaveBeenCalledWith(TRANSACCION, EMPRESA, {
      usuarioId: 50,
      nombre: 'Cliente nuevo',
      telefono: '3101234567',
      direccion: 'Calle 1 # 2-3',
    });
    expect(repositorio.registrarColisionDeRegistro).not.toHaveBeenCalled();
    expect(jwt.signAsync).toHaveBeenCalledWith({
      sub: 50,
      nombre: 'Cliente nuevo',
      empresaId: 1,
      vc: 1,
    });
    expect(respuesta).toEqual({
      tokenAcceso: 'token.firmado',
      usuario: { id: 50, nombre: 'Cliente nuevo', clase: 'cliente' },
    });
  });

  it('no enlaza un perfil sin cuenta con el mismo teléfono: crea uno propio y registra el caso para revisión (D137, D161)', async function () {
    repositorio.perfilesSinCuentaConTelefono.mockResolvedValue([7]);

    await servicio.registrarCliente({ ...solicitud, telefono: '3101234567' }, EMPRESA);

    expect(repositorio.perfilesSinCuentaConTelefono).toHaveBeenCalledWith(
      TRANSACCION,
      EMPRESA,
      '3101234567',
    );
    expect(repositorio.crearCliente).toHaveBeenCalledWith(TRANSACCION, EMPRESA, {
      usuarioId: 50,
      nombre: 'Cliente nuevo',
      telefono: '3101234567',
      direccion: 'Calle 1 # 2-3',
    });
    expect(repositorio.registrarColisionDeRegistro).toHaveBeenCalledWith(TRANSACCION, EMPRESA, {
      usuarioId: 50,
      clienteId: 7,
      telefono: '3101234567',
      motivo: 'contacto_no_verificable',
    });
  });

  it('con varios perfiles coincidentes registra un conflicto sin enlazar ninguno', async function () {
    repositorio.perfilesSinCuentaConTelefono.mockResolvedValue([7, 9]);

    await servicio.registrarCliente(solicitud, EMPRESA);

    expect(repositorio.crearCliente).toHaveBeenCalledTimes(1);
    expect(repositorio.registrarColisionDeRegistro).toHaveBeenCalledWith(
      TRANSACCION,
      EMPRESA,
      expect.objectContaining({ clienteId: 7, motivo: 'conflicto' }),
    );
  });

  it('busca coincidencias solo por los dígitos del teléfono', async function () {
    await servicio.registrarCliente({ ...solicitud, telefono: ' 310 987-6543 ' }, EMPRESA);

    expect(repositorio.perfilesSinCuentaConTelefono).toHaveBeenCalledWith(
      TRANSACCION,
      EMPRESA,
      '3109876543',
    );
  });

  it('sin coincidencias crea el perfil y no registra ningún caso', async function () {
    await servicio.registrarCliente(solicitud, EMPRESA);

    expect(repositorio.registrarColisionDeRegistro).not.toHaveBeenCalled();
    expect(repositorio.crearCliente).toHaveBeenCalledTimes(1);
  });

  it('responde 409 con el mensaje exacto si el teléfono ya tiene usuario', async function () {
    repositorio.buscarUsuarioPorTelefonoEnEmpresaPublica.mockResolvedValue(
      crearUsuario({ clase: 'empleado', rolId: 2 }),
    );

    await expect(servicio.registrarCliente(solicitud, EMPRESA)).rejects.toThrow(
      new ConflictException('Este teléfono ya tiene una cuenta. Inicia sesión.'),
    );
    expect(repositorio.enTransaccionDeRegistroPublico).not.toHaveBeenCalled();
  });

  it('responde 409 si el correo ya está registrado', async function () {
    repositorio.buscarUsuarioPorCorreoEnEmpresaPublica.mockResolvedValue(crearUsuario({ id: 3 }));

    await expect(
      servicio.registrarCliente({ ...solicitud, correo: 'ana@correo.com' }, EMPRESA),
    ).rejects.toThrow(new ConflictException('El correo ya está registrado'));
    expect(repositorio.enTransaccionDeRegistroPublico).not.toHaveBeenCalled();
  });

  it.each([
    ['usuarios_telefono_key', 'Este teléfono ya tiene una cuenta. Inicia sesión.'],
    ['usuarios_correo_key', 'El correo ya está registrado'],
  ])('convierte un P2002 en %s en 409', async function (indice: string, mensaje: string) {
    repositorio.crearUsuarioEnTransaccion.mockRejectedValue(crearErrorUnico(indice));

    await expect(servicio.registrarCliente(solicitud, EMPRESA)).rejects.toThrow(
      new ConflictException(mensaje),
    );
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });

  it('el rol siempre es cliente aunque la solicitud traiga otro', async function () {
    const conRol = { ...solicitud, rol: 'dueno' } as SolicitudRegistroCliente;

    const respuesta = await servicio.registrarCliente(conRol, EMPRESA);

    expect(repositorio.crearUsuarioEnTransaccion).toHaveBeenCalledWith(
      TRANSACCION,
      EMPRESA,
      expect.objectContaining({ clase: 'cliente', rolId: 5 }),
    );
    expect(respuesta.usuario.clase).toBe('cliente');
  });
  it('busca, crea y firma la sesión en la empresa resuelta por el host', async function () {
    repositorio.crearUsuarioEnTransaccion.mockImplementation(function (
      _tx: unknown,
      empresaId: number,
      datos: Partial<Usuario>,
    ) {
      return Promise.resolve(crearUsuario({ ...datos, empresaId }));
    });

    await servicio.registrarCliente({ ...solicitud, correo: 'ana@correo.com' }, 2);

    expect(repositorio.buscarUsuarioPorTelefonoEnEmpresaPublica).toHaveBeenCalledWith(
      2,
      '3101234567',
    );
    expect(repositorio.buscarUsuarioPorCorreoEnEmpresaPublica).toHaveBeenCalledWith(
      2,
      'ana@correo.com',
    );
    expect(repositorio.enTransaccionDeRegistroPublico).toHaveBeenCalledWith(
      2,
      expect.any(Function),
    );
    expect(repositorio.buscarRolCliente).toHaveBeenCalledWith(TRANSACCION, 2);
    expect(repositorio.perfilesSinCuentaConTelefono).toHaveBeenCalledWith(
      TRANSACCION,
      2,
      '3101234567',
    );
    expect(repositorio.crearUsuarioEnTransaccion).toHaveBeenCalledWith(
      TRANSACCION,
      2,
      expect.objectContaining({ telefono: '3101234567', clase: 'cliente' }),
    );
    expect(repositorio.crearCliente).toHaveBeenCalledWith(
      TRANSACCION,
      2,
      expect.objectContaining({ usuarioId: 50 }),
    );
    expect(jwt.signAsync).toHaveBeenCalledWith({
      sub: 50,
      nombre: 'Cliente nuevo',
      empresaId: 2,
      vc: 1,
    });
  });
});
