import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type {
  DominiosDeEmpresa,
  PaginaEmpresasDominios,
  ResultadoDominioEmpresa,
} from '@almacenity/tipos';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';
import {
  ControladorPlataforma,
  PermisoPlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import type {
  SesionPlataformaActual,
  SolicitudPlataforma,
} from '../autenticacion/solicitud-plataforma';
import { MotivoDto } from '../reclamos/dto/reclamos.dto';
import { DominiosPlataformaService } from './dominios-plataforma.service';
import { IniciarDominioDto, ListarEmpresasDominiosDto } from './dto/dominios.dto';

function sesionDe(solicitud: SolicitudPlataforma): SesionPlataformaActual {
  return solicitud.sesionPlataforma as SesionPlataformaActual;
}

@ControladorPlataforma()
@Controller('plataforma/dominios')
export class DominiosPlataformaController {
  constructor(private readonly dominios: DominiosPlataformaService) {}

  @PermisoPlataforma('plataforma.dominios.gestionar')
  @Header('Cache-Control', 'no-store')
  @Get('empresas')
  empresas(
    @Query() filtro: ListarEmpresasDominiosDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<PaginaEmpresasDominios> {
    return this.dominios.empresas(sesionDe(solicitud), filtro.nombre ?? '', filtro.pagina ?? 1);
  }

  @PermisoPlataforma('plataforma.dominios.gestionar')
  @Header('Cache-Control', 'no-store')
  @Get('empresas/:empresaId')
  deEmpresa(
    @Param('empresaId', ParseIntPipe) empresaId: number,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<DominiosDeEmpresa> {
    return this.dominios.deEmpresa(sesionDe(solicitud), empresaId);
  }

  @PermisoPlataforma('plataforma.dominios.gestionar')
  @LimiteOperacion('soporte')
  @IdentificadorLimite('operador')
  @Post('empresas/:empresaId')
  @HttpCode(200)
  iniciar(
    @Param('empresaId', ParseIntPipe) empresaId: number,
    @Body() cuerpo: IniciarDominioDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoDominioEmpresa> {
    return this.dominios.iniciar(sesionDe(solicitud), empresaId, cuerpo.dominio);
  }

  @PermisoPlataforma('plataforma.dominios.gestionar')
  @LimiteOperacion('soporte')
  @IdentificadorLimite('operador')
  @Post(':id/verificacion')
  @HttpCode(200)
  verificar(
    @Param('id', ParseIntPipe) id: number,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoDominioEmpresa> {
    return this.dominios.verificar(sesionDe(solicitud), id);
  }

  @PermisoPlataforma('plataforma.dominios.gestionar')
  @LimiteOperacion('soporte')
  @IdentificadorLimite('operador')
  @Post(':id/retiro')
  @HttpCode(200)
  retirar(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: MotivoDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoDominioEmpresa> {
    return this.dominios.retirar(sesionDe(solicitud), id, cuerpo.motivo);
  }
}
