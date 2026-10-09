import { ArgumentsHost, Catch, ExceptionFilter, PayloadTooLargeException } from '@nestjs/common';
import type { Response } from 'express';

export const TAMANO_MAXIMO_FOTO_MB = 10;
export const TAMANO_MAXIMO_FOTO = TAMANO_MAXIMO_FOTO_MB * 1024 * 1024;

@Catch(PayloadTooLargeException)
export class FiltroFotoDemasiadoGrande implements ExceptionFilter {
  catch(_excepcion: PayloadTooLargeException, anfitrion: ArgumentsHost): void {
    anfitrion
      .switchToHttp()
      .getResponse<Response>()
      .status(413)
      .json({
        message: `La foto no puede pesar más de ${TAMANO_MAXIMO_FOTO_MB} MB`,
        error: 'Payload Too Large',
        statusCode: 413,
      });
  }
}
