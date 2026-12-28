import { useRef, type ChangeEvent } from 'react';
import { Aviso } from '../../componentes/Aviso';
import { Boton } from '../../componentes/formulario/Boton';
import { CLASES_ETIQUETA } from '../../componentes/formulario/estilos';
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
      <Boton
        disabled={deshabilitado || seleccionadas.length >= MAXIMO_FOTOS}
        onClick={function () {
          entradaArchivos.current?.click();
        }}
        variante="secundario"
        className="self-start"
      >
        Agregar fotos
      </Boton>
      {rechazos.length > 0 && (
        <Aviso role="alert" variante="advertencia">
          {rechazos.map(function (mensaje) {
            return <li key={mensaje}>{mensaje}</li>;
          })}
        </Aviso>
      )}
      {seleccionadas.length > 0 && (
        <ul aria-label="Fotos seleccionadas" className="flex flex-col gap-1">
          {seleccionadas.map(function (foto) {
            return (
              <li key={foto.clave} className="flex items-center justify-between gap-3">
                <span className="truncate text-cuerpo-pequeno text-texto">{foto.nombre}</span>
                <Boton
                  disabled={deshabilitado}
                  aria-label={`Quitar ${foto.nombre}`}
                  onClick={function () {
                    alQuitar(foto.clave);
                  }}
                  variante="texto"
                >
                  Quitar
                </Boton>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
