import { Controller, Get } from '@nestjs/common';
import {
  ControladorPlataforma,
  PermisoPlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import type { EmpresaPlataforma } from './empresas-plataforma.repository';
import { EmpresasPlataformaService } from './empresas-plataforma.service';

@ControladorPlataforma()
@Controller('plataforma/empresas')
export class EmpresasPlataformaController {
  constructor(private readonly empresas: EmpresasPlataformaService) {}

  @PermisoPlataforma('plataforma.empresas.ver')
  @Get()
  listar(): Promise<EmpresaPlataforma[]> {
    return this.empresas.listar();
  }
}
