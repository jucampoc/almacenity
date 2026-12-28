import type { LineaPedidoPorEmpacar } from '@almacenity/tipos';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MapPin } from 'lucide-react';
import { clavesVentas, marcarLineaEmpaque } from '../../api/ventas';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { actualizarLineaEnCola, clavesMarcado, esConflicto, nombreLinea } from './colaEmpaque';

interface PropiedadesLineaEmpaque {
  numero: number;
  linea: LineaPedidoPorEmpacar;
  bloqueada: boolean;
  alCambiarEstadoPedido: () => Promise<void>;
}

export function LineaEmpaque({
  numero,
  linea,
  bloqueada,
  alCambiarEstadoPedido,
}: PropiedadesLineaEmpaque) {
  const clienteConsultas = useQueryClient();
  const codigos = linea.codigoVariante ? `${linea.codigo} · ${linea.codigoVariante}` : linea.codigo;
  const idCasilla = `empaque-${numero}-${linea.varianteId}`;

  const mutacion = useMutation({
    mutationKey: clavesMarcado(numero),
    mutationFn: function (empacada: boolean) {
      return marcarLineaEmpaque(numero, linea.varianteId, empacada);
    },
    onSuccess: async function (_pedido, empacada) {
      await clienteConsultas.cancelQueries({ queryKey: clavesVentas.porEmpacar });
      actualizarLineaEnCola(clienteConsultas, numero, linea.varianteId, empacada);
    },
    onError: async function (error) {
      if (esConflicto(error)) {
        await alCambiarEstadoPedido();
      }
    },
  });

  const marcada = mutacion.isPending ? mutacion.variables : linea.empacada;

  return (
    <li className="flex flex-col gap-2">
      <label
        htmlFor={idCasilla}
        className={`flex min-h-control cursor-pointer gap-3 rounded-md border p-3 has-disabled:cursor-not-allowed ${
          marcada ? 'border-exito bg-exito-suave' : 'border-borde bg-superficie'
        }`}
      >
        <input
          id={idCasilla}
          type="checkbox"
          aria-label={`Empacado: ${nombreLinea(linea)}`}
          checked={marcada}
          disabled={bloqueada || mutacion.isPending}
          onChange={function (evento) {
            mutacion.mutate(evento.target.checked);
          }}
          className="mt-0.5 h-6 w-6 shrink-0 rounded-sm border-borde-interactivo"
        />
        <span className="min-w-12 shrink-0 text-cuerpo-destacado font-bold text-texto tabular-nums">
          {linea.cantidad} ×
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-semibold break-words text-texto">{linea.nombre}</span>
          {linea.variante && (
            <span className="text-cuerpo-pequeno break-words text-texto">
              Variante: {linea.variante}
            </span>
          )}
          <span className="text-cuerpo-pequeno break-words text-texto-suave">{codigos}</span>
          <span
            className={`flex items-center gap-1 text-cuerpo-pequeno ${
              linea.ubicacion ? 'text-texto' : 'text-advertencia-texto'
            }`}
          >
            <MapPin size={TAMANO_ICONO.etiqueta} className="shrink-0" aria-hidden="true" />
            {linea.ubicacion
              ? `${linea.ubicacion.cuarto} · ${linea.ubicacion.caja}`
              : 'Sin ubicación'}
          </span>
          <span
            className={`text-cuerpo-pequeno font-semibold ${
              marcada ? 'text-exito-texto' : 'text-texto-suave'
            }`}
          >
            {mutacion.isPending ? 'Guardando…' : marcada ? 'Empacado' : 'Por empacar'}
          </span>
        </span>
      </label>
      <ErroresApi error={mutacion.error} />
    </li>
  );
}
