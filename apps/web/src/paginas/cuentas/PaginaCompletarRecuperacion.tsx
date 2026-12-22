import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { completarRecuperacion } from '../../api/cuentas';
import {
  CamposContrasenaNueva,
  MENSAJE_CONFIRMACION_DISTINTA,
} from '../../componentes/cuentas/CamposContrasenaNueva';
import { EnlaceIncompleto } from '../../componentes/cuentas/EnlaceIncompleto';
import { MarcoPublico } from '../../componentes/cuentas/MarcoPublico';
import { useEnlaceCuenta } from '../../componentes/cuentas/useEnlaceCuenta';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';
import { RUTA_INICIO } from '../../rutas/navegacion';
import { RUTA_INICIAR_SESION } from '../../sesion/almacenamiento';
import { useSesion } from '../../sesion/useSesion';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

export function PaginaCompletarRecuperacion() {
  useTituloDocumento('Terminar la recuperación');
  const enlace = useEnlaceCuenta();
  const navegar = useNavigate();
  const { aplicarResultadoCentral } = useSesion();
  const [contrasena, asignarContrasena] = useState('');
  const [confirmacion, asignarConfirmacion] = useState('');
  const [errorConfirmacion, asignarErrorConfirmacion] = useState<string | undefined>();
  const [enviando, asignarEnviando] = useState(false);
  const [completado, asignarCompletado] = useState<string | null>(null);
  const [error, asignarError] = useState<unknown>(null);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!enlace) {
      return;
    }
    asignarError(null);
    if (contrasena !== confirmacion) {
      asignarErrorConfirmacion(MENSAJE_CONFIRMACION_DISTINTA);
      return;
    }
    asignarEnviando(true);
    try {
      const { codigoEmpresa, correoAcceso, mfa } = await completarRecuperacion({
        ...enlace,
        contrasena,
      });
      if (mfa) {
        await aplicarResultadoCentral({ codigoEmpresa, mfa });
        navegar(RUTA_INICIAR_SESION, { replace: true, state: { origen: RUTA_INICIO } });
        return;
      }
      asignarCompletado(correoAcceso);
    } catch (motivo) {
      asignarError(motivo);
      asignarContrasena('');
      asignarConfirmacion('');
    } finally {
      asignarEnviando(false);
    }
  }

  let contenido;
  if (!enlace) {
    contenido = <EnlaceIncompleto />;
  } else if (completado) {
    contenido = (
      <p role="status" className="text-cuerpo text-texto">
        Recuperaste tu cuenta y se cerraron todas las sesiones. Entra con{' '}
        <strong className="break-words">{completado}</strong> y la contraseña nueva. Si ya no
        controlas ese correo, cámbialo en «Correo de acceso» al entrar.
      </p>
    );
  } else {
    contenido = (
      <form
        className="flex flex-col gap-4"
        onSubmit={function (evento) {
          void enviar(evento);
        }}
      >
        <CamposContrasenaNueva
          contrasena={contrasena}
          confirmacion={confirmacion}
          errorConfirmacion={errorConfirmacion}
          alCambiarContrasena={asignarContrasena}
          alCambiarConfirmacion={function (valor) {
            asignarConfirmacion(valor);
            asignarErrorConfirmacion(undefined);
          }}
        />
        <ErroresApi error={error} />
        <button type="submit" disabled={enviando} className={CLASES_BOTON_PRINCIPAL}>
          {enviando ? 'Guardando…' : 'Guardar contraseña'}
        </button>
      </form>
    );
  }

  return <MarcoPublico titulo="Terminar la recuperación">{contenido}</MarcoPublico>;
}
