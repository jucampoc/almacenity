import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { mensajesDeError } from '../../api/cliente';
import { clavesFinanzas, listarRepartidoresConCuadres } from '../../api/finanzas';
import {
  CLASES_BOTON_TEXTO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';

interface PropiedadesSelectorRepartidor {
  repartidorId: number | undefined;
  alCambiar: (repartidorId: number | undefined) => void;
}

export function SelectorRepartidorCuadres({
  repartidorId,
  alCambiar,
}: PropiedadesSelectorRepartidor) {
  const consulta = useQuery({
    queryKey: clavesFinanzas.repartidoresConCuadres,
    queryFn: listarRepartidoresConCuadres,
  });
  const repartidores = consulta.data ?? [];
  const conocido = repartidores.some(function (repartidor) {
    return repartidor.id === repartidorId;
  });

  return (
    <div className="flex flex-col gap-1 sm:max-w-md">
      <label htmlFor="cuadres-repartidor" className={CLASES_ETIQUETA}>
        Persona responsable
      </label>
      <select
        id="cuadres-repartidor"
        value={repartidorId === undefined ? '' : String(repartidorId)}
        aria-describedby={consulta.isError ? 'cuadres-repartidor-error' : undefined}
        onChange={function (evento) {
          alCambiar(evento.target.value ? Number(evento.target.value) : undefined);
        }}
        className={`${CLASES_CONTROL} w-full`}
      >
        <option value="">Todos</option>
        {repartidorId !== undefined && !conocido && (
          <option value={repartidorId}>
            {consulta.isPending ? 'Cargando persona…' : `Persona #${repartidorId}`}
          </option>
        )}
        {repartidores.map(function (repartidor) {
          return (
            <option key={repartidor.id} value={repartidor.id}>
              {repartidor.nombre}
            </option>
          );
        })}
      </select>
      {consulta.isError && (
        <div
          id="cuadres-repartidor-error"
          role="alert"
          className="flex flex-wrap items-center gap-2 text-cuerpo-pequeno text-error-texto"
        >
          <span>
            No se pudieron cargar las personas responsables:{' '}
            {mensajesDeError(consulta.error).join(' ')}
          </span>
          <button
            type="button"
            onClick={function () {
              void consulta.refetch();
            }}
            className={CLASES_BOTON_TEXTO}
          >
            <RefreshCw size={TAMANO_ICONO.control} aria-hidden="true" />
            Reintentar
          </button>
        </div>
      )}
    </div>
  );
}
