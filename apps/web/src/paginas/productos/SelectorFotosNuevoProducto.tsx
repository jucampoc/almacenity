import { useRef, type ChangeEvent } from 'react';
import {
  CLASES_BOTON_SECUNDARIO,
  CLASES_BOTON_TEXTO,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { MAXIMO_FOTOS, TIPOS_ACEPTADOS, type Subida } from './reglasFotos';

interface PropiedadesSelectorFotos {
  seleccionadas: Subida[];
  rechazos: string[];
  deshabilitado: boolean;
  alElegir: (archivos: File[]) => void;
  alQuitar: (clave: string) => void;
}

export function SelectorFotosNuevoProducto({
  seleccionadas,
  rechazos,
  deshabilitado,
  alElegir,
  alQuitar,
}: PropiedadesSelectorFotos) {
  const entradaArchivos = useRef<HTMLInputElement>(null);

  function alCambiar(evento: ChangeEvent<HTMLInputElement>) {
    const archivos = Array.from(evento.target.files ?? []);
    evento.target.value = '';
    if (archivos.length > 0) {
      alElegir(archivos);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className={CLASES_ETIQUETA}>Fotos (opcional)</span>
        <span className="text-cuerpo-pequeno text-texto-suave">
          {seleccionadas.length} de {MAXIMO_FOTOS} fotos
        </span>
      </div>
      <input
        ref={entradaArchivos}
        type="file"
        accept={TIPOS_ACEPTADOS}
        multiple
        aria-label="Elegir fotos"
        onChange={alCambiar}
        className="sr-only"
        tabIndex={-1}
      />
      <button
        type="button"
        disabled={deshabilitado || seleccionadas.length >= MAXIMO_FOTOS}
        onClick={function () {
          entradaArchivos.current?.click();
        }}
        className={`${CLASES_BOTON_SECUNDARIO} self-start`}
      >
        Agregar fotos
      </button>
      {rechazos.length > 0 && (
        <ul
          role="alert"
          className="rounded-md bg-advertencia-suave px-4 py-3 text-cuerpo-pequeno text-advertencia-texto"
        >
          {rechazos.map(function (mensaje) {
            return <li key={mensaje}>{mensaje}</li>;
          })}
        </ul>
      )}
      {seleccionadas.length > 0 && (
        <ul aria-label="Fotos seleccionadas" className="flex flex-col gap-1">
          {seleccionadas.map(function (foto) {
            return (
              <li key={foto.clave} className="flex items-center justify-between gap-3">
                <span className="truncate text-cuerpo-pequeno text-texto">{foto.nombre}</span>
                <button
                  type="button"
                  disabled={deshabilitado}
                  aria-label={`Quitar ${foto.nombre}`}
                  onClick={function () {
                    alQuitar(foto.clave);
                  }}
                  className={CLASES_BOTON_TEXTO}
                >
                  Quitar
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
