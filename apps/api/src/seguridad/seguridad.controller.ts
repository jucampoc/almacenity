import { Controller } from '@nestjs/common';
import { SeguridadService } from './seguridad.service';

@Controller('seguridad')
export class SeguridadController {
  constructor(private readonly servicio: SeguridadService) {}
}
