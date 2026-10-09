import { Injectable } from '@nestjs/common';
import { FinanzasRepository } from './finanzas.repository';

@Injectable()
export class FinanzasService {
  constructor(private readonly repositorio: FinanzasRepository) {}
}
