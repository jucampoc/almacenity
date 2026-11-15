import type { DetalleDevolucion } from '@almacenity/tipos';
import { useMutation } from '@tanstack/react-query';
import { ImagePlus } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { subirFotoDevolucion } from '../../api/ventas';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_AYUDA, CLASES_BOTON_SECUNDARIO } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { clasificarArchivos, MAXIMO_FOTOS, TIPOS_ACEPTADOS } from '../productos/reglasFotos';

interface PropiedadesAdjuntarFoto {
  devolucion: DetalleDevolucion;
  alSubir: (detalle: DetalleDevolucion) => void;
}

export function AdjuntarFotoDevolucion({ devolucion, alSubir }: PropiedadesAdjuntarFoto) {
  const entrada = useRef<HTMLInputElement>(null);
  const [rechazo, asignarRechazo] = useState('');
  const mutacion = useMutation({
    mutationFn: function (archivo: File) {
      return subirFotoDevolucion(devolucion.id, archivo);
    },
    onSuccess: alSubir,
  });
  const cupoAgotado = devolucion.fotos.length >= MAXIMO_FOTOS;

  function alElegir(evento: ChangeEvent<HTMLInputElement>) {
    const archivos = Array.from(evento.target.files ?? []);
    evento.target.value = '';
    if (archivos.length === 0 || mutacion.isPending) {
      return;
    }
    mutacion.reset();
    const { aceptados, rechazos } = clasificarArchivos(archivos.slice(0, 1), 1);
    if (rechazos.length > 0) {
      asignarRechazo(rechazos[0]);
      return;
    }
    asignarRechazo('');
    mutacion.mutate(aceptados[0]);
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={entrada}
        type="file"
        accept={TIPOS_ACEPTADOS}
        aria-label="Elegir foto de la devolución"
        onChange={alElegir}
        className="sr-only"
        tabIndex={-1}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={cupoAgotado || mutacion.isPending}
          onClick={function () {
            entrada.current?.click();
          }}
          className={CLASES_BOTON_SECUNDARIO}
        >
          <ImagePlus size={TAMANO_ICONO.control} aria-hidden="true" />
          {mutacion.isPending ? 'Subiendo foto…' : 'Adjuntar foto'}
        </button>
        <span className={CLASES_AYUDA}>
          {cupoAgotado
            ? `Ya tiene el máximo de ${MAXIMO_FOTOS} fotos`
            : 'JPEG, PNG o WebP de hasta 10 MB'}
        </span>
      </div>
      {rechazo && (
        <p
          role="alert"
          className="rounded-md bg-advertencia-suave px-4 py-3 text-cuerpo-pequeno text-advertencia-texto"
        >
          {rechazo}
        </p>
      )}
      <ErroresApi error={mutacion.error} />
    </div>
  );
}
