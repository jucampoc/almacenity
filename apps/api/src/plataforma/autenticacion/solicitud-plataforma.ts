import type { Request } from 'express';
import type { SesionOperadorValida } from '../sesiones/sesiones-plataforma.service';

export interface SesionPlataformaActual extends SesionOperadorValida {
  identificador: string;
}

export interface SolicitudPlataforma extends Request {
  sesionPlataforma?: SesionPlataformaActual;
}
