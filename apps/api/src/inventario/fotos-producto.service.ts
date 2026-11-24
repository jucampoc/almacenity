import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { FotoProducto } from '@almacenity/tipos';
import {
  ALMACENAMIENTO_ARCHIVOS,
  type AlmacenamientoArchivos,
} from '../comun/almacenamiento/almacenamiento-archivos';
import { analizarClave, claveDeEmpresa, esClaveDe } from '../comun/almacenamiento/claves-archivos';
import { EMPRESA_INICIAL_ID, empresaExigida } from '../comun/contexto/contexto-peticion';
import { ProcesadorImagenes } from '../comun/imagenes/procesador-imagenes';
import type { ProductoFoto } from '../generated/prisma/client';
import { InventarioRepository } from './inventario.repository';
import { aFoto } from './mapeo-fotos';

export const MAXIMO_FOTOS_POR_PRODUCTO = 10;
const TIPO_WEBP = 'image/webp';

function esArchivoDelProducto(clave: string | null, productoId: number): clave is string {
  if (clave === null) {
    return false;
  }
  const analizada = analizarClave(clave);
  const empresaId = empresaExigida();
  if (analizada?.empresaId === null) {
    return (
      empresaId === EMPRESA_INICIAL_ID &&
      analizada.tipo === 'productos' &&
      analizada.propietarioId === productoId
    );
  }
  return esClaveDe(analizada, empresaId, 'productos', productoId);
}

@Injectable()
export class FotosProductoService {
  constructor(
    private readonly repositorio: InventarioRepository,
    private readonly procesador: ProcesadorImagenes,
    @Inject(ALMACENAMIENTO_ARCHIVOS) private readonly almacenamiento: AlmacenamientoArchivos,
  ) {}

  async subirFoto(
    productoId: number,
    contenido: Buffer | undefined,
    varianteId?: number,
  ): Promise<FotoProducto> {
    if (!contenido) {
      throw new BadRequestException('Debes adjuntar una foto en el campo "foto"');
    }
    const producto = await this.repositorio.buscarProductoParaFotos(productoId);
    if (!producto) {
      throw new NotFoundException('El producto no existe');
    }
    if (
      varianteId !== undefined &&
      !producto.variantes.some(function (variante) {
        return variante.id === varianteId;
      })
    ) {
      throw new BadRequestException('La variante no pertenece al producto');
    }
    if (producto._count.fotos >= MAXIMO_FOTOS_POR_PRODUCTO) {
      throw new BadRequestException(
        `Un producto puede tener como máximo ${MAXIMO_FOTOS_POR_PRODUCTO} fotos`,
      );
    }

    const procesada = await this.procesador.procesar(contenido);
    const identificador = randomUUID();
    const empresaId = empresaExigida();
    const claveImagen = claveDeEmpresa(empresaId, 'productos', productoId, `${identificador}.webp`);
    const claveMiniatura = claveDeEmpresa(
      empresaId,
      'productos',
      productoId,
      `${identificador}-miniatura.webp`,
    );
    try {
      const url = await this.almacenamiento.guardar(claveImagen, procesada.imagen, TIPO_WEBP);
      const urlMiniatura = await this.almacenamiento.guardar(
        claveMiniatura,
        procesada.miniatura,
        TIPO_WEBP,
      );
      const foto = await this.repositorio.crearFoto({
        productoId,
        varianteId: varianteId ?? null,
        url,
        urlMiniatura,
        principal: producto._count.fotos === 0,
      });
      return aFoto(foto);
    } catch (error) {
      await this.eliminarArchivos([claveImagen, claveMiniatura]);
      throw error;
    }
  }

  async marcarPrincipal(productoId: number, fotoId: number): Promise<FotoProducto> {
    await this.obtenerFotoDelProducto(productoId, fotoId);
    return aFoto(await this.repositorio.marcarFotoPrincipal(productoId, fotoId));
  }

  async eliminarFoto(productoId: number, fotoId: number): Promise<void> {
    const foto = await this.obtenerFotoDelProducto(productoId, fotoId);
    await this.repositorio.eliminarFoto(foto);
    const claves = [
      this.almacenamiento.claveDesdeUrl(foto.url),
      this.almacenamiento.claveDesdeUrl(foto.urlMiniatura),
    ];
    await this.eliminarArchivos(
      claves.filter(function (clave): clave is string {
        return esArchivoDelProducto(clave, productoId);
      }),
    );
  }

  private async obtenerFotoDelProducto(productoId: number, fotoId: number): Promise<ProductoFoto> {
    const foto = await this.repositorio.buscarFoto(fotoId);
    if (!foto || foto.productoId !== productoId) {
      throw new NotFoundException('La foto no existe en este producto');
    }
    return foto;
  }

  private async eliminarArchivos(claves: string[]): Promise<void> {
    const almacenamiento = this.almacenamiento;
    await Promise.allSettled(
      claves.map(function (clave) {
        return almacenamiento.eliminar(clave);
      }),
    );
  }
}
