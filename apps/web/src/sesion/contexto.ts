import { createContext } from 'react';
import type {
  AceptacionesAcceso,
  AccesoCompletado,
  IngresoMfaPendiente,
  PerfilUsuario,
  ResultadoEntradaCentral,
} from '@almacenity/tipos';

export type ResultadoAcceso = 'completo' | 'mfa';

export interface IngresoMfaEnCurso {
  ingreso: IngresoMfaPendiente;
}

export interface ValorSesion {
  usuario: PerfilUsuario | null;
  cargando: boolean;
  iniciarSesionCentral: (
    codigoEmpresa: string,
    identificador: string,
    contrasena: string,
    aceptaciones?: AceptacionesAcceso,
  ) => Promise<ResultadoAcceso>;
  aplicarResultadoCentral: (resultado: ResultadoEntradaCentral) => Promise<ResultadoAcceso>;
  ingresoMfa: IngresoMfaEnCurso | null;
  completarAcceso: (acceso: AccesoCompletado) => Promise<void>;
  descartarIngresoMfa: () => void;
  cerrarSesion: () => void;
  refrescarSesion: () => Promise<void>;
  actualizarUsuario: (perfil: PerfilUsuario) => void;
}

export const ContextoSesion = createContext<ValorSesion | null>(null);
