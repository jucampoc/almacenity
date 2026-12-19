import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { solicitarRestablecimiento } from '../../api/cuentas';
import { MarcoPublico } from '../../componentes/cuentas/MarcoPublico';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';
import { RUTA_RECUPERAR_CUENTA } from '../../rutas/navegacion';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

export function PaginaOlvideContrasena() {
  useTituloDocumento('Olvidé mi contraseña');
  const [codigoEmpresa, asignarCodigoEmpresa] = useState('');
  const [correo, asignarCorreo] = useState('');
  const [enviando, asignarEnviando] = useState(false);
  const [mensaje, asignarMensaje] = useState<string | null>(null);
  const [error, asignarError] = useState<unknown>(null);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarError(null);
    asignarEnviando(true);
    try {
      const respuesta = await solicitarRestablecimiento({
        codigoEmpresa: codigoEmpresa.trim(),
        correo: correo.trim(),
      });
      asignarMensaje(respuesta.mensaje);
    } catch (motivo) {
      asignarError(motivo);
    } finally {
      asignarEnviando(false);
    }
  }

  return (
    <MarcoPublico
      titulo="Olvidé mi contraseña"
      descripcion="Te enviaremos un enlace al correo verificado de tu cuenta para que elijas una contraseña nueva."
    >
      {mensaje ? (
        <p role="status" className="text-cuerpo text-texto">
          {mensaje}
        </p>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={function (evento) {
            void enviar(evento);
          }}
        >
          <CampoTexto
            id="codigo-empresa"
            etiqueta="Código de empresa"
            name="codigoEmpresa"
            autoComplete="organization"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={60}
            value={codigoEmpresa}
            onChange={function (evento) {
              asignarCodigoEmpresa(evento.target.value);
            }}
          />
          <CampoTexto
            id="correo"
            etiqueta="Correo"
            name="correo"
            type="email"
            autoComplete="username"
            required
            maxLength={150}
            value={correo}
            onChange={function (evento) {
              asignarCorreo(evento.target.value);
            }}
          />
          <ErroresApi error={error} />
          <button type="submit" disabled={enviando} className={CLASES_BOTON_PRINCIPAL}>
            {enviando ? 'Enviando…' : 'Enviar enlace'}
          </button>
        </form>
      )}
      <Link
        to={RUTA_RECUPERAR_CUENTA}
        className="flex min-h-12 items-center justify-center text-center text-cuerpo font-semibold text-texto-primario underline"
      >
        Trabajo en la empresa y no puedo usar ese correo o mi verificación en dos pasos
      </Link>
    </MarcoPublico>
  );
}
