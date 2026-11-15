import type { DetalleDevolucion } from '@almacenity/tipos';
import { useMutation } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { eliminarFotoDevolucion } from '../../api/ventas';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PELIGRO,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';

function minuscula(texto: string): string {
  return `${texto.charAt(0).toLowerCase()}${texto.slice(1)}`;
}

interface PropiedadesGaleria {
  devolucion: DetalleDevolucion;
  alEliminar?: (detalle: DetalleDevolucion) => void;
}

export function GaleriaFotosDevolucion({ devolucion, alEliminar }: PropiedadesGaleria) {
  const [confirmando, asignarConfirmando] = useState<number | null>(null);
  const mutacion = useMutation({
    mutationFn: function (fotoId: number) {
      return eliminarFotoDevolucion(devolucion.id, fotoId);
    },
    onSuccess: function (detalle) {
      asignarConfirmando(null);
      alEliminar?.(detalle);
    },
  });

  function abrir(fotoId: number) {
    mutacion.reset();
    asignarConfirmando(fotoId);
  }

  function cancelar() {
    asignarConfirmando(null);
    mutacion.reset();
  }

  function confirmar(fotoId: number) {
    if (mutacion.isPending) {
      return;
    }
    mutacion.mutate(fotoId);
  }

  if (devolucion.fotos.length === 0) {
    return <p className="text-cuerpo-pequeno text-texto-suave">Sin fotos</p>;
  }
  return (
    <ul aria-label="Fotos de la devolución" className="grid grid-cols-2 gap-3 md:grid-cols-3">
      {devolucion.fotos.map(function (foto, indice) {
        const descripcion = `Foto ${indice + 1} de la devolución #${devolucion.id}`;
        return (
          <li key={foto.id} aria-label={descripcion} className="flex flex-col gap-2">
            <a
              href={foto.url}
              target="_blank"
              rel="noreferrer"
              aria-label={`Abrir ${minuscula(descripcion)}`}
              className="block overflow-hidden rounded-md border border-borde bg-fondo"
            >
              <img
                src={foto.url}
                alt={descripcion}
                loading="lazy"
                className="aspect-square w-full object-cover"
              />
            </a>
            {alEliminar &&
              (confirmando === foto.id ? (
                <div
                  role="alertdialog"
                  aria-label={`¿Eliminar la ${minuscula(descripcion)}?`}
                  className="flex flex-col gap-2 rounded-sm bg-error-suave p-2 text-cuerpo-pequeno"
                >
                  <span className="text-error-texto">¿Eliminar esta foto?</span>
                  <ErroresApi error={mutacion.error} />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={mutacion.isPending}
                      onClick={function () {
                        confirmar(foto.id);
                      }}
                      className={CLASES_BOTON_PELIGRO}
                    >
                      {mutacion.isPending ? 'Eliminando…' : 'Confirmar'}
                    </button>
                    <button
                      type="button"
                      disabled={mutacion.isPending}
                      onClick={cancelar}
                      className={CLASES_BOTON_SECUNDARIO}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={mutacion.isPending}
                  onClick={function () {
                    abrir(foto.id);
                  }}
                  aria-label={`Eliminar ${minuscula(descripcion)}`}
                  className={`${CLASES_BOTON_SECUNDARIO} text-cuerpo-pequeno`}
                >
                  <Trash2 size={TAMANO_ICONO.etiqueta} aria-hidden="true" />
                  Eliminar foto
                </button>
              ))}
          </li>
        );
      })}
    </ul>
  );
}
