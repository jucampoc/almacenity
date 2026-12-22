import { createRequire } from 'node:module';
import type { Readable } from 'node:stream';

export const PAQUETE_SDK_R2 = '@aws-sdk/client-s3';
export const MENSAJE_SDK_R2_AUSENTE = `ALMACENAMIENTO="r2" necesita el paquete ${PAQUETE_SDK_R2}, que no está instalado. Ejecuta "npm ci" en la raíz del repositorio.`;

export interface OpcionesClienteS3 {
  region: string;
  endpoint: string;
  credentials: { accessKeyId: string; secretAccessKey: string };
  requestChecksumCalculation: 'WHEN_REQUIRED';
  responseChecksumValidation: 'WHEN_REQUIRED';
  requestHandler: { connectionTimeout: number; socketTimeout: number };
}

export interface ObjetoS3 {
  Bucket: string;
  Key: string;
}

export interface LecturaS3 extends ObjetoS3 {
  IfNoneMatch?: string;
}

export interface EscrituraS3 extends ObjetoS3 {
  Body: Buffer;
  ContentLength: number;
  ContentType: string;
  ContentMD5: string;
  IfNoneMatch: '*';
}

export interface RespuestaS3 {
  ContentLength?: number;
  ETag?: string;
  Body?: Readable;
}

export interface ClienteS3 {
  send(comando: object, opciones?: { abortSignal?: AbortSignal }): Promise<RespuestaS3>;
}

export interface SdkS3 {
  S3Client: new (opciones: OpcionesClienteS3) => ClienteS3;
  PutObjectCommand: new (entrada: EscrituraS3) => object;
  DeleteObjectCommand: new (entrada: ObjetoS3) => object;
  GetObjectCommand: new (entrada: LecturaS3) => object;
  HeadObjectCommand: new (entrada: LecturaS3) => object;
}

export function cargarSdkR2(): SdkS3 {
  try {
    return createRequire(__filename)(PAQUETE_SDK_R2) as SdkS3;
  } catch (error) {
    if ((error as NodeJS.ErrnoException | null)?.code === 'MODULE_NOT_FOUND') {
      throw new Error(MENSAJE_SDK_R2_AUSENTE, { cause: error });
    }
    throw error;
  }
}
