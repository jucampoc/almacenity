import { Bell, BellOff } from 'lucide-react';
import { CLASES_BOTON_PRINCIPAL } from '../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../componentes/iconos';
import { TEXTOS_ESTADO_PUSH } from './textosPush';
import { usePush } from './usePush';

interface PropiedadesAjustesNotificaciones {
  titulo?: string;
  descripcion?: string;
}

export function AjustesNotificaciones({
  titulo = 'Avisos de pedidos nuevos',
  descripcion = TEXTOS_ESTADO_PUSH.inactivo,
}: PropiedadesAjustesNotificaciones) {
  const { estado, procesando, error, activar } = usePush();

  if (estado === 'cargando' || estado === 'activo') {
    return null;
  }

  return (
    <section
      aria-labelledby="titulo-notificaciones"
      className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4 sm:flex-row sm:items-center"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <BellOff
          size={TAMANO_ICONO.nav}
          className="mt-0.5 shrink-0 text-texto-suave"
          aria-hidden="true"
        />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="titulo-notificaciones" className="text-cuerpo-destacado font-semibold text-texto">
            {titulo}
          </h2>
          <p aria-live="polite" className="text-cuerpo-pequeno text-texto-suave">
            {estado === 'inactivo' ? descripcion : TEXTOS_ESTADO_PUSH[estado]}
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
    </section>
  );
}
