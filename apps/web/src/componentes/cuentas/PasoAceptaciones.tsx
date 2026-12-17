import { useState, type FormEvent } from 'react';
import type { AceptacionesAcceso, TextoLegal } from '@almacenity/tipos';
import { AceptacionesLegales } from '../../paginas/compra/textosLegales';
import { aceptacionesDe, MENSAJE_ACEPTACIONES_PENDIENTES } from '../../sesion/aceptaciones';
import { ErroresApi } from '../formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL, CLASES_BOTON_TEXTO } from '../formulario/estilos';

interface PropiedadesPasoAceptaciones {
  textos: TextoLegal[];
  enviando?: boolean;
  error?: unknown;
  alAceptar: (aceptaciones: AceptacionesAcceso) => void;
  alCancelar?: () => void;
}

export function PasoAceptaciones({
  textos,
  enviando = false,
  error = null,
  alAceptar,
  alCancelar,
}: PropiedadesPasoAceptaciones) {
  const [aceptados, asignarAceptados] = useState<Record<string, boolean>>({});
  const todosAceptados = textos.every(function (texto) {
    return aceptados[texto.finalidad] === true;
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (todosAceptados) {
      alAceptar(aceptacionesDe(textos));
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={enviar}>
      <p className="text-cuerpo text-texto">{MENSAJE_ACEPTACIONES_PENDIENTES}</p>
      <AceptacionesLegales textos={textos} aceptados={aceptados} alCambiar={asignarAceptados} />
      <ErroresApi error={error} />
      <button
        type="submit"
        disabled={enviando || !todosAceptados}
        className={CLASES_BOTON_PRINCIPAL}
      >
        {enviando ? 'Ingresando…' : 'Aceptar y continuar'}
      </button>
      {alCancelar && (
        <button
          type="button"
          disabled={enviando}
          onClick={alCancelar}
          className={`${CLASES_BOTON_TEXTO} self-center`}
        >
          Volver a iniciar sesión
        </button>
      )}
    </form>
  );
}
