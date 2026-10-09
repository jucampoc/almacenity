import { Injectable } from '@nestjs/common';
import { VentasRepository } from './ventas.repository';

@Injectable()
export class VentasService {
  constructor(private readonly repositorio: VentasRepository) {}
}
