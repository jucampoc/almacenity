import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';
import { MENSAJE_IMAGEN_INVALIDA, ProcesadorImagenes } from './procesador-imagenes';

function crearLienzo(ancho: number, alto: number) {
  return sharp({
    create: { width: ancho, height: alto, channels: 3, background: { r: 200, g: 120, b: 40 } },
  });
}

describe('ProcesadorImagenes', function () {
  const procesador = new ProcesadorImagenes();

  it('corrige la orientación EXIF, limita a 1200 px, convierte a WebP y quita metadatos', async function () {
    const jpeg = await crearLienzo(3000, 2000).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    expect((await sharp(jpeg).metadata()).orientation).toBe(6);

    const { imagen, miniatura } = await procesador.procesar(jpeg);
    const datosImagen = await sharp(imagen).metadata();
    const datosMiniatura = await sharp(miniatura).metadata();

    expect(datosImagen).toMatchObject({ format: 'webp', width: 800, height: 1200 });
    expect(datosImagen.exif).toBeUndefined();
    expect(datosImagen.orientation).toBeUndefined();
    expect(datosMiniatura).toMatchObject({ format: 'webp', width: 200, height: 300 });
    expect(datosMiniatura.exif).toBeUndefined();
  });

  it('no agranda una imagen pequeña y genera la miniatura de 300 px', async function () {
    const png = await crearLienzo(500, 400).png().toBuffer();

    const { imagen, miniatura } = await procesador.procesar(png);

    expect(await sharp(imagen).metadata()).toMatchObject({
      format: 'webp',
      width: 500,
      height: 400,
    });
    expect(await sharp(miniatura).metadata()).toMatchObject({
      format: 'webp',
      width: 300,
      height: 240,
    });
  });

  it('acepta WebP de entrada', async function () {
    const webp = await crearLienzo(1600, 900).webp().toBuffer();

    const { imagen } = await procesador.procesar(webp);

    expect(await sharp(imagen).metadata()).toMatchObject({ width: 1200, height: 675 });
  });

  it('rechaza un archivo de texto renombrado como .jpg', async function () {
    const texto = Buffer.from('esto no es una imagen, solo texto con extensión .jpg');

    await expect(procesador.procesar(texto)).rejects.toThrow(
      new BadRequestException(MENSAJE_IMAGEN_INVALIDA),
    );
  });

  it('rechaza una imagen real en un formato no admitido (GIF)', async function () {
    const gif = await crearLienzo(100, 100).gif().toBuffer();

    await expect(procesador.procesar(gif)).rejects.toBeInstanceOf(BadRequestException);
  });
});
