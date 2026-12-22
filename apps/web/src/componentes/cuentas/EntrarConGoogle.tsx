import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  clavesGoogle,
  consultarDisponibilidadGoogle,
  iniciarRegistroGoogle,
} from '../../api/google';
import { irAGoogle } from '../../sesion/intentoGoogle';
import { ErroresApi } from '../formulario/ErroresApi';
import { CLASES_BOTON_SECUNDARIO } from '../formulario/estilos';

interface PropiedadesEntrarConGoogle {
  origen: string;
  deshabilitado: boolean;
}

export function EntrarConGoogle({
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

  async function continuar() {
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
          void continuar();
        }}
      >
        {enviando ? 'Abriendo Google…' : 'Continuar con Google'}
      </button>
      <p className="text-cuerpo-pequeno text-texto-suave">
        Si tu cuenta de Google ya está vinculada, entrarás a tu empresa. Si aún no tienes una cuenta,
        podrás iniciar el registro.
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
