import { useSesion } from './sesion/useSesion';

export function PaginaProvisional() {
  const { usuario, cargando } = useSesion();
  let texto = 'Sin sesión';
  if (cargando) {
    texto = 'Cargando…';
  } else if (usuario) {
    texto = usuario.nombre;
  }
  return <p className="p-4 text-lg">{texto}</p>;
}
