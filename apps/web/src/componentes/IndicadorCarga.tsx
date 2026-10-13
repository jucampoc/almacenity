export function IndicadorCarga() {
  return (
    <div
      role="status"
      className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-fondo"
    >
      <img src="/icono.png" alt="" width={72} height={72} className="rounded-lg" />
      <span className="text-cuerpo text-texto-suave">Cargando…</span>
    </div>
  );
}
