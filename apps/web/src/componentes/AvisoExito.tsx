interface PropiedadesAvisoExito {
  mensaje: string;
}

export function AvisoExito({ mensaje }: PropiedadesAvisoExito) {
  return (
    <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
      {mensaje}
    </p>
  );
}
