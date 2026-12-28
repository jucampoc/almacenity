import type { PaginaBienvenidaEditable } from '@almacenity/tipos';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ImageUp, Trash2 } from 'lucide-react';
import { useRef, type ChangeEvent } from 'react';
import { clavesEnlaces, quitarLogoBienvenida, subirLogoBienvenida } from '../../api/enlaces';
import { Boton } from '../formulario/Boton';
import { ErroresApi } from '../formulario/ErroresApi';

const TIPOS_DE_LOGO = 'image/jpeg,image/png,image/webp';

export function LogoBienvenida({ nombre, logoUrl }: { nombre: string; logoUrl: string | null }) {
  const clienteConsultas = useQueryClient();
  const entrada = useRef<HTMLInputElement>(null);
  const cambio = useMutation({
    mutationFn: function (archivo: File | null) {
      return archivo ? subirLogoBienvenida(archivo) : quitarLogoBienvenida();
    },
    onSuccess: function (pagina: PaginaBienvenidaEditable) {
      clienteConsultas.setQueryData(clavesEnlaces.bienvenida, pagina);
    },
  });

  function alElegir(evento: ChangeEvent<HTMLInputElement>) {
    const archivo = evento.target.files?.[0];
    evento.target.value = '';
    if (archivo) {
      cambio.mutate(archivo);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-4">
        {logoUrl && (
          <img
            src={logoUrl}
            alt={`Logo actual de ${nombre}`}
            className="size-20 rounded-md border border-borde bg-blanco object-contain p-1"
          />
        )}
        <input
          ref={entrada}
          type="file"
          accept={TIPOS_DE_LOGO}
          aria-label="Elegir el logo"
          onChange={alElegir}
          className="sr-only"
          tabIndex={-1}
        />
        <div className="flex flex-wrap gap-2">
          <Boton
            icono={ImageUp}
            disabled={cambio.isPending}
            onClick={function () {
              entrada.current?.click();
            }}
          >
            {logoUrl ? 'Cambiar logo' : 'Subir logo'}
          </Boton>
          {logoUrl && (
            <Boton
              icono={Trash2}
              variante="texto"
              disabled={cambio.isPending}
              onClick={function () {
                cambio.mutate(null);
              }}
            >
              Quitar logo
            </Boton>
          )}
        </div>
      </div>
      <p role="status" className="text-cuerpo-pequeno text-texto-suave">
        {cambio.isPending
          ? 'Guardando el logo…'
          : 'JPG, PNG o WebP de máximo 10 MB. Se publica en cuanto lo subes o lo quitas.'}
      </p>
      <ErroresApi error={cambio.error} />
    </div>
  );
}
