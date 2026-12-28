import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { TAMANO_ICONO } from '../iconos';

interface PropiedadesFilaCuenta {
  titulo: string;
  icono: LucideIcon;
  detalle?: ReactNode;
  etiqueta?: ReactNode;
  acciones?: ReactNode;
  contenido?: ReactNode;
  children?: ReactNode;
}

export function FilaCuenta({
  titulo,
  icono: Icono,
  detalle,
  etiqueta,
  acciones,
  contenido,
  children,
}: PropiedadesFilaCuenta) {
  const idTitulo = useId();
  const zonaAcciones = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const abierta = Boolean(children);
  const estabaAbierta = useRef(abierta);

  useEffect(
    function () {
      if (estabaAbierta.current === abierta) {
        return;
      }
      estabaAbierta.current = abierta;
      const zona = abierta ? panel.current : zonaAcciones.current;
      zona?.querySelector<HTMLElement>('input:not(:disabled), button:not(:disabled)')?.focus();
    },
    [abierta],
  );

  return (
    <div role="group" aria-labelledby={idTitulo} className="flex min-w-0 flex-col gap-4 p-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-md bg-fondo text-texto-suave"
        >
          <Icono size={TAMANO_ICONO.control} />
        </span>
        <div className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Heading
              level={3}
              id={idTitulo}
              className="min-w-0 text-cuerpo-destacado font-semibold break-words"
            >
              {titulo}
            </Heading>
            {etiqueta}
          </div>
          {detalle && <div className="text-cuerpo break-words text-texto-suave">{detalle}</div>}
        </div>
        {acciones && (
          <div ref={zonaAcciones} className="flex flex-wrap items-center gap-2">
            {acciones}
          </div>
        )}
      </div>
      {contenido}
      {children && (
        <div ref={panel} className="flex w-full max-w-xl flex-col gap-4">
          {children}
        </div>
      )}
    </div>
  );
}

export function TarjetaFilas({ children }: { children: ReactNode }) {
  return (
    <Card padding={0} className="min-w-0 divide-y divide-borde">
      {children}
    </Card>
  );
}
