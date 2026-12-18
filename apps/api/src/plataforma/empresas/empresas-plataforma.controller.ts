import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { RespuestaSolicitudEnviada, ResultadoSuscripcionEmpresa } from '@almacenity/tipos';
import {
  ControladorPlataforma,
  PermisoPlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import type {
  SesionPlataformaActual,
  SolicitudPlataforma,
} from '../autenticacion/solicitud-plataforma';
import { AsignarCodigoEmpresaDto } from './dto/asignar-codigo-empresa.dto';
import { CambiarEstadoEmpresaDto } from './dto/cambiar-estado-empresa.dto';
import { CambiarSubdominioDto } from './dto/cambiar-subdominio.dto';
import { CrearEmpresaDto } from './dto/crear-empresa.dto';
import { InvitarDuenoDto } from './dto/invitar-dueno.dto';
import { ListarEmpresasDto } from './dto/listar-empresas.dto';
import { RegistrarSuscripcionDto } from './dto/registrar-suscripcion.dto';
import type { EmpresaPlataforma } from './empresas-plataforma.repository';
import {
  EmpresasPlataformaService,
  type CambioSubdominio,
  type CodigoEmpresaAsignado,
  type EmpresaNueva,
  type EstadoEmpresa,
} from './empresas-plataforma.service';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';

@ControladorPlataforma()
@Controller('plataforma/empresas')
export class EmpresasPlataformaController {
  constructor(private readonly empresas: EmpresasPlataformaService) {}

  @PermisoPlataforma('plataforma.empresas.ver')
  @Header('Cache-Control', 'no-store')
  @Get()
  listar(@Query() filtro: ListarEmpresasDto): Promise<EmpresaPlataforma[]> {
    return this.empresas.listar(filtro);
  }

  @PermisoPlataforma('plataforma.empresas.ver')
  @Header('Cache-Control', 'no-store')
  @Get(':id')
  obtener(@Param('id', ParseIntPipe) id: number): Promise<EmpresaPlataforma> {
    return this.empresas.obtener(id);
  }

  @PermisoPlataforma('plataforma.empresas.crear')
  @Post()
  crear(
    @Body() cuerpo: CrearEmpresaDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<EmpresaNueva> {
    return this.empresas.crear(solicitud.sesionPlataforma as SesionPlataformaActual, cuerpo);
  }

  @PermisoPlataforma('plataforma.empresas.crear')
  @LimiteOperacion('invitacion')
  @IdentificadorLimite('operador')
  @Post(':id/invitaciones')
  @HttpCode(202)
  invitarDueno(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: InvitarDuenoDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.empresas.invitarDueno(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      id,
      { nombre: cuerpo.nombre, correo: cuerpo.correo },
      solicitud.ip ?? '',
    );
  }

  @PermisoPlataforma('plataforma.empresas.suspender')
  @Post(':id/suspender')
  @HttpCode(200)
  suspender(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: CambiarEstadoEmpresaDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<EstadoEmpresa> {
    return this.empresas.cambiarEstado(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      id,
      'suspendida',
      cuerpo,
    );
  }

  @PermisoPlataforma('plataforma.empresas.suspender')
  @Post(':id/reactivar')
  @HttpCode(200)
  reactivar(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: CambiarEstadoEmpresaDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<EstadoEmpresa> {
    return this.empresas.cambiarEstado(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      id,
      'activa',
      cuerpo,
    );
  }

  @PermisoPlataforma('plataforma.empresas.suscripcion')
  @Post(':id/suscripcion')
  @HttpCode(200)
  registrarSuscripcion(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: RegistrarSuscripcionDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoSuscripcionEmpresa> {
    return this.empresas.registrarSuscripcion(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      id,
      cuerpo.planId,
    );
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

  @PermisoPlataforma('plataforma.empresas.crear')
  @Patch(':id/codigo')
  asignarCodigo(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: AsignarCodigoEmpresaDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<CodigoEmpresaAsignado> {
    return this.empresas.asignarCodigo(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      id,
      cuerpo.codigo,
    );
  }
}
