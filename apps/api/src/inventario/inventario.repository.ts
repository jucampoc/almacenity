import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class InventarioRepository {
  constructor(private readonly prisma: PrismaService) {}
}
