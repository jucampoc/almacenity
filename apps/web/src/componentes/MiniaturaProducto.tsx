import type { FotoPrincipal } from '@almacenity/tipos';
import { ImageOff } from 'lucide-react';
import { TAMANO_ICONO } from './iconos';

interface PropiedadesMiniaturaProducto {
  foto: FotoPrincipal | null;
  nombre: string;
  tamano: 'pequena' | 'mediana' | 'grande';
}

const CLASES_TAMANO = {
  pequena: 'h-10 w-10',
  mediana: 'h-16 w-16',
  grande: 'h-20 w-20',
};

const TAMANO_ICONO_VACIO = {
  pequena: TAMANO_ICONO.etiqueta,
  mediana: TAMANO_ICONO.control,
  grande: TAMANO_ICONO.nav,
};

export function MiniaturaProducto({ foto, nombre, tamano }: PropiedadesMiniaturaProducto) {
  const clases = `${CLASES_TAMANO[tamano]} shrink-0 rounded-sm border border-borde bg-fondo`;
  if (!foto) {
    return (
      <div
        role="img"
        aria-label={`${nombre} sin foto`}
        className={`${clases} flex items-center justify-center text-texto-suave`}
      >
        <ImageOff size={TAMANO_ICONO_VACIO[tamano]} aria-hidden="true" />
      </div>
    );
  }
  return (
    <img src={foto.urlMiniatura} alt={nombre} loading="lazy" className={`${clases} object-cover`} />
  );
}
