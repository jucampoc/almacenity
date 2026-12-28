import { Heading } from '@astryxdesign/core/Heading';
import { LockKeyhole } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router';
import { Boton } from '../formulario/Boton';
import { cambiarContrasenaPropia } from '../../api/seguridad';
import { AVISO_CONTRASENA_CAMBIADA, type EstadoInicioSesion } from '../../rutas/navegacion';
import { RUTA_INICIAR_SESION } from '../../sesion/almacenamiento';
import { useSesion } from '../../sesion/useSesion';
import { CampoTexto } from '../formulario/CampoTexto';
import { ErroresApi } from '../formulario/ErroresApi';
import { FilaCuenta } from './FilaCuenta';

const MENSAJE_CONTRASENAS_DISTINTAS = 'La confirmación no coincide con la contraseña nueva';
const CLASES_ACCIONES = 'mt-auto flex flex-col gap-3 sm:flex-row sm:items-center';

function Campos({ origen, alCancelar }: { origen: string; alCancelar?: () => void }) {
  const navegar = useNavigate();
  const { cerrarSesion } = useSesion();
  const [actual, asignarActual] = useState('');
  const [nueva, asignarNueva] = useState('');
  const [confirmacion, asignarConfirmacion] = useState('');
  const [errorConfirmacion, asignarErrorConfirmacion] = useState('');
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);

  function limpiarEstado() {
    asignarError(null);
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    limpiarEstado();
    if (nueva !== confirmacion) {
      asignarErrorConfirmacion(MENSAJE_CONTRASENAS_DISTINTAS);
      return;
    }
    asignarErrorConfirmacion('');
    asignarEnviando(true);
    try {
      await cambiarContrasenaPropia({ contrasenaActual: actual, contrasenaNueva: nueva });
    } catch (motivo) {
      asignarError(motivo);
      asignarEnviando(false);
      return;
    }
    const estado: EstadoInicioSesion = { origen, aviso: AVISO_CONTRASENA_CAMBIADA };
    flushSync(cerrarSesion);
    navegar(RUTA_INICIAR_SESION, { replace: true, state: estado });
  }

  return (
    <form
      onSubmit={function (evento) {
        void enviar(evento);
      }}
      aria-label="Cambiar contraseña"
      className="flex flex-1 flex-col gap-4"
    >
      <p className="text-cuerpo text-texto">
        Al cambiarla desvincularemos Google, si lo tienes vinculado, y cerraremos tus demás sesiones
        y también esta. Después entrarás con la contraseña nueva y podrás vincular Google otra vez.
      </p>
      <fieldset disabled={enviando} className="flex flex-col gap-4">
        <CampoTexto
          id="contrasena-actual"
          etiqueta="Contraseña actual"
          type="password"
          autoComplete="current-password"
          required
          value={actual}
          onChange={function (evento) {
            asignarActual(evento.target.value);
            limpiarEstado();
          }}
        />
        <CampoTexto
          id="contrasena-nueva"
          etiqueta="Contraseña nueva"
          ayuda="Entre 8 y 72 caracteres."
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={72}
          value={nueva}
          onChange={function (evento) {
            asignarNueva(evento.target.value);
            asignarErrorConfirmacion('');
            limpiarEstado();
          }}
        />
        <CampoTexto
          id="contrasena-confirmacion"
          etiqueta="Confirma la contraseña nueva"
          type="password"
          autoComplete="new-password"
          required
          maxLength={72}
          error={errorConfirmacion}
          value={confirmacion}
          onChange={function (evento) {
            asignarConfirmacion(evento.target.value);
            asignarErrorConfirmacion('');
            limpiarEstado();
          }}
        />
      </fieldset>
      <ErroresApi error={error} />
      <div className={CLASES_ACCIONES}>
        <Boton type="submit" disabled={enviando} variante="principal">
          {enviando ? 'Cambiando…' : 'Cambiar contraseña'}
        </Boton>
        {alCancelar && (
          <Boton disabled={enviando} variante="texto" onClick={alCancelar}>
            Cancelar
          </Boton>
        )}
      </div>
    </form>
  );
}

export function FormularioContrasena({ origen, className }: { origen: string; className: string }) {
  return (
    <section aria-labelledby="titulo-contrasena" className={className}>
      <Heading level={2} id="titulo-contrasena" className="text-cuerpo-destacado font-semibold">
        Cambiar contraseña
      </Heading>
      <Campos origen={origen} />
    </section>
  );
}

export function FilaContrasena({ origen }: { origen: string }) {
  const [abierta, asignarAbierta] = useState(false);
  return (
    <FilaCuenta
      titulo="Contraseña"
      icono={LockKeyhole}
      detalle="Cámbiala si crees que otra persona la conoce."
      acciones={
        !abierta && (
          <Boton
            aria-label="Cambiar la contraseña"
            onClick={function () {
              asignarAbierta(true);
            }}
          >
            Cambiar
          </Boton>
        )
      }
    >
      {abierta && (
        <Campos
          origen={origen}
          alCancelar={function () {
            asignarAbierta(false);
          }}
        />
      )}
    </FilaCuenta>
  );
}
