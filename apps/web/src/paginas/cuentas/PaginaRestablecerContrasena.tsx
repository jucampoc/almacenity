import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Boton } from '../../componentes/formulario/Boton';
import { completarRestablecimiento } from '../../api/cuentas';
import {
  CamposContrasenaNueva,
  MENSAJE_CONFIRMACION_DISTINTA,
} from '../../componentes/cuentas/CamposContrasenaNueva';
import { EnlaceIncompleto } from '../../componentes/cuentas/EnlaceIncompleto';
import { MarcoPublico } from '../../componentes/cuentas/MarcoPublico';
import { useEnlaceCuenta } from '../../componentes/cuentas/useEnlaceCuenta';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { RUTA_INICIO } from '../../rutas/navegacion';
import { RUTA_INICIAR_SESION } from '../../sesion/almacenamiento';
import { useSesion } from '../../sesion/useSesion';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

export function PaginaRestablecerContrasena() {
  useTituloDocumento('Elegir contraseña nueva');
  const enlace = useEnlaceCuenta();
  const navegar = useNavigate();
  const { aplicarResultadoCentral } = useSesion();
  const [contrasena, asignarContrasena] = useState('');
  const [confirmacion, asignarConfirmacion] = useState('');
  const [errorConfirmacion, asignarErrorConfirmacion] = useState<string | undefined>();
  const [enviando, asignarEnviando] = useState(false);
  const [completado, asignarCompletado] = useState(false);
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
      const { codigoEmpresa, mfa } = await completarRestablecimiento({ ...enlace, contrasena });
      if (mfa) {
        await aplicarResultadoCentral({ codigoEmpresa, mfa });
        navegar(RUTA_INICIAR_SESION, { replace: true, state: { origen: RUTA_INICIO } });
        return;
      }
      asignarCompletado(true);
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
        Tu contraseña cambió y se cerraron tus sesiones abiertas. Entra con tu correo y la
        contraseña nueva.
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
        <Boton type="submit" disabled={enviando} variante="principal">
          {enviando ? 'Guardando…' : 'Guardar contraseña'}
        </Boton>
      </form>
    );
  }

  return (
    <MarcoPublico titulo="Elegir contraseña nueva" codigoEmpresa={enlace?.codigoEmpresa}>
      {contenido}
    </MarcoPublico>
  );
}
