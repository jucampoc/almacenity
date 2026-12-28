import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import type {
  Categoria,
  PaginaBienvenidaPublica,
  PaginaCatalogo,
  ProductoCatalogoDetalle,
  VarianteCarrito,
} from '@almacenity/tipos';
import { Publico } from '../../comun/decoradores/publico.decorator';
import { EmpresaDelHost } from '../../comun/empresa-publica/empresa-publica.decorator';
import { EmpresaPublicaGuard } from '../../comun/empresa-publica/empresa-publica.guard';
import type { EmpresaPublica } from '../../comun/empresa-publica/empresa-publica.repository';
import { LimitePublico } from '../../comun/limites/limites';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { BienvenidaService } from '../bienvenida/bienvenida.service';
import { ListarCatalogoDto } from '../dto/listar-catalogo.dto';
import { ListarVariantesCarritoDto } from '../dto/listar-variantes-carrito.dto';
import { CatalogoService } from './catalogo.service';

@Publico()
@LimitePublico()
@UseGuards(EmpresaPublicaGuard)
@Controller('catalogo')
export class CatalogoController {
  constructor(
    private readonly servicio: CatalogoService,
    private readonly bienvenida: BienvenidaService,
  ) {}

  @Get('bienvenida')
  obtenerBienvenida(@EmpresaDelHost() empresa: EmpresaPublica): Promise<PaginaBienvenidaPublica> {
    return this.bienvenida.publica(empresa.id);
  }

  @Get('categorias')
  listarCategorias(@EmpresaDelHost() empresa: EmpresaPublica): Promise<Categoria[]> {
    return this.servicio.listarCategorias(empresa.id);
  }

  @Get('productos')
  listarProductos(
    @EmpresaDelHost() empresa: EmpresaPublica,
    @Query() filtro: ListarCatalogoDto,
  ): Promise<PaginaCatalogo> {
    return this.servicio.listarProductos(empresa.id, filtro);
  }

  @Get('variantes')
  listarVariantes(
    @EmpresaDelHost() empresa: EmpresaPublica,
    @Query() consulta: ListarVariantesCarritoDto,
  ): Promise<VarianteCarrito[]> {
    return this.servicio.listarVariantes(empresa.id, consulta.ids);
  }

  @Get('productos/:id')
  obtenerProducto(
    @EmpresaDelHost() empresa: EmpresaPublica,
    @Param('id', VALIDAR_ID) id: number,
  ): Promise<ProductoCatalogoDetalle> {
    return this.servicio.obtenerProducto(empresa.id, id);
  }
}
