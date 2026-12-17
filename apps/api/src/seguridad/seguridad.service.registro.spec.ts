import { ConflictException, ForbiddenException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { compareSync } from 'bcryptjs';
import { CODIGO_EMPRESA_SUSPENDIDA, type SolicitudRegistroCliente } from '@almacenity/tipos';
import { MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE } from '../comun/clientes/telefono-cliente';
import { Prisma, type Usuario } from '../generated/prisma/client';
import { SeguridadRepository } from './seguridad.repository';
import { SeguridadService } from './seguridad.service';
import { AvisoRegistroService } from './cuentas/aviso-registro.service';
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
    codigosRecuperacionFallos: 0,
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
    liberarTelefonoDePendientes: jest.fn(),
    enTransaccionDeRegistroPublico: jest.fn(),
    buscarRolCliente: jest.fn(),
    crearUsuarioEnTransaccion: jest.fn(),
    bloquearPerfilPorTelefono: jest.fn(),
    registrarRechazoTelefono: jest.fn(),
    crearCliente: jest.fn(),
  };
  const jwt = { signAsync: jest.fn() };
  const avisoRegistro = { lanzar: jest.fn() };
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
    avisoRegistro.lanzar.mockReset();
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
    repositorio.bloquearPerfilPorTelefono.mockResolvedValue(null);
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
        { provide: AvisoRegistroService, useValue: avisoRegistro },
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
    expect(repositorio.registrarRechazoTelefono).not.toHaveBeenCalled();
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

  it('con el teléfono de otro perfil activo rechaza el alta con una respuesta genérica y guarda el detalle interno (D167)', async function () {
    repositorio.bloquearPerfilPorTelefono.mockResolvedValue(7);

    const error = await servicio
      .registrarCliente({ ...solicitud, telefono: ' 310 987-6543 ' }, EMPRESA)
      .catch(function (fallo: unknown) {
        return fallo;
      });

    expect(repositorio.bloquearPerfilPorTelefono).toHaveBeenCalledWith(
      TRANSACCION,
      EMPRESA,
      '3109876543',
      null,
    );
    expect((error as ConflictException).getResponse()).toEqual({
      statusCode: 409,
      message: MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE,
      error: 'Conflict',
    });
    expect(repositorio.registrarRechazoTelefono).toHaveBeenCalledWith(EMPRESA, {
      telefono: '3109876543',
      clienteId: 7,
      operacion: 'registro_heredado',
      realizadoPorId: null,
    });
    expect(repositorio.crearUsuarioEnTransaccion).not.toHaveBeenCalled();
    expect(repositorio.crearCliente).not.toHaveBeenCalled();
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });

  it('si falla el registro interno, la respuesta sigue siendo el rechazo genérico', async function () {
    repositorio.bloquearPerfilPorTelefono.mockResolvedValue(7);
    repositorio.registrarRechazoTelefono.mockRejectedValue(new Error('sin base'));

    await expect(servicio.registrarCliente(solicitud, EMPRESA)).rejects.toThrow(
      new ConflictException(MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE),
    );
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

  it('responde igual con y sin correo: nunca lo guarda ni lo consulta y solo pide el aviso (D248)', async function () {
    const sinCorreo = await servicio.registrarCliente(solicitud, EMPRESA);
    expect(avisoRegistro.lanzar).not.toHaveBeenCalled();
    const conCorreo = await servicio.registrarCliente(
      { ...solicitud, correo: 'ana@correo.com' },
      EMPRESA,
    );
    expect(conCorreo).toEqual(sinCorreo);
    expect(avisoRegistro.lanzar).toHaveBeenCalledWith(EMPRESA, 'ana@correo.com');
    for (const [, , datos] of repositorio.crearUsuarioEnTransaccion.mock.calls as [
      unknown,
      number,
      object,
    ][]) {
      expect(datos).not.toHaveProperty('correo');
    }
  });

  it('el teléfono de una invitación sin activar no impide el registro ni lo revela (D248)', async function () {
    repositorio.buscarUsuarioPorTelefonoEnEmpresaPublica.mockResolvedValue(
      crearUsuario({ clase: 'empleado', rolId: 2, activo: false, activadaEn: null }),
    );
    await expect(servicio.registrarCliente(solicitud, EMPRESA)).resolves.toMatchObject({
      tokenAcceso: 'token.firmado',
    });
    expect(repositorio.liberarTelefonoDePendientes).toHaveBeenCalledWith(
      TRANSACCION,
      EMPRESA,
      '3101234567',
    );
  });

  it('un teléfono que se ocupa en una carrera responde 409 y no pide el aviso', async function () {
    repositorio.crearUsuarioEnTransaccion.mockRejectedValue(
      crearErrorUnico('usuarios_telefono_key'),
    );
    await expect(
      servicio.registrarCliente({ ...solicitud, correo: 'ana@correo.com' }, EMPRESA),
    ).rejects.toThrow(new ConflictException('Este teléfono ya tiene una cuenta. Inicia sesión.'));
    expect(jwt.signAsync).not.toHaveBeenCalled();
    expect(avisoRegistro.lanzar).not.toHaveBeenCalled();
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
    expect(avisoRegistro.lanzar).toHaveBeenCalledWith(2, 'ana@correo.com');
    expect(repositorio.enTransaccionDeRegistroPublico).toHaveBeenCalledWith(
      2,
      expect.any(Function),
    );
    expect(repositorio.buscarRolCliente).toHaveBeenCalledWith(TRANSACCION, 2);
    expect(repositorio.bloquearPerfilPorTelefono).toHaveBeenCalledWith(
      TRANSACCION,
      2,
      '3101234567',
      null,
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
