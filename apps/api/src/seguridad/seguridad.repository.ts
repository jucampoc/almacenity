import { Injectable } from '@nestjs/common';
import { Usuario } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SeguridadRepository {
  constructor(private readonly prisma: PrismaService) {}

  buscarUsuarioPorTelefono(telefono: string): Promise<Usuario | null> {
    return this.prisma.usuario.findUnique({ where: { telefono } });
  }

  buscarUsuarioPorId(id: number): Promise<Usuario | null> {
    return this.prisma.usuario.findUnique({ where: { id } });
  }
}
