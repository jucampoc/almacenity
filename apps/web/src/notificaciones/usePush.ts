import { useCallback, useEffect, useState } from 'react';
import { ErrorApi, mensajesDeError } from '../api/cliente';
import {
  activarPush,
  consultarEstadoPush,
  desactivarPush,
  ErrorPush,
  type EstadoPush,
} from './push';

export const MENSAJE_SIN_PERMISO_PUSH =
  'No se concedió el permiso. Toca "Activar notificaciones" para intentarlo de nuevo.';
export const MENSAJE_FALLO_ACTIVACION =
  'No se pudieron activar las notificaciones en este dispositivo. Intenta de nuevo.';

function mensajeDeActivacion(motivo: unknown): string {
  if (motivo instanceof ErrorPush) {
    return motivo.message;
  }
  if (motivo instanceof ErrorApi) {
    return motivo.mensajes.join('. ');
  }
  return MENSAJE_FALLO_ACTIVACION;
}

interface ValorPush {
  estado: EstadoPush | 'cargando';
  procesando: boolean;
  error: string | null;
  activar: () => Promise<void>;
  desactivar: () => Promise<void>;
}

export function usePush(): ValorPush {
  const [estado, asignarEstado] = useState<EstadoPush | 'cargando'>('cargando');
  const [procesando, asignarProcesando] = useState(false);
  const [error, asignarError] = useState<string | null>(null);

  useEffect(function () {
    let vigente = true;
    consultarEstadoPush()
      .then(function (actual) {
        if (vigente) {
          asignarEstado(actual);
        }
      })
      .catch(function (motivo: unknown) {
        if (vigente) {
          asignarEstado('inactivo');
          asignarError(mensajesDeError(motivo).join('. '));
        }
      });
    return function () {
      vigente = false;
    };
  }, []);

  const activar = useCallback(async function () {
    asignarProcesando(true);
    asignarError(null);
    try {
      const resultado = await activarPush();
      if (resultado === 'sin-permiso') {
        asignarError(MENSAJE_SIN_PERMISO_PUSH);
      } else {
        asignarEstado(resultado);
      }
    } catch (motivo) {
      asignarError(mensajeDeActivacion(motivo));
    } finally {
      asignarProcesando(false);
    }
  }, []);

  const desactivar = useCallback(async function () {
    asignarProcesando(true);
    asignarError(null);
    try {
      await desactivarPush();
    } catch (motivo) {
      asignarError(mensajesDeError(motivo).join('. '));
    } finally {
      asignarEstado('inactivo');
      asignarProcesando(false);
    }
  }, []);

  return { estado, procesando, error, activar, desactivar };
}
