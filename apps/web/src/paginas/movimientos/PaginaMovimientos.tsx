import { Heading } from '@astryxdesign/core/Heading';
import type { ComponentType } from 'react';
import { useSearchParams } from 'react-router';
import { Pestanas } from '../../componentes/Pestanas';
import { FormularioAjuste } from './FormularioAjuste';
import { FormularioEntrada } from './FormularioEntrada';
import { FormularioSalida } from './FormularioSalida';

interface PestanaMovimiento {
  id: string;
  etiqueta: string;
  Formulario: ComponentType;
}

const PESTANAS: PestanaMovimiento[] = [
  { id: 'entrada', etiqueta: 'Registrar entrada', Formulario: FormularioEntrada },
  { id: 'salida', etiqueta: 'Registrar salida', Formulario: FormularioSalida },
  { id: 'ajuste', etiqueta: 'Ajuste', Formulario: FormularioAjuste },
];

const PARAMETRO_PESTANA = 'tipo';

export function PaginaMovimientos() {
  const [parametros, asignarParametros] = useSearchParams();
  const activa =
    PESTANAS.find(function (pestana) {
      return pestana.id === parametros.get(PARAMETRO_PESTANA);
    }) ?? PESTANAS[0];
  const Formulario = activa.Formulario;

  function elegir(id: string) {
    asignarParametros(
      function (anteriores) {
        const siguientes = new URLSearchParams(anteriores);
        siguientes.set(PARAMETRO_PESTANA, id);
        return siguientes;
      },
      { replace: true },
    );
  }

  return (
    <div className="flex max-w-5xl flex-col gap-4">
      <Heading level={1}>Entradas y salidas</Heading>
      <Pestanas
        etiqueta="Tipo de movimiento"
        opciones={PESTANAS}
        activa={activa.id}
        idPestana={function (id) {
          return `pestana-${id}`;
        }}
        idPanel={function (id) {
          return `panel-${id}`;
        }}
        alElegir={elegir}
      />
      <div role="tabpanel" id={`panel-${activa.id}`} aria-labelledby={`pestana-${activa.id}`}>
        <Formulario key={activa.id} />
      </div>
    </div>
  );
}
