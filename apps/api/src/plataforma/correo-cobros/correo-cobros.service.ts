import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CODIGO_CORREO_SIN_PROBAR,
  type EstadoCorreoCobros,
  type PruebaCorreoCobros,
} from '@almacenity/tipos';
import { EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import {
  leerEsperasAvisos,
  VARIABLE_ESPERAS_AVISOS,
} from '../../ventas/compra/reglas-avisos-vinculo';
import { MENSAJE_PERMISO_PLATAFORMA } from '../autenticacion/mensajes-plataforma';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { disponible } from '../disponibilidad';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import { calcularHashToken } from '../verificacion-correo/token-verificacion';
import { CorreoCobrosRepository } from './correo-cobros.repository';

const BYTES_CODIGO = 6;

export const MENSAJE_CORREO_SIN_PROBAR =
  'Antes de registrar suscripciones o cobros hay que configurar el proveedor de correo y confirmar una prueba de envío.';
export const MENSAJE_CORREO_SIN_CONFIGURAR =
  'No hay un proveedor de correo configurado para hacer la prueba.';
export const MENSAJE_OPERADOR_SIN_CORREO =
  'Tu cuenta de operador no tiene un correo verificado para recibir la prueba.';
export const MENSAJE_CODIGO_PRUEBA =
  'El código no es válido o venció. Revísalo o pide una prueba nueva.';

@Injectable()
export class CorreoCobrosService {
  private readonly reintentosConfigurados: boolean;

  constructor(
    private readonly repositorio: CorreoCobrosRepository,
    private readonly envio: EnvioEnlacesService,
    configuracion: ConfigService,
  ) {
    this.reintentosConfigurados =
      leerEsperasAvisos(configuracion.get<string>(VARIABLE_ESPERAS_AVISOS)) !== null;
  }

  async estado(): Promise<EstadoCorreoCobros> {
    const repositorio = this.repositorio;
    const canalConfigurado = this.envio.disponible();
    const ambito = this.envio.ambito().huella;
    const prueba = canalConfigurado
      ? await disponible(function () {
          return repositorio.confirmada(ambito);
        })
      : null;
    return {
      canalConfigurado,
      reintentosConfigurados: this.reintentosConfigurados,
      confirmadaEn: prueba?.confirmadaEn.toISOString() ?? null,
      confirmadaPor: prueba?.confirmadaPor ?? null,
      habilitado: canalConfigurado && this.reintentosConfigurados && prueba !== null,
    };
  }

  async exigirProbado(): Promise<void> {
    const estado = await this.estado();
    if (!estado.habilitado) {
      throw new ConflictException({
        statusCode: 409,
        message: MENSAJE_CORREO_SIN_PROBAR,
        error: 'Conflict',
        codigo: CODIGO_CORREO_SIN_PROBAR,
      });
    }
  }

  async solicitar(sesion: SesionPlataformaActual): Promise<PruebaCorreoCobros> {
    if (!this.envio.disponible()) {
      throw new ConflictException(MENSAJE_CORREO_SIN_CONFIGURAR);
    }
    await this.envio.exigirSinPausa();
    const codigo = randomBytes(BYTES_CODIGO).toString('hex').toUpperCase();
    const repositorio = this.repositorio;
    const ambito = this.envio.ambito().huella;
    const prueba = await disponible(function () {
      return repositorio.solicitar(
        hashDeIdentificadorSesion(sesion.identificador),
        ambito,
        calcularHashToken(codigo),
      );
    });
    if (!prueba) {
      throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
    if (prueba.resultado === 'sin_correo') {
      throw new ConflictException(MENSAJE_OPERADOR_SIN_CORREO);
    }
    const venceEn = prueba.venceEn as Date;
    await this.envio.enviarCodigoPruebaCobros(prueba.correo as string, codigo, venceEn);
    return { venceEn: venceEn.toISOString() };
  }

  async confirmar(sesion: SesionPlataformaActual, codigo: string): Promise<EstadoCorreoCobros> {
    const repositorio = this.repositorio;
    const ambito = this.envio.ambito().huella;
    const resultado = await disponible(function () {
      return repositorio.confirmar(
        hashDeIdentificadorSesion(sesion.identificador),
        ambito,
        calcularHashToken(codigo.toUpperCase()),
      );
    });
    switch (resultado) {
      case 'confirmada':
        return this.estado();
      case 'incorrecta':
        throw new BadRequestException(MENSAJE_CODIGO_PRUEBA);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }
}
