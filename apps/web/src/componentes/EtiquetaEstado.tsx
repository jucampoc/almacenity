interface PropiedadesEtiquetaEstado {
  activo: boolean;
}

export function EtiquetaEstado({ activo }: PropiedadesEtiquetaEstado) {
  return (
    <span
      className={
        activo
          ? 'inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800'
          : 'inline-flex rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-700'
      }
    >
      {activo ? 'Activo' : 'Inactivo'}
    </span>
  );
}
