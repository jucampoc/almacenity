import { useState, type FormEvent } from 'react';
import type { AceptacionesAcceso, TextoLegal } from '@almacenity/tipos';
import { Boton } from '../formulario/Boton';
import { AceptacionesLegales } from '../../paginas/compra/textosLegales';
import { aceptacionesDe, MENSAJE_ACEPTACIONES_PENDIENTES } from '../../sesion/aceptaciones';
import { ErroresApi } from '../formulario/ErroresApi';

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
      <Boton type="submit" disabled={enviando || !todosAceptados} variante="principal">
        {enviando ? 'Ingresando…' : 'Aceptar y continuar'}
      </Boton>
      {alCancelar && (
        <Boton disabled={enviando} onClick={alCancelar} variante="texto" className="self-center">
          Volver a iniciar sesión
        </Boton>
      )}
    </form>
  );
}
