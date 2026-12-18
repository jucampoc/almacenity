import type { NestExpressApplication } from '@nestjs/platform-express';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { RespuestaInicioSesion } from '@almacenity/tipos';
import type { PrismaClient } from './../src/generated/prisma/client';

export interface ClienteE2e {
  nombre: string;
  telefono: string;
  direccion: string;
  contrasena: string;
}

export async function crearClienteConCuenta(
  prisma: PrismaClient,
  empresaId: number,
  cliente: ClienteE2e,
): Promise<{ usuarioId: number; clienteId: number }> {
  const rol = await prisma.rolEmpresa.findFirstOrThrow({ where: { empresaId, clase: 'cliente' } });
  const usuario = await prisma.usuario.create({
    data: {
      empresaId,
      nombre: cliente.nombre,
      telefono: cliente.telefono,
      contrasenaHash: await hash(cliente.contrasena, 4),
      clase: 'cliente',
      rolId: rol.id,
    },
  });
  const perfil = await prisma.cliente.create({
    data: {
      empresaId,
      usuarioId: usuario.id,
      nombre: cliente.nombre,
      telefono: cliente.telefono,
      direccion: cliente.direccion,
    },
  });
  return { usuarioId: usuario.id, clienteId: perfil.id };
}

export async function entrarComoClienteE2e(
  app: NestExpressApplication,
  prisma: PrismaClient,
  empresaId: number,
  cliente: ClienteE2e,
): Promise<string> {
  await crearClienteConCuenta(prisma, empresaId, cliente);
  const respuesta = await request(app.getHttpServer())
    .post('/api/seguridad/iniciar-sesion')
    .send({ telefono: cliente.telefono, contrasena: cliente.contrasena })
    .expect(200);
  return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
}
