import type { LucideIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent as EventoPunteroReact } from 'react';
import { TAMANO_ICONO } from './iconos';

const UMBRAL = 0.9;
const PASO_TECLADO = 0.25;
const MARGEN = 4;

interface PropiedadesDeslizar {
  etiqueta: string;
  nombre: string;
  textoEnviando: string;
  enviando: boolean;
  icono: LucideIcon;
  alConfirmar: () => void;
}

function limitar(valor: number): number {
  return Math.min(Math.max(valor, 0), 1);
}

export function DeslizarParaConfirmar({
  etiqueta,
  nombre,
  textoEnviando,
  enviando,
  icono: Icono,
  alConfirmar,
}: PropiedadesDeslizar) {
  const idInstrucciones = useId();
  const pista = useRef<HTMLDivElement>(null);
  const perilla = useRef<HTMLDivElement>(null);
  const progresoActual = useRef(0);
  const confirmado = useRef(false);
  const arrastre = useRef({ inicio: 0, maximo: 0 });
  const [progreso, asignarProgresoEstado] = useState(0);
  const [arrastrando, asignarArrastrando] = useState(false);
  const [completado, asignarCompletado] = useState(false);
  const bloqueado = enviando || completado;

  function asignarProgreso(valor: number) {
    progresoActual.current = valor;
    asignarProgresoEstado(valor);
  }

  function confirmar() {
    if (confirmado.current || enviando) {
      return;
    }
    confirmado.current = true;
    asignarCompletado(true);
    asignarProgreso(1);
    alConfirmar();
  }

  function soltar() {
    asignarArrastrando(false);
    if (progresoActual.current >= UMBRAL) {
      confirmar();
    } else {
      asignarProgreso(0);
    }
  }

  const alSoltar = useEffectEvent(soltar);

  useEffect(
    function () {
      if (!arrastrando) {
        return;
      }
      function mover(evento: PointerEvent) {
        const { inicio, maximo } = arrastre.current;
        asignarProgreso(maximo > 0 ? limitar((evento.clientX - inicio) / maximo) : 0);
      }
      function terminar() {
        alSoltar();
      }
      function cancelar() {
        asignarArrastrando(false);
        asignarProgreso(0);
      }
      window.addEventListener('pointermove', mover);
      window.addEventListener('pointerup', terminar);
      window.addEventListener('pointercancel', cancelar);
      return function () {
        window.removeEventListener('pointermove', mover);
        window.removeEventListener('pointerup', terminar);
        window.removeEventListener('pointercancel', cancelar);
      };
    },
    [arrastrando],
  );

  function alPresionar(evento: EventoPunteroReact<HTMLDivElement>) {
    if (bloqueado || (evento.pointerType === 'mouse' && evento.button !== 0)) {
      return;
    }
    evento.preventDefault();
    const anchoPista = pista.current?.getBoundingClientRect().width ?? 0;
    const anchoPerilla = perilla.current?.getBoundingClientRect().width ?? 0;
    arrastre.current = {
      inicio: evento.clientX,
      maximo: Math.max(anchoPista - anchoPerilla - MARGEN * 2, 0),
    };
    asignarArrastrando(true);
  }

  function alTeclear(evento: KeyboardEvent<HTMLDivElement>) {
    if (bloqueado) {
      return;
    }
    let siguiente: number | null = null;
    if (evento.key === 'ArrowRight' || evento.key === 'ArrowUp') {
      siguiente = progresoActual.current + PASO_TECLADO;
    } else if (evento.key === 'ArrowLeft' || evento.key === 'ArrowDown') {
      siguiente = progresoActual.current - PASO_TECLADO;
    } else if (evento.key === 'End') {
      siguiente = 1;
    } else if (evento.key === 'Home' || evento.key === 'Escape') {
      siguiente = 0;
    }
    if (siguiente === null) {
      return;
    }
    evento.preventDefault();
    const valor = limitar(siguiente);
    if (valor >= 1) {
      confirmar();
    } else {
      asignarProgreso(valor);
    }
  }

  function alSalir() {
    if (!completado && !arrastrando) {
      asignarProgreso(0);
    }
  }

  const porcentaje = Math.round(progreso * 100);
  const posicion = `calc(${MARGEN}px + ${progreso} * (100% - ${48 + MARGEN * 2}px))`;

  return (
    <div
      ref={pista}
      className="relative h-14 w-full select-none overflow-hidden rounded-md bg-primario-suave"
    >
      <span
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center pl-14 pr-3 text-boton text-on-primario-suave"
        style={{ opacity: enviando ? 1 : 1 - progreso }}
      >
        {enviando ? textoEnviando : etiqueta}
      </span>
      <span id={idInstrucciones} className="sr-only">
        Desliza el control hasta el final, o usa la flecha derecha o la tecla Fin, para confirmar.
      </span>
      <div
        ref={perilla}
        role="slider"
        tabIndex={0}
        aria-label={nombre}
        aria-describedby={idInstrucciones}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={porcentaje}
        aria-valuetext={enviando ? textoEnviando : `${porcentaje} %`}
        aria-disabled={bloqueado}
        aria-busy={enviando}
        onPointerDown={alPresionar}
        onKeyDown={alTeclear}
        onBlur={alSalir}
        className={`absolute top-1 flex h-12 w-12 touch-none items-center justify-center rounded-md bg-primario text-on-primario outline-offset-2 aria-disabled:cursor-not-allowed aria-disabled:bg-borde aria-disabled:text-texto-deshabilitado ${arrastrando ? 'cursor-grabbing' : 'cursor-grab transition-[left] duration-200'}`}
        style={{ left: posicion }}
      >
        <Icono size={TAMANO_ICONO.control} aria-hidden="true" />
      </div>
    </div>
  );
}
