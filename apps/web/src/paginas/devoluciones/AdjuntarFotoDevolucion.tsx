import type { DetalleDevolucion } from '@almacenity/tipos';
import { useMutation } from '@tanstack/react-query';
import { ImagePlus } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { Aviso } from '../../componentes/Aviso';
import { Boton } from '../../componentes/formulario/Boton';
import { subirFotoDevolucion } from '../../api/ventas';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_AYUDA } from '../../componentes/formulario/estilos';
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
        <Boton
          disabled={cupoAgotado || mutacion.isPending}
          onClick={function () {
            entrada.current?.click();
          }}
          variante="secundario"
          icono={ImagePlus}
        >
          {mutacion.isPending ? 'Subiendo foto…' : 'Adjuntar foto'}
        </Boton>
        <span className={CLASES_AYUDA}>
          {cupoAgotado
            ? `Ya tiene el máximo de ${MAXIMO_FOTOS} fotos`
            : 'JPEG, PNG o WebP de hasta 10 MB'}
        </span>
      </div>
      {rechazo && (
        <Aviso role="alert" variante="advertencia">
          {rechazo}
        </Aviso>
      )}
      <ErroresApi error={mutacion.error} />
    </div>
  );
}
