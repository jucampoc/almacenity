import { gsap } from 'gsap';
import { flushSync } from 'react-dom';
import { fijarModo, type ModoTema } from './modoTema';

const CON_MOVIMIENTO = '(prefers-reduced-motion: no-preference)';
const DURACION_SEGUNDOS = 0.6;
const DURACION_CIRCULO_MS = 1000;

let enCurso: ViewTransition | null = null;

function admiteMovimiento(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(CON_MOVIMIENTO).matches;
}

function abrirCirculo(origen: DOMRect): gsap.core.Tween {
  const x = origen.left + origen.width / 2;
  const y = origen.top + origen.height / 2;
  const radio = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const circulo = document.documentElement.animate(
    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radio}px at ${x}px ${y}px)`] },
    {
      duration: DURACION_CIRCULO_MS,
      fill: 'both',
      pseudoElement: '::view-transition-new(root)',
    },
  );
  circulo.pause();
  const avance = { valor: 0 };
  return gsap.to(avance, {
    valor: DURACION_CIRCULO_MS,
    duration: DURACION_SEGUNDOS,
    ease: 'power2.inOut',
    onUpdate: function () {
      circulo.currentTime = avance.valor;
    },
    onComplete: function () {
      circulo.finish();
    },
  });
}

export function cambiarModoAnimado(modo: ModoTema, origen: DOMRect): void {
  function aplicar() {
    flushSync(function () {
      fijarModo(modo);
    });
  }

  if (!admiteMovimiento() || typeof document.startViewTransition !== 'function') {
    aplicar();
    return;
  }

  const raiz = document.documentElement;
  raiz.setAttribute('data-cambiando-tema', '');
  const transicion = document.startViewTransition(aplicar);
  enCurso = transicion;
  let apertura: gsap.core.Tween | undefined;

  transicion.ready.then(
    function () {
      apertura = abrirCirculo(origen);
    },
    function () {},
  );
  void transicion.finished.finally(function () {
    apertura?.kill();
    if (enCurso === transicion) {
      enCurso = null;
      raiz.removeAttribute('data-cambiando-tema');
    }
  });
}

export function girarIcono(icono: Element): (() => void) | undefined {
  if (!admiteMovimiento()) {
    return undefined;
  }
  const giro = gsap.from(icono, {
    rotation: -120,
    scale: 0.3,
    opacity: 0,
    duration: DURACION_SEGUNDOS,
    ease: 'back.out(1.7)',
    transformOrigin: '50% 50%',
  });
  return function () {
    giro.revert();
  };
}
