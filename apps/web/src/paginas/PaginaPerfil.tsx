import { ETIQUETAS_ROL } from '../sesion/etiquetasRol';
import { useSesion } from '../sesion/useSesion';
import { useTituloDocumento } from '../utilidades/useTituloDocumento';

export function PaginaPerfil() {
  useTituloDocumento('Perfil');
  const { usuario } = useSesion();
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-titulo font-bold text-texto">Perfil</h1>
      <section
        aria-label="Datos de la cuenta"
        className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4 md:p-6"
      >
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-0.5">
            <dt className="text-cuerpo-pequeno text-texto-suave">Nombre</dt>
            <dd className="text-texto">{usuario?.nombre}</dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-cuerpo-pequeno text-texto-suave">Tipo de cuenta</dt>
            <dd className="text-texto">{usuario ? ETIQUETAS_ROL[usuario.rol] : ''}</dd>
          </div>
        </dl>
        <p className="text-cuerpo-pequeno text-texto-suave">
          Pronto podrás cambiar tu nombre, tu dirección y tu contraseña desde aquí.
        </p>
      </section>
    </div>
  );
}
