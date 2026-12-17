import { createContext } from 'react';
import type {
  AceptacionesAcceso,
  AccesoCompletado,
  IngresoMfaPendiente,
  PerfilUsuario,
  RespuestaInicioSesion,
  ResultadoEntradaCentral,
} from '@almacenity/tipos';

export type ResultadoAcceso = 'completo' | 'mfa';

export interface IngresoMfaEnCurso {
  ingreso: IngresoMfaPendiente;
  metodo: 'central' | 'heredado';
}

export interface ValorSesion {
  usuario: PerfilUsuario | null;
  cargando: boolean;
  iniciarSesion: (telefono: string, contrasena: string) => Promise<ResultadoAcceso>;
  iniciarSesionCentral: (
    codigoEmpresa: string,
    correo: string,
    contrasena: string,
    aceptaciones?: AceptacionesAcceso,
  ) => Promise<ResultadoAcceso>;
  aplicarResultadoCentral: (resultado: ResultadoEntradaCentral) => Promise<ResultadoAcceso>;
  ingresoMfa: IngresoMfaEnCurso | null;
  completarAcceso: (acceso: AccesoCompletado) => Promise<void>;
  descartarIngresoMfa: () => void;
  sesionCentral: boolean;
  establecerSesion: (respuesta: RespuestaInicioSesion) => Promise<void>;
  cerrarSesion: () => void;
  refrescarSesion: () => Promise<void>;
  actualizarUsuario: (perfil: PerfilUsuario) => void;
}

export const ContextoSesion = createContext<ValorSesion | null>(null);
