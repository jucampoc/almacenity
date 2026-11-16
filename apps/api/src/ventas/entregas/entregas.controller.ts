import { Controller, Get } from '@nestjs/common';
import type { TableroEntregas } from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { EntregasService } from './entregas.service';

@Permiso('entregas.gestionar')
@Controller('ventas/entregas')
export class EntregasController {
  constructor(private readonly servicio: EntregasService) {}

  @Get()
  listar(@UsuarioActual() usuario: UsuarioAutenticado): Promise<TableroEntregas> {
    return this.servicio.listar(usuario.sub);
  }
}
