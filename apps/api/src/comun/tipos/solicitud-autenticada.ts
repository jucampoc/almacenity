import type { Request } from 'express';
import type { CargaToken } from '@almacenity/tipos';

export interface SolicitudAutenticada extends Request {
  usuario?: CargaToken;
}
