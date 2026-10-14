import { CircleAlert, CircleX } from 'lucide-react';
import { useState } from 'react';
import {
  CLASES_AYUDA,
  CLASES_BOTON_PELIGRO,
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ERROR_CAMPO,
  CLASES_ETIQUETA,
} from '../formulario/estilos';
import { TAMANO_ICONO } from '../iconos';

export const MAXIMO_MOTIVO = 300;
const MINIMO_MOTIVO = 3;
const MENSAJE_MOTIVO = 'El motivo debe tener entre 3 y 300 caracteres';

interface PropiedadesConfirmarCancelacion {
  motivoObligatorio: boolean;
  alConfirmar: (motivo: string | undefined) => Promise<boolean>;
}

export function ConfirmarCancelacion({
  motivoObligatorio,
  alConfirmar,
}: PropiedadesConfirmarCancelacion) {
  const [abierta, asignarAbierta] = useState(false);
  const [motivo, asignarMotivo] = useState('');
  const [errorMotivo, asignarErrorMotivo] = useState('');
  const [cancelando, asignarCancelando] = useState(false);

  async function confirmar() {
    const texto = motivo.trim();
    if (motivoObligatorio && texto.length < MINIMO_MOTIVO) {
      asignarErrorMotivo(MENSAJE_MOTIVO);
      return;
    }
    asignarErrorMotivo('');
    asignarCancelando(true);
    const cerrar = await alConfirmar(texto || undefined);
    asignarCancelando(false);
    if (cerrar) {
      asignarAbierta(false);
      asignarMotivo('');
    }
  }

  if (!abierta) {
    return (
      <button
        type="button"
        onClick={function () {
          asignarAbierta(true);
        }}
        className={CLASES_BOTON_PELIGRO}
      >
        <CircleX size={TAMANO_ICONO.control} aria-hidden="true" />
        Cancelar pedido
      </button>
    );
  }

  return (
    <div
      role="alertdialog"
      aria-labelledby="mensaje-cancelar-pedido"
      className="flex basis-full flex-col gap-3 rounded-lg border border-borde bg-superficie-elevada p-4 shadow-dialogo"
    >
      <p id="mensaje-cancelar-pedido" className="text-cuerpo text-texto">
        ¿Cancelar este pedido? Se liberarán los productos reservados y no se puede deshacer.
      </p>
      <div className="flex flex-col gap-1">
        <label htmlFor="motivo-cancelacion" className={CLASES_ETIQUETA}>
          ¿Por qué lo cancelas?
        </label>
        <textarea
          id="motivo-cancelacion"
          rows={3}
          maxLength={MAXIMO_MOTIVO}
          aria-invalid={errorMotivo ? true : undefined}
          aria-describedby="ayuda-motivo-cancelacion error-motivo-cancelacion"
          value={motivo}
          onChange={function (evento) {
            asignarMotivo(evento.target.value);
          }}
          className={CLASES_CONTROL}
        />
        <p id="ayuda-motivo-cancelacion" className={CLASES_AYUDA}>
          {motivoObligatorio ? 'Obligatorio' : 'Opcional'} · {`${motivo.length}/${MAXIMO_MOTIVO}`}
        </p>
        {errorMotivo && (
          <p id="error-motivo-cancelacion" className={CLASES_ERROR_CAMPO}>
            <CircleAlert size={TAMANO_ICONO.etiqueta} className="shrink-0" aria-hidden="true" />
            {errorMotivo}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          disabled={cancelando}
          onClick={function () {
            void confirmar();
          }}
          className={CLASES_BOTON_PELIGRO}
        >
          {cancelando ? 'Cancelando…' : 'Confirmar cancelación'}
        </button>
        <button
          type="button"
          disabled={cancelando}
          onClick={function () {
            asignarAbierta(false);
            asignarErrorMotivo('');
          }}
          className={CLASES_BOTON_SECUNDARIO}
        >
          Volver
        </button>
      </div>
    </div>
  );
}
