import { Injectable } from '@nestjs/common';
import { InventarioRepository } from './inventario.repository';

@Injectable()
export class InventarioService {
  constructor(private readonly repositorio: InventarioRepository) {}
}
