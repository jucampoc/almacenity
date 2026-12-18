import { Controller, Get, Header } from '@nestjs/common';
import type { PlanPlataforma } from '@almacenity/tipos';
import {
  ControladorPlataforma,
  PermisoPlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import { EmpresasPlataformaService } from './empresas-plataforma.service';

@ControladorPlataforma()
@Controller('plataforma/planes')
export class PlanesPlataformaController {
  constructor(private readonly empresas: EmpresasPlataformaService) {}

  @PermisoPlataforma('plataforma.empresas.ver')
  @Header('Cache-Control', 'no-store')
  @Get()
  listar(): Promise<PlanPlataforma[]> {
    return this.empresas.listarPlanes();
  }
}
