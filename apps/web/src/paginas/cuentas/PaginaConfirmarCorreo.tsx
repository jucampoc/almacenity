import { MailCheck } from 'lucide-react';
import { useState } from 'react';
import { confirmarCambioCorreo } from '../../api/cuentas';
import { EnlaceIncompleto } from '../../componentes/cuentas/EnlaceIncompleto';
import { MarcoPublico } from '../../componentes/cuentas/MarcoPublico';
import { useEnlaceCuenta } from '../../componentes/cuentas/useEnlaceCuenta';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

export function PaginaConfirmarCorreo() {
  useTituloDocumento('Confirmar correo nuevo');
  const enlace = useEnlaceCuenta();
  const [enviando, asignarEnviando] = useState(false);
  const [mensaje, asignarMensaje] = useState<string | null>(null);
  const [error, asignarError] = useState<unknown>(null);

  async function confirmar() {
    if (!enlace) {
      return;
    }
    asignarError(null);
    asignarEnviando(true);
    try {
      asignarMensaje((await confirmarCambioCorreo(enlace)).mensaje);
    } catch (motivo) {
      asignarError(motivo);
    } finally {
      asignarEnviando(false);
    }
  }

  let contenido;
  if (!enlace) {
    contenido = <EnlaceIncompleto />;
  } else if (mensaje) {
    contenido = (
      <p role="status" className="text-cuerpo text-texto">
        {mensaje}
      </p>
    );
  } else {
    contenido = (
      <div className="flex flex-col gap-4">
        <p className="text-cuerpo text-texto-suave">
          Confirma que este es tu correo nuevo. Hasta que lo confirmes, tu correo de acceso sigue
          siendo el anterior.
        </p>
        <ErroresApi error={error} />
        <button
          type="button"
          disabled={enviando}
          onClick={function () {
            void confirmar();
          }}
          className={CLASES_BOTON_PRINCIPAL}
        >
          <MailCheck size={TAMANO_ICONO.control} aria-hidden="true" />
          {enviando ? 'Confirmando…' : 'Confirmar correo nuevo'}
        </button>
      </div>
    );
  }

  return <MarcoPublico titulo="Confirmar correo nuevo">{contenido}</MarcoPublico>;
}
