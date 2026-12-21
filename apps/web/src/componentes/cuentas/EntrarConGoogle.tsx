import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  clavesGoogle,
  consultarDisponibilidadGoogle,
  iniciarEntradaGoogle,
  iniciarRegistroGoogle,
} from '../../api/google';
import { ErrorApi } from '../../api/cliente';
import { irAGoogle } from '../../sesion/intentoGoogle';
import { ErroresApi } from '../formulario/ErroresApi';
import { CLASES_BOTON_SECUNDARIO } from '../formulario/estilos';

export const MENSAJE_FALTA_CODIGO = 'Escribe primero tu usuario como usuario@empresa.';

interface PropiedadesEntrarConGoogle {
  codigoEmpresa: string;
  origen: string;
  deshabilitado: boolean;
}

export function EntrarConGoogle({
  codigoEmpresa,
  origen,
  deshabilitado,
}: PropiedadesEntrarConGoogle) {
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);
  const { data, isPending, isError } = useQuery({
    queryKey: clavesGoogle.disponibilidad,
    queryFn: consultarDisponibilidadGoogle,
    retry: false,
  });
  const disponible = data?.disponible === true;

  async function empezar() {
    const codigo = codigoEmpresa.trim();
    if (!codigo) {
      asignarError(new ErrorApi(400, [MENSAJE_FALTA_CODIGO]));
      return;
    }
    asignarError(null);
    asignarEnviando(true);
    try {
      const { url, intento } = await iniciarEntradaGoogle(codigo);
      irAGoogle(url, { proposito: 'entrada', intento, codigoEmpresa: codigo, origen });
    } catch (motivo) {
      asignarError(motivo);
      asignarEnviando(false);
    }
  }

  async function registrarse() {
    asignarError(null);
    asignarEnviando(true);
    try {
      const { url, intento } = await iniciarRegistroGoogle();
      irAGoogle(url, { proposito: 'entrada', intento, codigoEmpresa: '', origen });
    } catch (motivo) {
      asignarError(motivo);
      asignarEnviando(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 border-t border-borde pt-4">
      <button
        type="button"
        disabled={deshabilitado || enviando || isPending || !disponible}
        className={CLASES_BOTON_SECUNDARIO}
        onClick={function () {
          void empezar();
        }}
      >
        {enviando ? 'Abriendo Google…' : 'Entrar con Google'}
      </button>
      <button
        type="button"
        disabled={deshabilitado || enviando || isPending || !disponible}
        className={CLASES_BOTON_SECUNDARIO}
        onClick={function () {
          void registrarse();
        }}
      >
        {enviando ? 'Abriendo Google…' : 'Registrarme con Google'}
      </button>
      <p className="text-cuerpo-pequeno text-texto-suave">
        Para entrar, Google debe estar vinculado a tu cuenta. Si aún no tienes empresa, puedes
        iniciar el registro para suscribirte.
      </p>
      {isPending && (
        <p role="status" className="text-cuerpo-pequeno text-texto-suave">
          Comprobando disponibilidad de Google…
        </p>
      )}
      {!isPending && (isError || !disponible) && (
        <p role="status" className="text-cuerpo-pequeno text-texto-suave">
          Google aún no está configurado en esta instalación.
        </p>
      )}
      <ErroresApi error={error} />
    </div>
  );
}
