import { Controller, Get, Header, Param, Query, UseGuards } from '@nestjs/common';
import type {
  CatalogoMayoristaPublico,
  Categoria,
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
import { CatalogoService } from '../catalogo/catalogo.service';
import { ListarCatalogoDto } from '../dto/listar-catalogo.dto';
import { ListarVariantesCarritoDto } from '../dto/listar-variantes-carrito.dto';
import { MayoristaService } from './mayorista.service';

@Publico()
@LimitePublico()
@UseGuards(EmpresaPublicaGuard)
@Controller('catalogo/mayorista/:codigo')
export class CatalogoMayoristaController {
  constructor(
    private readonly mayorista: MayoristaService,
    private readonly catalogo: CatalogoService,
  ) {}

  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex')
  @Get()
  async consultar(
    @EmpresaDelHost() empresa: EmpresaPublica,
    @Param('codigo') codigo: string,
  ): Promise<CatalogoMayoristaPublico> {
    const { compraMinima } = await this.mayorista.exigir(empresa.id, codigo);
    return { compraMinima };
  }

  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex')
  @Get('categorias')
  async listarCategorias(
    @EmpresaDelHost() empresa: EmpresaPublica,
    @Param('codigo') codigo: string,
  ): Promise<Categoria[]> {
    await this.mayorista.exigir(empresa.id, codigo);
    return this.catalogo.listarCategorias(empresa.id);
  }

  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex')
  @Get('productos')
  async listarProductos(
    @EmpresaDelHost() empresa: EmpresaPublica,
    @Param('codigo') codigo: string,
    @Query() filtro: ListarCatalogoDto,
  ): Promise<PaginaCatalogo> {
    const regla = await this.mayorista.exigir(empresa.id, codigo);
    return this.catalogo.listarProductos(empresa.id, filtro, regla);
  }

  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex')
  @Get('variantes')
  async listarVariantes(
    @EmpresaDelHost() empresa: EmpresaPublica,
    @Param('codigo') codigo: string,
    @Query() consulta: ListarVariantesCarritoDto,
  ): Promise<VarianteCarrito[]> {
    const regla = await this.mayorista.exigir(empresa.id, codigo);
    return this.catalogo.listarVariantes(empresa.id, consulta.ids, regla);
  }

  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex')
  @Get('productos/:id')
  async obtenerProducto(
    @EmpresaDelHost() empresa: EmpresaPublica,
    @Param('codigo') codigo: string,
    @Param('id', VALIDAR_ID) id: number,
  ): Promise<ProductoCatalogoDetalle> {
    const regla = await this.mayorista.exigir(empresa.id, codigo);
    return this.catalogo.obtenerProducto(empresa.id, id, regla);
  }
}
