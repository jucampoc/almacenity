import type { CuotaReferenciaCobro } from '@almacenity/tipos';
import { CircleAlert } from 'lucide-react';
import {
  CLASES_AYUDA,
  CLASES_CONTROL,
  CLASES_ERROR_CAMPO,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { MAXIMO_MOTIVO } from './motivo';
import { describirReferenciaMotivo } from './textos';

interface PropiedadesCampoMotivo {
  id: string;
  referencia: CuotaReferenciaCobro;
  valor: string;
  error?: string;
  deshabilitado: boolean;
  alCambiar: (valor: string) => void;
}

export function CampoMotivo({
  id,
  referencia,
  valor,
  error,
  deshabilitado,
  alCambiar,
}: PropiedadesCampoMotivo) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={CLASES_ETIQUETA}>
        Motivo del pago
      </label>
      <p id={`${id}-explicacion`} className={CLASES_AYUDA}>
        {describirReferenciaMotivo(referencia)}
      </p>
      <textarea
        id={id}
        rows={2}
        required
        maxLength={MAXIMO_MOTIVO}
        disabled={deshabilitado}
        aria-required="true"
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-explicacion ${id}-ayuda${error ? ` ${id}-error` : ''}`}
        value={valor}
        onChange={function (evento) {
          alCambiar(evento.target.value);
        }}
        className={CLASES_CONTROL}
      />
      <p id={`${id}-ayuda`} className={`${CLASES_AYUDA} self-end`}>
        {`${valor.length}/${MAXIMO_MOTIVO}`}
      </p>
      {error && (
        <p id={`${id}-error`} className={CLASES_ERROR_CAMPO}>
          <CircleAlert size={TAMANO_ICONO.etiqueta} className="shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}
