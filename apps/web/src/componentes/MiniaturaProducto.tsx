import type { FotoPrincipal } from '@almacenity/tipos';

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

export function MiniaturaProducto({ foto, nombre, tamano }: PropiedadesMiniaturaProducto) {
  const clases = `${CLASES_TAMANO[tamano]} shrink-0 rounded-lg`;
  if (!foto) {
    return (
      <div role="img" aria-label={`${nombre} sin foto`} className={`${clases} bg-slate-200`} />
    );
  }
  return (
    <img
      src={foto.urlMiniatura}
      alt={nombre}
      loading="lazy"
      className={`${clases} bg-slate-100 object-cover`}
    />
  );
}
