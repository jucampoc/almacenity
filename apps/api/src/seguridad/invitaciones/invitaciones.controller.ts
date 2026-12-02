import { Body, Controller, HttpCode, Ip, Post, UseGuards } from '@nestjs/common';
import { Publico } from '../../comun/decoradores/publico.decorator';
import { EmpresaDelHost } from '../../comun/empresa-publica/empresa-publica.decorator';
import { EmpresaPublicaGuard } from '../../comun/empresa-publica/empresa-publica.guard';
import type { EmpresaPublica } from '../../comun/empresa-publica/empresa-publica.repository';
import { LimitePublico } from '../../comun/limites/limites';
import { esEmpresaSuspendida } from '../../comun/suspension/empresa-suspendida';
import { AceptarInvitacionDto } from './dto/aceptar-invitacion.dto';
import { InvitacionesService } from './invitaciones.service';

@Controller('seguridad/invitaciones')
export class InvitacionesController {
  constructor(private readonly invitaciones: InvitacionesService) {}

  @Publico()
  @LimitePublico()
  @UseGuards(EmpresaPublicaGuard)
  @Post('aceptar')
  @HttpCode(204)
  aceptar(
    @Body() solicitud: AceptarInvitacionDto,
    @EmpresaDelHost() empresa: EmpresaPublica,
    @Ip() ip: string,
  ): Promise<void> {
    return this.invitaciones.aceptar(solicitud, empresa.id, ip, esEmpresaSuspendida(empresa));
  }
}
