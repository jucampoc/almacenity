import { Body, Controller, Get, Param, ParseIntPipe, Patch, Req } from '@nestjs/common';
import {
  ControladorPlataforma,
  PermisoPlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import type {
  SesionPlataformaActual,
  SolicitudPlataforma,
} from '../autenticacion/solicitud-plataforma';
import { CambiarSubdominioDto } from './dto/cambiar-subdominio.dto';
import type { EmpresaPlataforma } from './empresas-plataforma.repository';
import { EmpresasPlataformaService, type CambioSubdominio } from './empresas-plataforma.service';

@ControladorPlataforma()
@Controller('plataforma/empresas')
export class EmpresasPlataformaController {
  constructor(private readonly empresas: EmpresasPlataformaService) {}

  @PermisoPlataforma('plataforma.empresas.ver')
  @Get()
  listar(): Promise<EmpresaPlataforma[]> {
    return this.empresas.listar();
  }

  @PermisoPlataforma('plataforma.empresas.subdominio')
  @Patch(':id/subdominio')
  cambiarSubdominio(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: CambiarSubdominioDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<CambioSubdominio> {
    return this.empresas.cambiarSubdominio(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      id,
      cuerpo.subdominio,
    );
  }
}
