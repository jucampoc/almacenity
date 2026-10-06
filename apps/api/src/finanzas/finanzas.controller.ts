import { Controller } from '@nestjs/common';
import { FinanzasService } from './finanzas.service';

@Controller('finanzas')
export class FinanzasController {
  constructor(private readonly servicio: FinanzasService) {}
}
