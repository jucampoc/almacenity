import { Avatar } from '@astryxdesign/core/Avatar';
import { Heading } from '@astryxdesign/core/Heading';
import { useQuery } from '@tanstack/react-query';
import { Navigate } from 'react-router';
import { admiteCorreosRecuperacion, requiereMfa } from '@almacenity/tipos';
import { clavesSeguridad, obtenerPerfilPropio } from '../../api/seguridad';
import { MensajeError } from '../../componentes/MensajeError';
import { FormularioContrasena } from '../../componentes/cuentas/FormularioContrasena';
import { FormularioCorreo } from '../../componentes/cuentas/FormularioCorreo';
import { SeguridadCuenta } from '../../componentes/cuentas/SeguridadCuenta';
import { SesionesPropias } from '../../componentes/cuentas/SesionesPropias';
import { TarjetaCorreosRecuperacion } from '../../componentes/cuentas/TarjetaCorreosRecuperacion';
import { TarjetaGoogle } from '../../componentes/cuentas/TarjetaGoogle';
import { RUTA_INICIO, RUTA_PERFIL } from '../../rutas/navegacion';
import { nombreDelRol } from '../../sesion/etiquetasRol';
import { useSesion } from '../../sesion/useSesion';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

const CLASES_TARJETA =
  'flex min-w-0 flex-col gap-4 rounded-lg border border-borde bg-superficie p-4 md:p-6';
const CLASES_COLUMNA = 'flex min-w-0 flex-col gap-4 md:gap-6';
const CLASES_SECCION = 'flex min-w-0 flex-col gap-4 border-t border-borde pt-6';

function CorreoPropio() {
  const consulta = useQuery({
    queryKey: clavesSeguridad.perfilPropio,
    queryFn: obtenerPerfilPropio,
  });
  if (consulta.isPending) {
    return (
      <p role="status" className="text-texto-suave">
        Cargando tu cuenta…
      </p>
    );
  }
  if (consulta.isError) {
    return (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  }
  return <FormularioCorreo perfil={consulta.data} className={CLASES_TARJETA} />;
}

export function PaginaMiCuenta() {
  useTituloDocumento('Mi cuenta');
  const { usuario } = useSesion();
  if (!usuario) {
    return null;
  }
  if (usuario.clase === 'cliente') {
    return <Navigate to={RUTA_PERFIL} replace />;
  }
  return (
    <div className="@container flex w-full max-w-6xl flex-col gap-6">
      <header className="flex min-w-0 items-center gap-4">
        <span aria-hidden="true" className="shrink-0">
          <Avatar name={usuario.nombre} size="lg" />
        </span>
        <div className="min-w-0">
          <Heading level={1}>Mi cuenta</Heading>
          <p className="text-cuerpo break-words text-texto-suave">
            {usuario.nombre} · {nombreDelRol(usuario)}
          </p>
        </div>
      </header>
      <div className="grid grid-cols-1 items-start gap-4 md:gap-6 @3xl:grid-cols-2">
        <div className={CLASES_COLUMNA}>
          <CorreoPropio />
          <TarjetaGoogle className={CLASES_TARJETA} />
        </div>
        <div className={CLASES_COLUMNA}>
          <FormularioContrasena origen={RUTA_INICIO} className={CLASES_TARJETA} />
          {admiteCorreosRecuperacion(usuario.clase) && (
            <TarjetaCorreosRecuperacion className={CLASES_TARJETA} />
          )}
        </div>
      </div>
      {requiereMfa(usuario.clase, usuario.permisos) && (
        <section aria-labelledby="titulo-seguridad" className={CLASES_SECCION}>
          <div className="flex flex-col gap-1">
            <Heading level={2} id="titulo-seguridad" className="text-subtitulo">
              Seguridad de la cuenta
            </Heading>
            <p className="text-cuerpo text-texto-suave">
              Tu cuenta usa verificación en dos pasos. Ten al menos un factor de respaldo. Cada
              cambio cierra tus otras sesiones.
            </p>
          </div>
          <SeguridadCuenta />
        </section>
      )}
      <section aria-labelledby="titulo-sesiones" className={CLASES_SECCION}>
        <div className="flex flex-col gap-1">
          <Heading level={2} id="titulo-sesiones" className="text-subtitulo">
            Mis sesiones
          </Heading>
          <p className="text-cuerpo text-texto-suave">
            Dispositivos donde tu cuenta está abierta en esta empresa. Cada sesión se cierra sola
            tras 60 minutos sin uso o 12 horas.
          </p>
        </div>
        <SesionesPropias />
      </section>
    </div>
  );
}
