import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class FinanzasRepository {
  constructor(private readonly prisma: PrismaService) {}
}
