interface PropiedadesEstadoVacio {
  mensaje: string;
}

export function EstadoVacio({ mensaje }: PropiedadesEstadoVacio) {
  return (
    <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-slate-500">
      {mensaje}
    </p>
  );
}
