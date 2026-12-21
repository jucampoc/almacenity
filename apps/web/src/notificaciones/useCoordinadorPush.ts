import { useCallback, useMemo, useRef, useState } from 'react';
import type { ValorPush } from './contextoPush';
import {
  activarPushDesdeGesto,
  EvaluacionCancelada,
  evaluarPush,
  retirarPushDelDispositivo,
  type EstadoPush,
} from './push';

interface EstadoCoordinador {
  usuarioId: number;
  valor: EstadoPush | 'evaluando';
}

type Tarea = (vigente: () => boolean) => Promise<EstadoPush>;

export interface CoordinadorPush {
  valor: ValorPush;
  evaluar: (usuarioId: number, interactivo: boolean) => void;
  reiniciar: (codigoEmpresa: string | null) => Promise<void>;
}

export function useCoordinadorPush(): CoordinadorPush {
  const [estado, asignarEstado] = useState<EstadoCoordinador | null>(null);
  const [procesando, asignarProcesando] = useState(false);
  const generacion = useRef(0);
  const evaluado = useRef<number | null>(null);
  const enCurso = useRef(false);
  const retiro = useRef<Promise<void>>(Promise.resolve());

  const ejecutar = useCallback(async function (usuarioId: number, tarea: Tarea) {
    const propia = generacion.current;
    function vigente() {
      return generacion.current === propia;
    }
    enCurso.current = true;
    asignarProcesando(true);
    try {
      const resultado = await tarea(vigente);
      if (vigente()) {
        asignarEstado({ usuarioId, valor: resultado });
      }
    } catch (motivo) {
      if (vigente() && !(motivo instanceof EvaluacionCancelada)) {
        asignarEstado({ usuarioId, valor: 'error' });
      }
    } finally {
      if (vigente()) {
        enCurso.current = false;
        asignarProcesando(false);
      }
    }
  }, []);

  const evaluar = useCallback(
    function (usuarioId: number, interactivo: boolean) {
      if (evaluado.current === usuarioId) {
        return;
      }
      evaluado.current = usuarioId;
      const pendiente = retiro.current;
      asignarEstado({ usuarioId, valor: 'evaluando' });
      void ejecutar(usuarioId, async function (vigente) {
        await pendiente;
        return evaluarPush({ interactivo, vigente });
      });
    },
    [ejecutar],
  );

  const reiniciar = useCallback(function (codigoEmpresa: string | null) {
    generacion.current += 1;
    evaluado.current = null;
    enCurso.current = false;
    asignarEstado(null);
    asignarProcesando(false);
    const retirada = retirarPushDelDispositivo(codigoEmpresa);
    retiro.current = retirada;
    return retirada;
  }, []);

  const usuarioActual = estado?.usuarioId ?? null;

  const activar = useCallback(
    function () {
      if (usuarioActual === null || enCurso.current) {
        return;
      }
      void ejecutar(usuarioActual, activarPushDesdeGesto);
    },
    [ejecutar, usuarioActual],
  );

  const valor = useMemo<ValorPush>(
    function () {
      return {
        estado: estado?.valor ?? null,
        usuarioId: usuarioActual,
        procesando,
        activar,
      };
    },
    [estado, usuarioActual, procesando, activar],
  );

  return { valor, evaluar, reiniciar };
}
