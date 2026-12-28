import { BotonTemaEsquina } from '../componentes/BotonTema';
import { Heading } from '@astryxdesign/core/Heading';
import { CircleCheck, MailCheck, TriangleAlert } from 'lucide-react';
import { useLayoutEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { Boton } from '../componentes/formulario/Boton';
import { verificarCorreoOperador } from '../api/plataforma';
import { ErroresApi } from '../componentes/formulario/ErroresApi';
import { TAMANO_ICONO } from '../componentes/iconos';
import { useTituloDocumento } from '../utilidades/useTituloDocumento';

type Resultado = 'verificado' | 'invalido' | null;

function leerToken(fragmento: string): string {
  return new URLSearchParams(fragmento.replace(/^#/, '')).get('token') ?? '';
}

export function PaginaVerificarCorreo() {
  useTituloDocumento('Verificar correo');
  const ubicacion = useLocation();
  const [token] = useState(function () {
    return leerToken(ubicacion.hash);
  });
  const [enviando, asignarEnviando] = useState(false);
  const [resultado, asignarResultado] = useState<Resultado>(null);
  const [error, asignarError] = useState<unknown>(null);

  useLayoutEffect(function () {
    if (window.location.hash) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
  }, []);

  async function verificar() {
    asignarError(null);
    asignarEnviando(true);
    try {
      const respuesta = await verificarCorreoOperador(token);
      asignarResultado(respuesta.verificado ? 'verificado' : 'invalido');
    } catch (motivo) {
      asignarError(motivo);
    } finally {
      asignarEnviando(false);
    }
  }

  let contenido;
  if (!token) {
    contenido = (
      <p className="text-cuerpo text-texto-suave">
        Abre el enlace completo que recibiste en tu correo.
      </p>
    );
  } else if (resultado === 'verificado') {
    contenido = (
      <p role="status" className="flex items-start gap-2 text-cuerpo text-exito-texto">
        <CircleCheck size={TAMANO_ICONO.control} className="mt-0.5 shrink-0" aria-hidden="true" />
        Tu correo quedó verificado. Ya puedes iniciar sesión en la plataforma.
      </p>
    );
  } else if (resultado === 'invalido') {
    contenido = (
      <p role="status" className="flex items-start gap-2 text-cuerpo text-advertencia-texto">
        <TriangleAlert size={TAMANO_ICONO.control} className="mt-0.5 shrink-0" aria-hidden="true" />
        El enlace no es válido o ya venció. Pide un enlace nuevo a quien administra la plataforma.
      </p>
    );
  } else {
    contenido = (
      <div className="flex flex-col gap-4">
        <p className="text-cuerpo text-texto-suave">
          Confirma que quieres verificar el correo de tu cuenta de operador.
        </p>
        <ErroresApi error={error} />
        <Boton
          disabled={enviando}
          onClick={function () {
            void verificar();
          }}
          variante="principal"
          icono={MailCheck}
        >
          {enviando ? 'Verificando…' : 'Verificar correo'}
        </Boton>
      </div>
    );
  }

  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-fondo px-4 py-16">
      <BotonTemaEsquina />
      <div className="flex w-full max-w-sm flex-col gap-4 rounded-lg border border-borde bg-superficie p-6">
        <img
          src="/logo-completo.webp"
          alt="Almacenity"
          width={120}
          height={96}
          className="mx-auto rounded-lg"
        />
        <Heading level={1} className="text-center">
          Verificar correo
        </Heading>
        {contenido}
      </div>
    </main>
  );
}
