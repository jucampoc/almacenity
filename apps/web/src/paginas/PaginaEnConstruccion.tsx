interface PropiedadesPaginaEnConstruccion {
  titulo: string;
}

export function PaginaEnConstruccion({ titulo }: PropiedadesPaginaEnConstruccion) {
  return <h1 className="text-2xl font-bold text-slate-800">{titulo}: en construcción</h1>;
}
