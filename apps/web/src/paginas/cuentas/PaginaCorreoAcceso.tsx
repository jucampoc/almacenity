import { Heading } from '@astryxdesign/core/Heading';
import { useQuery } from '@tanstack/react-query';
import { admiteCorreosRecuperacion } from '@almacenity/tipos';
import { clavesSeguridad, obtenerPerfilPropio } from '../../api/seguridad';
import { MensajeError } from '../../componentes/MensajeError';
import { FormularioCorreo } from '../../componentes/cuentas/FormularioCorreo';
import { TarjetaCorreosRecuperacion } from '../../componentes/cuentas/TarjetaCorreosRecuperacion';
import { TarjetaGoogle } from '../../componentes/cuentas/TarjetaGoogle';
import { useSesion } from '../../sesion/useSesion';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

const CLASES_TARJETA =
  'flex min-w-0 flex-col gap-4 rounded-lg border border-borde bg-superficie p-4 md:p-6';

export function PaginaCorreoAcceso() {
  useTituloDocumento('Correo de acceso');
  const { usuario } = useSesion();
  const conRecuperacion = usuario !== null && admiteCorreosRecuperacion(usuario.clase);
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
    <div className="@container flex w-full max-w-6xl flex-col gap-4 md:gap-6">
      <Heading level={1}>Correo de acceso</Heading>
      <div className="grid grid-cols-1 items-start gap-4 md:gap-6 @3xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          {contenido}
          <TarjetaGoogle className={CLASES_TARJETA} />
        </div>
        {conRecuperacion && <TarjetaCorreosRecuperacion className={CLASES_TARJETA} />}
      </div>
    </div>
  );
}
