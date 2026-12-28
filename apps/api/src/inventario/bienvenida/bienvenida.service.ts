import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type {
  PaginaBienvenidaEditable,
  PaginaBienvenidaPublica,
  SolicitudPaginaBienvenida,
} from '@almacenity/tipos';
import {
  ALMACENAMIENTO_ARCHIVOS,
  type AlmacenamientoArchivos,
} from '../../comun/almacenamiento/almacenamiento-archivos';
import { claveDeEmpresa } from '../../comun/almacenamiento/claves-archivos';
import { ProcesadorImagenes } from '../../comun/imagenes/procesador-imagenes';
import { BienvenidaRepository } from './bienvenida.repository';
import { aEnlacePublico, mensajeEnlaceInvalido, normalizarEnlace } from './reglas-bienvenida';

export const MENSAJE_LOGO_OBLIGATORIO = 'Debes adjuntar una imagen en el campo "logo"';
const TIPO_WEBP = 'image/webp';

@Injectable()
export class BienvenidaService {
  constructor(
    private readonly repositorio: BienvenidaRepository,
    private readonly procesador: ProcesadorImagenes,
    @Inject(ALMACENAMIENTO_ARCHIVOS) private readonly almacenamiento: AlmacenamientoArchivos,
  ) {}

  async publica(empresaId: number): Promise<PaginaBienvenidaPublica> {
    const pagina = await this.repositorio.publica(empresaId);
    return { ...pagina, enlaces: pagina.enlaces.map(aEnlacePublico) };
  }

  propia(empresaId: number): Promise<PaginaBienvenidaEditable> {
    return this.repositorio.propia(empresaId);
  }

  guardar(
    empresaId: number,
    solicitud: SolicitudPaginaBienvenida,
  ): Promise<PaginaBienvenidaEditable> {
    const enlaces = solicitud.enlaces.map(function (enlace) {
      const normalizado = normalizarEnlace(enlace);
      if (!normalizado) {
        throw new BadRequestException(mensajeEnlaceInvalido(enlace.red));
      }
      return normalizado;
    });
    return this.repositorio.guardar(empresaId, {
      color: solicitud.color.toLowerCase(),
      mostrarCatalogo: solicitud.mostrarCatalogo,
      enlaces,
    });
  }

  async subirLogo(
    empresaId: number,
    contenido: Buffer | undefined,
  ): Promise<PaginaBienvenidaEditable> {
    if (!contenido) {
      throw new BadRequestException(MENSAJE_LOGO_OBLIGATORIO);
    }
    const imagen = await this.procesador.procesarLogo(contenido);
    const clave = claveDeEmpresa(empresaId, 'logos', empresaId, `${randomUUID()}.webp`);
    const url = await this.almacenamiento.guardar(clave, imagen, TIPO_WEBP);
    return this.repositorio.cambiarLogo(empresaId, url);
  }

  quitarLogo(empresaId: number): Promise<PaginaBienvenidaEditable> {
    return this.repositorio.cambiarLogo(empresaId, null);
  }
}
