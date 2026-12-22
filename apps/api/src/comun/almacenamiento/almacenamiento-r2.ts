import { createHash } from 'node:crypto';
import type { AlmacenamientoArchivos } from './almacenamiento-archivos';
import {
  claveDesdeUrlPublica,
  MENSAJE_CLAVE_INVALIDA,
  RUTA_PUBLICA_ARCHIVOS,
} from './almacenamiento-local';
import { analizarClave } from './claves-archivos';
import type { ConfiguracionR2 } from './configuracion-r2';
import type { ArchivoLeido, LectorArchivos, PeticionLectura } from './lector-archivos';
import type { ClienteS3, SdkS3 } from './sdk-r2';

export const ESPERA_CONEXION_R2_MS = 5_000;
export const ESPERA_INACTIVIDAD_R2_MS = 15_000;
export const ESPERA_ESCRITURA_R2_MS = 30_000;

export function crearClienteR2(sdk: SdkS3, configuracion: ConfiguracionR2): ClienteS3 {
  return new sdk.S3Client({
    region: 'auto',
    endpoint: configuracion.punto,
    credentials: {
      accessKeyId: configuracion.claveId,
      secretAccessKey: configuracion.claveSecreta,
    },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    requestHandler: {
      connectionTimeout: ESPERA_CONEXION_R2_MS,
      socketTimeout: ESPERA_INACTIVIDAD_R2_MS,
    },
  });
}

function estadoHttp(error: unknown): number | undefined {
  return (error as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata?.httpStatusCode;
}

function esClaveDeUnaEmpresa(clave: string): boolean {
  const analizada = analizarClave(clave);
  return analizada !== null && analizada.empresaId !== null;
}

export class AlmacenamientoR2 implements AlmacenamientoArchivos, LectorArchivos {
  constructor(
    private readonly sdk: SdkS3,
    private readonly cliente: ClienteS3,
    private readonly bucket: string,
  ) {}

  async guardar(clave: string, contenido: Buffer, tipoContenido: string): Promise<string> {
    if (!esClaveDeUnaEmpresa(clave)) {
      throw new Error(MENSAJE_CLAVE_INVALIDA);
    }
    await this.cliente.send(
      new this.sdk.PutObjectCommand({
        Bucket: this.bucket,
        Key: clave,
        Body: contenido,
        ContentLength: contenido.length,
        ContentType: tipoContenido,
        ContentMD5: createHash('md5').update(contenido).digest('base64'),
        IfNoneMatch: '*',
      }),
      { abortSignal: AbortSignal.timeout(ESPERA_ESCRITURA_R2_MS) },
    );
    return `${RUTA_PUBLICA_ARCHIVOS}/${clave}`;
  }

  async eliminar(clave: string): Promise<void> {
    if (!esClaveDeUnaEmpresa(clave)) {
      return;
    }
    await this.cliente.send(new this.sdk.DeleteObjectCommand({ Bucket: this.bucket, Key: clave }), {
      abortSignal: AbortSignal.timeout(ESPERA_ESCRITURA_R2_MS),
    });
  }

  claveDesdeUrl(url: string): string | null {
    return claveDesdeUrlPublica(url);
  }

  async leer(clave: string, peticion: PeticionLectura): Promise<ArchivoLeido | null> {
    if (!esClaveDeUnaEmpresa(clave)) {
      return null;
    }
    const entrada = {
      Bucket: this.bucket,
      Key: clave,
      IfNoneMatch: peticion.etiquetaConocida ?? undefined,
    };
    try {
      if (peticion.soloCabeceras) {
        const cabeceras = await this.cliente.send(new this.sdk.HeadObjectCommand(entrada));
        return {
          estado: 'encontrado',
          tamano: cabeceras.ContentLength,
          etiqueta: cabeceras.ETag,
          contenido: null,
        };
      }
      const objeto = await this.cliente.send(new this.sdk.GetObjectCommand(entrada));
      return {
        estado: 'encontrado',
        tamano: objeto.ContentLength,
        etiqueta: objeto.ETag,
        contenido: objeto.Body ?? null,
      };
    } catch (error) {
      const estado = estadoHttp(error);
      if (estado === 304) {
        return { estado: 'sin_cambios' };
      }
      if (estado === 404) {
        return null;
      }
      throw error;
    }
  }
}
