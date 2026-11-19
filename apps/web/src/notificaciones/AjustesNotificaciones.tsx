import { Bell, BellOff } from 'lucide-react';
import { CLASES_BOTON_PRINCIPAL, CLASES_BOTON_SECUNDARIO } from '../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../componentes/iconos';
import { TEXTOS_ESTADO_PUSH } from './textosPush';
import { usePush } from './usePush';

export function AjustesNotificaciones() {
  const { estado, procesando, error, activar, desactivar } = usePush();
  const activo = estado === 'activo';

  return (
    <section
      aria-labelledby="titulo-notificaciones"
      className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4 sm:flex-row sm:items-center"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {activo ? (
          <Bell
            size={TAMANO_ICONO.nav}
            className="mt-0.5 shrink-0 text-primario"
            aria-hidden="true"
          />
        ) : (
          <BellOff
            size={TAMANO_ICONO.nav}
            className="mt-0.5 shrink-0 text-texto-suave"
            aria-hidden="true"
          />
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="titulo-notificaciones" className="text-cuerpo-destacado font-semibold text-texto">
            Avisos de pedidos nuevos
          </h2>
          <p aria-live="polite" className="text-cuerpo-pequeno text-texto-suave">
            {TEXTOS_ESTADO_PUSH[estado]}
          </p>
          {error && (
            <p role="alert" className="text-cuerpo-pequeno text-error-texto">
              {error}
            </p>
          )}
        </div>
      </div>
      {estado === 'inactivo' && (
        <button
          type="button"
          disabled={procesando}
          onClick={function () {
            void activar();
          }}
          className={`${CLASES_BOTON_PRINCIPAL} w-full sm:w-auto`}
        >
          <Bell size={TAMANO_ICONO.control} aria-hidden="true" />
          {procesando ? 'Activando…' : 'Activar notificaciones'}
        </button>
      )}
      {activo && (
        <button
          type="button"
          disabled={procesando}
          onClick={function () {
            void desactivar();
          }}
          className={`${CLASES_BOTON_SECUNDARIO} w-full sm:w-auto`}
        >
          <BellOff size={TAMANO_ICONO.control} aria-hidden="true" />
          {procesando ? 'Desactivando…' : 'Desactivar notificaciones'}
        </button>
      )}
    </section>
  );
}
