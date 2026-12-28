import { Tab, TabList } from '@astryxdesign/core/TabList';
import { useRef, type KeyboardEvent } from 'react';

export interface OpcionPestana<Id extends string> {
  id: Id;
  etiqueta: string;
}

interface PropiedadesPestanas<Id extends string> {
  etiqueta: string;
  opciones: OpcionPestana<Id>[];
  activa: Id;
  idPestana: (id: Id) => string;
  idPanel: (id: Id) => string;
  alElegir: (id: Id) => void;
  className?: string;
  conLinea?: boolean;
}

export function Pestanas<Id extends string>({
  etiqueta,
  opciones,
  activa,
  idPestana,
  idPanel,
  alElegir,
  className,
  conLinea = true,
}: PropiedadesPestanas<Id>) {
  const elementos = useRef(new Map<Id, HTMLButtonElement | null>());

  function alPresionar(evento: KeyboardEvent<HTMLButtonElement>) {
    if (evento.key !== 'ArrowRight' && evento.key !== 'ArrowLeft') {
      return;
    }
    evento.preventDefault();
    evento.stopPropagation();
    const actual = opciones.findIndex(function (opcion) {
      return opcion.id === activa;
    });
    const paso = evento.key === 'ArrowRight' ? 1 : -1;
    const siguiente = opciones[(actual + paso + opciones.length) % opciones.length];
    alElegir(siguiente.id);
    elementos.current.get(siguiente.id)?.focus();
  }

  return (
    <TabList
      role="tablist"
      aria-label={etiqueta}
      value={activa}
      onChange={function (id) {
        alElegir(id as Id);
      }}
      hasDivider={conLinea}
      className={className}
    >
      {opciones.map(function (opcion) {
        return (
          <Tab
            key={opcion.id}
            ref={function (elemento) {
              elementos.current.set(opcion.id, elemento);
            }}
            id={idPestana(opcion.id)}
            value={opcion.id}
            label={opcion.etiqueta}
            panelId={idPanel(opcion.id)}
            onKeyDown={alPresionar}
          />
        );
      })}
    </TabList>
  );
}
