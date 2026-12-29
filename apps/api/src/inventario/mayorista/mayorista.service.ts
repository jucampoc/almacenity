import { randomBytes } from 'node:crypto';
import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  ConfiguracionMayorista,
  PrecioMayoristaProducto,
  SolicitudCatalogoMayorista,
} from '@almacenity/tipos';
import { esCodigoMayorista } from '@almacenity/tipos';
import type { CatalogoMayorista } from '../../generated/prisma/client';
import { MayoristaRepository } from './mayorista.repository';
import {
  aNumero,
  aReglaMayorista,
  MENSAJE_MAYORISTA_NO_DISPONIBLE,
  reglaPorCodigo,
  type ReglaMayorista,
} from './reglas-mayorista';

const MENSAJE_PRODUCTO_INEXISTENTE = 'El producto no existe';

function generarCodigo(): string {
  return randomBytes(16).toString('hex');
}

@Injectable()
export class MayoristaService {
  constructor(private readonly repositorio: MayoristaRepository) {}

  async exigir(empresaId: number, codigo: string): Promise<ReglaMayorista> {
    const regla = esCodigoMayorista(codigo)
      ? reglaPorCodigo(await this.repositorio.publico(empresaId), codigo)
      : null;
    if (!regla) {
      throw new NotFoundException(MENSAJE_MAYORISTA_NO_DISPONIBLE);
    }
    return regla;
  }

  async codigoActivo(empresaId: number): Promise<string | null> {
    const catalogo = await this.repositorio.propio(empresaId);
    return catalogo?.activo ? catalogo.codigo : null;
  }

  async consultar(empresaId: number): Promise<ConfiguracionMayorista> {
    return this.aConfiguracion(empresaId, await this.repositorio.propio(empresaId));
  }

  async guardar(
    empresaId: number,
    datos: SolicitudCatalogoMayorista,
  ): Promise<ConfiguracionMayorista> {
    return this.aConfiguracion(
      empresaId,
      await this.repositorio.guardar(empresaId, generarCodigo(), datos),
    );
  }

  async renovarEnlace(empresaId: number): Promise<ConfiguracionMayorista> {
    return this.aConfiguracion(
      empresaId,
      await this.repositorio.cambiarCodigo(empresaId, generarCodigo()),
    );
  }

  async precioDeProducto(empresaId: number, id: number): Promise<PrecioMayoristaProducto> {
    const producto = await this.repositorio.precioDeProducto(empresaId, id);
    if (!producto) {
      throw new NotFoundException(MENSAJE_PRODUCTO_INEXISTENTE);
    }
    const { descuentoGeneral } = aReglaMayorista(await this.repositorio.propio(empresaId));
    return { precioMayorista: aNumero(producto.precioMayorista), descuentoGeneral };
  }

  async guardarPrecio(
    empresaId: number,
    id: number,
    precioMayorista: number | null,
  ): Promise<PrecioMayoristaProducto> {
    if (!(await this.repositorio.guardarPrecio(empresaId, id, precioMayorista))) {
      throw new NotFoundException(MENSAJE_PRODUCTO_INEXISTENTE);
    }
    return this.precioDeProducto(empresaId, id);
  }

  private async aConfiguracion(
    empresaId: number,
    catalogo: CatalogoMayorista | null,
  ): Promise<ConfiguracionMayorista> {
    const regla = aReglaMayorista(catalogo);
    return {
      activo: catalogo?.activo ?? false,
      codigo: catalogo?.codigo ?? null,
      descuentoPorcentaje: regla.descuentoGeneral,
      compraMinima: regla.compraMinima,
      productosConPrecio: await this.repositorio.contarProductosConPrecio(empresaId),
    };
  }
}
