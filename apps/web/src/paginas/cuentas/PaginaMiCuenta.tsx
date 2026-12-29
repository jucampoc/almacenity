import { Avatar } from '@astryxdesign/core/Avatar';
import { Heading } from '@astryxdesign/core/Heading';
import { useQuery } from '@tanstack/react-query';
import { AtSign } from 'lucide-react';
import { Navigate } from 'react-router';
import {
  HORAS_ESPERA_CORREO_RECUPERACION,
  admiteCorreosRecuperacion,
  requiereMfa,
  type PerfilPropio,
} from '@almacenity/tipos';
import { clavesSeguridad, obtenerPerfilPropio } from '../../api/seguridad';
import { MensajeError } from '../../componentes/MensajeError';
import { CorreosRecuperacion } from '../../componentes/cuentas/CorreosRecuperacion';
import { FilaCuenta, TarjetaFilas } from '../../componentes/cuentas/FilaCuenta';
import { FilaContrasena } from '../../componentes/cuentas/FormularioContrasena';
import { FilaCorreo } from '../../componentes/cuentas/FormularioCorreo';
import { SeccionCuenta } from '../../componentes/cuentas/SeccionCuenta';
import { SeguridadCuenta } from '../../componentes/cuentas/SeguridadCuenta';
import { SesionesPropias } from '../../componentes/cuentas/SesionesPropias';
import { FilaGoogle } from '../../componentes/cuentas/TarjetaGoogle';
import { RUTA_INICIO, RUTA_PERFIL } from '../../rutas/navegacion';
import { nombreDelRol } from '../../sesion/etiquetasRol';
import { useSesion } from '../../sesion/useSesion';
import { usuarioDeEmpresa } from '../../sesion/usuarioDeEmpresa';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

function FilaUsuario({ perfil }: { perfil: PerfilPropio }) {
  if (!perfil.identificadorEmpresa) {
    return null;
  }
  return (
    <FilaCuenta
      titulo="Usuario"
      icono={AtSign}
      detalle={
        perfil.nombreUsuario
          ? usuarioDeEmpresa(perfil.nombreUsuario, perfil.identificadorEmpresa)
          : 'Esta cuenta no tiene nombre de usuario. Entra con tu correo desde «Iniciar sesión» en la tienda de tu empresa.'
      }
    />
  );
}

function DatosDeAcceso() {
  const consulta = useQuery({
    queryKey: clavesSeguridad.perfilPropio,
    queryFn: obtenerPerfilPropio,
  });
  if (consulta.isPending) {
    return (
      <p role="status" className="p-4 text-texto-suave">
        Cargando tu cuenta…
      </p>
    );
  }
  if (consulta.isError) {
    return (
      <div className="p-4">
        <MensajeError
          error={consulta.error}
          alReintentar={function () {
            void consulta.refetch();
          }}
        />
      </div>
    );
  }
  return (
    <>
      <FilaUsuario perfil={consulta.data} />
      <FilaCorreo perfil={consulta.data} />
    </>
  );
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
    <div className="@container flex w-full max-w-6xl flex-col gap-8">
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
      <SeccionCuenta
        titulo="Inicio de sesión"
        descripcion="Los datos con los que entras a Almacenity."
      >
        <TarjetaFilas>
          <DatosDeAcceso />
          <FilaContrasena origen={RUTA_INICIO} />
          <FilaGoogle />
        </TarjetaFilas>
      </SeccionCuenta>
      {requiereMfa(usuario.clase, usuario.permisos) && (
        <SeccionCuenta
          titulo="Seguridad de la cuenta"
          descripcion="Tu cuenta usa verificación en dos pasos. Ten al menos un factor de respaldo. Cada cambio cierra tus otras sesiones."
        >
          <SeguridadCuenta />
        </SeccionCuenta>
      )}
      {admiteCorreosRecuperacion(usuario.clase) && (
        <SeccionCuenta
          titulo="Correos de recuperación"
          descripcion={`Registra dos correos tuyos, distintos del de acceso. Cada uno podrá usarse ${HORAS_ESPERA_CORREO_RECUPERACION} horas después de verificarlo. También te avisaremos allí de los cambios de seguridad de tu cuenta.`}
        >
          <CorreosRecuperacion />
        </SeccionCuenta>
      )}
      <SeccionCuenta
        titulo="Mis sesiones"
        descripcion="Dispositivos donde tu cuenta está abierta en esta empresa. Cada sesión se cierra sola tras 60 minutos sin uso o 12 horas."
      >
        <SesionesPropias />
      </SeccionCuenta>
    </div>
  );
}
