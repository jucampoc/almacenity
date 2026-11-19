import { Info, X } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { CLASES_BOTON_TEXTO } from './formulario/estilos';
import { TAMANO_ICONO } from './iconos';
import { calcularPosicionPopover } from './posicionPopover';

interface PropiedadesEtiquetaConAyuda {
  etiqueta: string;
  tema: string;
  explicacion: string;
}

export function EtiquetaConAyuda({ etiqueta, tema, explicacion }: PropiedadesEtiquetaConAyuda) {
  const [abierta, asignarAbierta] = useState(false);
  const idPanel = useId();
  const idTitulo = useId();
  const idTexto = useId();
  const boton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  function cerrar(devolverFoco: boolean) {
    asignarAbierta(false);
    if (devolverFoco) {
      boton.current?.focus();
    }
  }

  useLayoutEffect(
    function () {
      if (!abierta) {
        return;
      }
      function ubicar() {
        const elemento = panel.current;
        const disparador = boton.current;
        if (!elemento || !disparador) {
          return;
        }
        const posicion = calcularPosicionPopover(
          disparador.getBoundingClientRect(),
          { ancho: elemento.offsetWidth, alto: elemento.offsetHeight },
          { ancho: window.innerWidth, alto: window.innerHeight },
        );
        elemento.dataset.modo = posicion.modo;
        elemento.style.left = posicion.modo === 'centrado' ? '50%' : `${posicion.izquierda}px`;
        elemento.style.top = posicion.modo === 'centrado' ? '50%' : `${posicion.arriba}px`;
        elemento.style.transform = posicion.modo === 'centrado' ? 'translate(-50%, -50%)' : '';
      }
      ubicar();
      panel.current?.focus();
      window.addEventListener('resize', ubicar);
      window.addEventListener('scroll', ubicar, true);
      return function () {
        window.removeEventListener('resize', ubicar);
        window.removeEventListener('scroll', ubicar, true);
      };
    },
    [abierta],
  );

  useEffect(
    function () {
      if (!abierta) {
        return;
      }
      function alPresionarFuera(evento: PointerEvent) {
        const objetivo = evento.target as Node;
        if (!panel.current?.contains(objetivo) && !boton.current?.contains(objetivo)) {
          asignarAbierta(false);
        }
      }
      document.addEventListener('pointerdown', alPresionarFuera);
      return function () {
        document.removeEventListener('pointerdown', alPresionarFuera);
      };
    },
    [abierta],
  );

  function alTeclear(evento: KeyboardEvent<HTMLElement>) {
    if (evento.key === 'Escape' && abierta) {
      evento.stopPropagation();
      cerrar(true);
    }
  }

  function alSalirDelPanel(evento: FocusEvent<HTMLDivElement>) {
    const destino = evento.relatedTarget as Node | null;
    if (destino && !panel.current?.contains(destino) && !boton.current?.contains(destino)) {
      asignarAbierta(false);
    }
  }

  return (
    <span className="flex items-center gap-1">
      <span>{etiqueta}</span>
      <button
        ref={boton}
        type="button"
        aria-label={`Información sobre ${tema}`}
        aria-expanded={abierta}
        aria-haspopup="dialog"
        aria-controls={abierta ? idPanel : undefined}
        onClick={function () {
          asignarAbierta(!abierta);
        }}
        onKeyDown={alTeclear}
        className="-my-3 inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full text-texto-suave hover:text-primario"
      >
        <Info size={TAMANO_ICONO.etiqueta} aria-hidden="true" />
      </button>
      {abierta &&
        createPortal(
          <div
            ref={panel}
            id={idPanel}
            role="dialog"
            aria-modal="false"
            aria-labelledby={idTitulo}
            aria-describedby={idTexto}
            tabIndex={-1}
            onKeyDown={alTeclear}
            onBlur={alSalirDelPanel}
            className="fixed top-0 left-0 z-50 flex max-h-[calc(100dvh-2rem)] w-[min(20rem,calc(100vw-2rem))] flex-col gap-1 overflow-y-auto rounded-lg border border-borde bg-superficie-elevada px-4 pt-3 text-left text-cuerpo-pequeno font-normal text-texto shadow-dialogo motion-safe:animate-aparecer motion-reduce:animate-none"
          >
            <p id={idTitulo} className="text-cuerpo font-semibold text-texto">
              ¿Qué significa {tema}?
            </p>
            <p id={idTexto} className="break-words">
              {explicacion}
            </p>
            <button
              type="button"
              onClick={function () {
                cerrar(true);
              }}
              aria-label={`Cerrar información sobre ${tema}`}
              className={`${CLASES_BOTON_TEXTO} min-h-12 self-end`}
            >
              <X size={TAMANO_ICONO.etiqueta} aria-hidden="true" />
              Cerrar
            </button>
          </div>,
          document.body,
        )}
    </span>
  );
}
