import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MENSAJE_PERMISO_PLATAFORMA } from '../autenticacion/mensajes-plataforma';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { disponible } from '../disponibilidad';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import {
  EmpresasPlataformaRepository,
  type EmpresaPlataforma,
} from './empresas-plataforma.repository';

export const MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE = 'La empresa no existe.';
export const MENSAJE_SUBDOMINIO_INVALIDO =
  'El subdominio debe ser una etiqueta DNS en minúsculas (letras, números y guiones, sin empezar ni terminar en guion) y no puede ser un nombre reservado.';
export const MENSAJE_SUBDOMINIO_OCUPADO = 'Ese subdominio ya lo usa otra empresa.';

export interface CambioSubdominio {
  id: number;
  subdominio: string;
  cambiado: boolean;
}

export function normalizarSubdominio(valor: string): string {
  return valor.normalize('NFC').trim().toLowerCase();
}

@Injectable()
export class EmpresasPlataformaService {
  constructor(private readonly repositorio: EmpresasPlataformaRepository) {}

  listar(): Promise<EmpresaPlataforma[]> {
    const repositorio = this.repositorio;
    return disponible(function () {
      return repositorio.listar();
    });
  }

  async cambiarSubdominio(
    sesion: SesionPlataformaActual,
    empresaId: number,
    valor: string,
  ): Promise<CambioSubdominio> {
    const subdominio = normalizarSubdominio(valor);
    const repositorio = this.repositorio;
    const resultado = await disponible(function () {
      return repositorio.cambiarSubdominio(
        hashDeIdentificadorSesion(sesion.identificador),
        empresaId,
        subdominio,
      );
    });
    switch (resultado) {
      case 'cambiado':
      case 'sin_cambios':
        return { id: empresaId, subdominio, cambiado: resultado === 'cambiado' };
      case 'inexistente':
        throw new NotFoundException(MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
      case 'invalido':
        throw new BadRequestException(MENSAJE_SUBDOMINIO_INVALIDO);
      case 'ocupado':
        throw new ConflictException(MENSAJE_SUBDOMINIO_OCUPADO);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }
}
