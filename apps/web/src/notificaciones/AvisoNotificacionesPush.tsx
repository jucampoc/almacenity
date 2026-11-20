import { Bell, BellOff } from 'lucide-react';
import { useState } from 'react';
import { CLASES_BOTON_PRINCIPAL, CLASES_BOTON_TEXTO } from '../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../componentes/iconos';
import { guardarAvisoDescartado, leerAvisoDescartado } from './avisoDescartado';
import { usePushGlobal } from './contextoPush';
import { TEXTOS_ESTADO_PUSH, type EstadoPushVisible } from './textosPush';

const ACCIONES: Partial<Record<EstadoPushVisible, { boton: string; procesando: string }>> = {
  'requiere-gesto': { boton: 'Activar notificaciones', procesando: 'Activando…' },
  error: { boton: 'Reintentar', procesando: 'Activando…' },
};

export function AvisoNotificacionesPush() {
  const push = usePushGlobal();
  const [descartado, asignarDescartado] = useState<string | null>(null);
  if (
    !push ||
    push.usuarioId === null ||
    push.estado === null ||
    push.estado === 'evaluando' ||
    push.estado === 'activo'
  ) {
    return null;
  }
  const { estado, usuarioId, procesando, activar } = push;
  const clave = `${usuarioId}:${estado}`;
  if (descartado === clave || leerAvisoDescartado(usuarioId) === estado) {
    return null;
  }
  const accion = ACCIONES[estado];

  function descartar() {
    guardarAvisoDescartado(usuarioId, estado);
    asignarDescartado(clave);
  }

  return (
    <section
      aria-labelledby="titulo-aviso-notificaciones"
      className="mb-4 flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4 md:mb-6 sm:flex-row sm:items-center print:hidden"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <BellOff
          size={TAMANO_ICONO.nav}
          className="mt-0.5 shrink-0 text-texto-suave"
          aria-hidden="true"
        />
        <div className="flex min-w-0 flex-col gap-1">
          <h2
            id="titulo-aviso-notificaciones"
            className="text-cuerpo-destacado font-semibold text-texto"
          >
            Notificaciones de este dispositivo
          </h2>
          <p aria-live="polite" className="text-cuerpo-pequeno text-texto-suave">
            {TEXTOS_ESTADO_PUSH[estado]}
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {accion && (
          <button
            type="button"
            disabled={procesando}
            onClick={activar}
            className={`${CLASES_BOTON_PRINCIPAL} w-full sm:w-auto`}
          >
            <Bell size={TAMANO_ICONO.control} aria-hidden="true" />
            {procesando ? accion.procesando : accion.boton}
          </button>
        )}
        <button
          type="button"
          disabled={procesando}
          onClick={descartar}
          className={`${CLASES_BOTON_TEXTO} w-full sm:w-auto`}
        >
          {accion ? 'Ahora no' : 'Entendido'}
        </button>
      </div>
    </section>
  );
}
