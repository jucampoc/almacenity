import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import type { ResultadoCompraTienda, TraspasoCompraEmitido } from '@almacenity/tipos';
import { Publico } from '../../comun/decoradores/publico.decorator';
import { EmpresaDelHost } from '../../comun/empresa-publica/empresa-publica.decorator';
import { EmpresaPublicaGuard } from '../../comun/empresa-publica/empresa-publica.guard';
import type { EmpresaPublica } from '../../comun/empresa-publica/empresa-publica.repository';
import { LimitePublico } from '../../comun/limites/limites';
import { CompraService } from './compra.service';
import { ResultadoCompraDto, TraspasoCompraDto } from './dto/compra.dto';

@Publico()
@LimitePublico()
@UseGuards(EmpresaPublicaGuard)
@Controller('catalogo/compra')
export class CompraTiendaController {
  constructor(private readonly servicio: CompraService) {}

  @Post('traspasos')
  emitirTraspaso(
    @EmpresaDelHost() empresa: EmpresaPublica,
    @Body() solicitud: TraspasoCompraDto,
  ): Promise<TraspasoCompraEmitido> {
    return this.servicio.emitirTraspaso(empresa, solicitud);
  }

  @Post('resultado')
  @HttpCode(200)
  consumirResultado(
    @EmpresaDelHost() empresa: EmpresaPublica,
    @Body() solicitud: ResultadoCompraDto,
  ): Promise<ResultadoCompraTienda> {
    return this.servicio.consumirResultado(empresa, solicitud.codigo);
  }
}
