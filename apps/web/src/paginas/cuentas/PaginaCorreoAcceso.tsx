import { useQuery } from '@tanstack/react-query';
import { clavesSeguridad, obtenerPerfilPropio } from '../../api/seguridad';
import { MensajeError } from '../../componentes/MensajeError';
import { FormularioCorreo } from '../../componentes/cuentas/FormularioCorreo';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

const CLASES_TARJETA =
  'flex min-w-0 flex-col gap-4 rounded-lg border border-borde bg-superficie p-4 md:p-6';

export function PaginaCorreoAcceso() {
  useTituloDocumento('Correo de acceso');
  const consulta = useQuery({
    queryKey: clavesSeguridad.perfilPropio,
    queryFn: obtenerPerfilPropio,
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando tu cuenta…
      </p>
    );
  } else if (consulta.isError) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else {
    contenido = <FormularioCorreo perfil={consulta.data} className={CLASES_TARJETA} />;
  }

  return (
    <div className="flex w-full max-w-xl flex-col gap-4 md:gap-6">
      <h1 className="text-titulo font-bold text-texto">Correo de acceso</h1>
      {contenido}
    </div>
  );
}
