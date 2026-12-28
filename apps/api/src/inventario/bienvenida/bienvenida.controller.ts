import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Post,
  Put,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { PaginaBienvenidaEditable } from '@almacenity/tipos';
import { SoloSesion } from '../../comun/decoradores/solo-sesion.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { GuardarBienvenidaDto } from '../dto/guardar-bienvenida.dto';
import { exigirAdministradorDeEmpresa } from '../enlaces-tienda/administrador-empresa';
import { FiltroFotoDemasiadoGrande, TAMANO_MAXIMO_FOTO } from '../filtro-foto-demasiado-grande';
import { BienvenidaService } from './bienvenida.service';

@SoloSesion()
@Controller('inventario/pagina-bienvenida')
export class BienvenidaController {
  constructor(private readonly servicio: BienvenidaService) {}

  @Header('Cache-Control', 'no-store')
  @Get()
  async consultar(@UsuarioActual() usuario: UsuarioAutenticado): Promise<PaginaBienvenidaEditable> {
    return this.servicio.propia(exigirAdministradorDeEmpresa(usuario));
  }

  @Put()
  async guardar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() datos: GuardarBienvenidaDto,
  ): Promise<PaginaBienvenidaEditable> {
    return this.servicio.guardar(exigirAdministradorDeEmpresa(usuario), datos);
  }

  @Post('logo')
  @UseFilters(FiltroFotoDemasiadoGrande)
  @UseInterceptors(FileInterceptor('logo', { limits: { fileSize: TAMANO_MAXIMO_FOTO } }))
  async subirLogo(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @UploadedFile() archivo: { buffer: Buffer } | undefined,
  ): Promise<PaginaBienvenidaEditable> {
    return this.servicio.subirLogo(exigirAdministradorDeEmpresa(usuario), archivo?.buffer);
  }

  @Delete('logo')
  async quitarLogo(
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<PaginaBienvenidaEditable> {
    return this.servicio.quitarLogo(exigirAdministradorDeEmpresa(usuario));
  }
}
