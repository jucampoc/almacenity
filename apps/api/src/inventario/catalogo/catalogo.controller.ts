import { Controller, Get, Param, Query } from '@nestjs/common';
import type {
  Categoria,
  PaginaCatalogo,
  ProductoCatalogoDetalle,
  VarianteCarrito,
} from '@almacenity/tipos';
import { Publico } from '../../comun/decoradores/publico.decorator';
import { LimitePublico } from '../../comun/limites/limites';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { ListarCatalogoDto } from '../dto/listar-catalogo.dto';
import { ListarVariantesCarritoDto } from '../dto/listar-variantes-carrito.dto';
import { CatalogoService } from './catalogo.service';

@Publico()
@LimitePublico()
@Controller('catalogo')
export class CatalogoController {
  constructor(private readonly servicio: CatalogoService) {}

  @Get('categorias')
  listarCategorias(): Promise<Categoria[]> {
    return this.servicio.listarCategorias();
  }

  @Get('productos')
  listarProductos(@Query() filtro: ListarCatalogoDto): Promise<PaginaCatalogo> {
    return this.servicio.listarProductos(filtro);
  }

  @Get('variantes')
  listarVariantes(@Query() consulta: ListarVariantesCarritoDto): Promise<VarianteCarrito[]> {
    return this.servicio.listarVariantes(consulta.ids);
  }

  @Get('productos/:id')
  obtenerProducto(@Param('id', VALIDAR_ID) id: number): Promise<ProductoCatalogoDetalle> {
    return this.servicio.obtenerProducto(id);
  }
}
