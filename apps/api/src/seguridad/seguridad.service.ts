import { Injectable } from '@nestjs/common';
import { SeguridadRepository } from './seguridad.repository';

@Injectable()
export class SeguridadService {
  constructor(private readonly repositorio: SeguridadRepository) {}
}
