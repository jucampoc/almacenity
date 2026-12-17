import type { AvisoRegistroService } from './cuentas/aviso-registro.service';
import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { hashSync } from 'bcryptjs';
import { verificarContrasenaCuenta } from './contrasenas/contrasena-cuenta';
import { MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE } from '../comun/clientes/telefono-cliente';
import { Prisma } from '../generated/prisma/client';
import type { JwtService } from '@nestjs/jwt';
import type { SeguridadRepository, Transaccion } from './seguridad.repository';
import type { IngresosMfaService } from './mfa/ingresos-mfa.service';
import {
  MENSAJE_CONTRASENA_ACTUAL_INCORRECTA,
  MENSAJE_TELEFONO_REPETIDO,
  SeguridadService,
} from './seguridad.service';

const TX = { soy: 'tx' } as unknown as Transaccion;
const CONTRASENA = 'clave-actual-1';
const HASH = hashSync(CONTRASENA, 4);

function usuario(cambios: Record<string, unknown> = {}) {
  return {
    id: 9,
    nombre: 'Cliente Uno',
    telefono: '3001112233',
    correo: 'cliente@ejemplo.com',
    contrasenaHash: HASH,
    rol: 'cliente' as const,
    activo: true,
    creadoEn: new Date(),
    actualizadoEn: new Date(),
    ...cambios,
  };
}

describe('SeguridadService: perfil propio', function () {
  const orden: string[] = [];
  const repositorio = {
    enTransaccion: jest.fn(),
    bloquearUsuarioActivo: jest.fn(),
    buscarUsuarioPorTelefono: jest.fn(),
    actualizarUsuario: jest.fn(),
    actualizarTelefonoCliente: jest.fn(),
    liberarTelefonoDePendientes: jest.fn(),
    bloquearPerfilPorTelefono: jest.fn(),
    registrarRechazoTelefono: jest.fn(),
    buscarUsuarioVigente: jest.fn(),
    buscarUsuarioPorId: jest.fn(),
    actualizarContrasena: jest.fn(),
  };
  let servicio: SeguridadService;

  beforeEach(function () {
    orden.length = 0;
    for (const simulado of Object.values(repositorio)) {
      simulado.mockReset();
    }
    repositorio.enTransaccion.mockImplementation(async function (
      operacion: (tx: Transaccion) => Promise<unknown>,
    ) {
      orden.push('inicio');
      const resultado = await operacion(TX);
      orden.push('confirmar');
      return resultado;
    });
    repositorio.bloquearUsuarioActivo.mockResolvedValue(usuario());
    repositorio.buscarUsuarioPorTelefono.mockResolvedValue(null);
    repositorio.actualizarUsuario.mockImplementation(function () {
      orden.push('usuario');
      return Promise.resolve(usuario());
    });
    repositorio.actualizarTelefonoCliente.mockImplementation(function () {
      orden.push('cliente');
      return Promise.resolve();
    });
    repositorio.buscarUsuarioVigente.mockResolvedValue({
      id: 9,
      nombre: 'Cliente Uno',
      rol: 'cliente',
      clase: 'cliente',
      empresaId: 1,
      rolId: 5,
      rolNombre: 'Cliente',
      permisos: ['mis_pedidos.crear', 'mis_pedidos.ver', 'mis_pedidos.gestionar'],
    });
    repositorio.buscarUsuarioPorId.mockResolvedValue(usuario());
    servicio = new SeguridadService(
      repositorio as unknown as SeguridadRepository,
      {} as JwtService,
      {} as IngresosMfaService,
      {} as AvisoRegistroService,
    );
  });

  describe('actualizarPerfil', function () {
    it('cambia el teléfono del usuario y de su cliente en la misma transacción, sobre el usuario bloqueado', async function () {
      await servicio.actualizarPerfil(9, 1, { telefono: '3009998877' });

      expect(repositorio.bloquearUsuarioActivo).toHaveBeenCalledWith(TX, 9);
      expect(repositorio.buscarUsuarioPorTelefono).toHaveBeenCalledWith('3009998877', TX);
      expect(repositorio.actualizarUsuario).toHaveBeenCalledWith(9, { telefono: '3009998877' }, TX);
      expect(repositorio.actualizarTelefonoCliente).toHaveBeenCalledWith(TX, 9, '3009998877');
      expect(orden).toEqual(['inicio', 'usuario', 'cliente', 'confirmar']);
    });

    it('si el teléfono no cambia no toca el registro de cliente', async function () {
      await servicio.actualizarPerfil(9, 1, { telefono: '3001112233' });

      expect(repositorio.buscarUsuarioPorTelefono).not.toHaveBeenCalled();
      expect(repositorio.actualizarTelefonoCliente).not.toHaveBeenCalled();
    });

    it('rechaza con 409 un teléfono de otra cuenta y no escribe nada', async function () {
      repositorio.buscarUsuarioPorTelefono.mockResolvedValue(usuario({ id: 2 }));

      await expect(servicio.actualizarPerfil(9, 1, { telefono: '3000000001' })).rejects.toThrow(
        new ConflictException(MENSAJE_TELEFONO_REPETIDO),
      );
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
      expect(repositorio.actualizarTelefonoCliente).not.toHaveBeenCalled();
    });

    it('un cliente recibe el mismo rechazo genérico con el teléfono de otro perfil o de otra cuenta (D167)', async function () {
      repositorio.bloquearUsuarioActivo.mockResolvedValue(usuario({ clase: 'cliente' }));
      repositorio.bloquearPerfilPorTelefono.mockResolvedValue(31);

      await expect(servicio.actualizarPerfil(9, 1, { telefono: '3000000001' })).rejects.toThrow(
        new ConflictException(MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE),
      );
      expect(repositorio.bloquearPerfilPorTelefono).toHaveBeenCalledWith(TX, 1, '3000000001', 9);
      expect(repositorio.registrarRechazoTelefono).toHaveBeenCalledWith(1, {
        telefono: '3000000001',
        clienteId: 31,
        operacion: 'edicion',
        realizadoPorId: 9,
      });

      repositorio.buscarUsuarioPorTelefono.mockResolvedValue(usuario({ id: 2 }));
      await expect(servicio.actualizarPerfil(9, 1, { telefono: '3000000001' })).rejects.toThrow(
        new ConflictException(MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE),
      );
      expect(repositorio.actualizarUsuario).not.toHaveBeenCalled();
    });

    it('convierte la carrera de la restricción única en 409', async function () {
      repositorio.actualizarUsuario.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: '7.10.0',
          meta: {
            driverAdapterError: {
              cause: { constraint: { index: 'usuarios_telefono_key' }, table: 'usuarios' },
            },
          },
        }),
      );

      await expect(servicio.actualizarPerfil(9, 1, { telefono: '3009998877' })).rejects.toThrow(
        new ConflictException(MENSAJE_TELEFONO_REPETIDO),
      );
    });

    it('el teléfono de una invitación sin activar se trata como libre (D248)', async function () {
      repositorio.buscarUsuarioPorTelefono.mockResolvedValue({ id: 44, activadaEn: null });

      await servicio.actualizarPerfil(9, 1, { telefono: '3009998877' });

      expect(repositorio.liberarTelefonoDePendientes).toHaveBeenCalledWith(TX, 1, '3009998877');
    });

    it('si falla la actualización del cliente, el error se propaga y la transacción no se confirma', async function () {
      repositorio.actualizarTelefonoCliente.mockRejectedValue(new Error('falló el cliente'));

      await expect(servicio.actualizarPerfil(9, 1, { telefono: '3009998877' })).rejects.toThrow(
        'falló el cliente',
      );
      expect(orden).not.toContain('confirmar');
    });

    it('un usuario inactivo o inexistente recibe 401', async function () {
      repositorio.bloquearUsuarioActivo.mockResolvedValue(null);

      await expect(servicio.actualizarPerfil(9, 1, { telefono: '3009998877' })).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('devuelve el perfil con teléfono y correo, sin datos secretos', async function () {
      repositorio.buscarUsuarioPorId.mockResolvedValue(usuario({ telefono: '3009998877' }));

      const perfil = await servicio.actualizarPerfil(9, 1, { telefono: '3009998877' });

      expect(perfil).toMatchObject({
        id: 9,
        telefono: '3009998877',
        correo: 'cliente@ejemplo.com',
      });
      expect(JSON.stringify(perfil)).not.toMatch(/contrasena|hash/i);
    });
  });

  describe('cambiarContrasena', function () {
    it('con la contraseña actual correcta guarda solo el hash Argon2id de la nueva', async function () {
      await servicio.cambiarContrasena(9, {
        contrasenaActual: CONTRASENA,
        contrasenaNueva: 'clave-nueva-2',
      });

      const [id, guardado] = repositorio.actualizarContrasena.mock.calls[0] as [number, string];
      expect(id).toBe(9);
      expect(guardado).not.toBe('clave-nueva-2');
      expect(guardado.startsWith('$argon2id$')).toBe(true);
      await expect(verificarContrasenaCuenta('clave-nueva-2', guardado)).resolves.toMatchObject({
        valida: true,
      });
    });

    it('con la contraseña actual incorrecta responde 400 y no guarda', async function () {
      await expect(
        servicio.cambiarContrasena(9, {
          contrasenaActual: 'otra-clave',
          contrasenaNueva: 'clave-nueva-2',
        }),
      ).rejects.toThrow(new BadRequestException(MENSAJE_CONTRASENA_ACTUAL_INCORRECTA));
      expect(repositorio.actualizarContrasena).not.toHaveBeenCalled();
    });

    it.each([null, { activo: false }])(
      'un usuario inexistente o inactivo recibe 401',
      async function (cambios) {
        repositorio.buscarUsuarioPorId.mockResolvedValue(
          cambios === null ? null : usuario(cambios),
        );

        await expect(
          servicio.cambiarContrasena(9, {
            contrasenaActual: CONTRASENA,
            contrasenaNueva: 'x'.repeat(8),
          }),
        ).rejects.toThrow(UnauthorizedException);
        expect(repositorio.actualizarContrasena).not.toHaveBeenCalled();
      },
    );
  });
});
