import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  clavesGoogle,
  consultarDisponibilidadGoogle,
  iniciarEntradaGoogle,
  iniciarRegistroGoogle,
} from '../../api/google';
import { irAGoogle } from '../../sesion/intentoGoogle';
import { ErroresApi } from '../formulario/ErroresApi';
import { BotonGoogle } from './BotonGoogle';

interface PropiedadesEntrarConGoogle {
  origen: string;
  deshabilitado: boolean;
  codigoEmpresa?: string;
}

export function EntrarConGoogle({
  origen,
  deshabilitado,
  codigoEmpresa,
}: PropiedadesEntrarConGoogle) {
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);
  const { data, isPending } = useQuery({
    queryKey: clavesGoogle.disponibilidad,
    queryFn: consultarDisponibilidadGoogle,
    retry: false,
  });
  const disponible = data?.disponible === true;

  async function continuar() {
    asignarError(null);
    asignarEnviando(true);
    try {
      const { url, intento } = codigoEmpresa
        ? await iniciarEntradaGoogle(codigoEmpresa)
        : await iniciarRegistroGoogle();
      irAGoogle(url, {
        proposito: 'entrada',
        intento,
        codigoEmpresa: codigoEmpresa ?? '',
        origen,
      });
    } catch (motivo) {
      asignarError(motivo);
      asignarEnviando(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 border-t border-borde pt-4">
      <BotonGoogle
        texto={enviando ? 'Abriendo Google…' : 'Continuar con Google'}
        deshabilitado={
          deshabilitado || enviando || isPending || !disponible || codigoEmpresa === ''
        }
        alPulsar={function () {
          void continuar();
        }}
      />
      <p className="text-cuerpo-pequeno text-texto-suave">
        Si tu cuenta de Google ya está vinculada, entrarás a tu empresa. Si aún no tienes una
        cuenta, podrás iniciar el registro.
      </p>
      {isPending && (
        <p role="status" className="text-cuerpo-pequeno text-texto-suave">
          Comprobando disponibilidad de Google…
        </p>
      )}
      <ErroresApi error={error} />
    </div>
  );
}
