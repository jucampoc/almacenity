import { BadRequestException, Injectable } from '@nestjs/common';
import sharp from 'sharp';

const FORMATOS_ADMITIDOS = ['jpeg', 'png', 'webp'];
const LADO_MAXIMO = 1200;
const LADO_MINIATURA = 300;
const LADO_LOGO = 512;
const CALIDAD_IMAGEN = 80;
const CALIDAD_MINIATURA = 75;

export const MENSAJE_IMAGEN_INVALIDA = 'El archivo no es una imagen válida (JPEG, PNG o WebP)';

export interface ImagenProcesada {
  imagen: Buffer;
  miniatura: Buffer;
}

function redimensionar(contenido: Buffer, lado: number, calidad: number): Promise<Buffer> {
  return sharp(contenido)
    .rotate()
    .resize({ width: lado, height: lado, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: calidad })
    .toBuffer();
}

@Injectable()
export class ProcesadorImagenes {
  async procesar(contenido: Buffer): Promise<ImagenProcesada> {
    await this.validar(contenido);
    const [imagen, miniatura] = await Promise.all([
      redimensionar(contenido, LADO_MAXIMO, CALIDAD_IMAGEN),
      redimensionar(contenido, LADO_MINIATURA, CALIDAD_MINIATURA),
    ]);
    return { imagen, miniatura };
  }

  async procesarLogo(contenido: Buffer): Promise<Buffer> {
    await this.validar(contenido);
    return redimensionar(contenido, LADO_LOGO, CALIDAD_IMAGEN);
  }

  private async validar(contenido: Buffer): Promise<void> {
    let formato: string | undefined;
    try {
      formato = (await sharp(contenido).metadata()).format;
    } catch {
      throw new BadRequestException(MENSAJE_IMAGEN_INVALIDA);
    }
    if (!formato || !FORMATOS_ADMITIDOS.includes(formato)) {
      throw new BadRequestException(MENSAJE_IMAGEN_INVALIDA);
    }
  }
}
