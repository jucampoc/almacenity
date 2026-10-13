import { Link } from 'react-router';

export function PaginaSinPermiso() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-titulo font-bold text-texto">Sin permiso</h1>
      <p className="text-texto-suave">Tu rol no tiene acceso a esta sección.</p>
      <Link to="/" className="font-semibold text-texto-primario underline">
        Volver al inicio
      </Link>
    </div>
  );
}
