import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useLayoutEffect, type RefObject } from 'react';

gsap.registerPlugin(ScrollTrigger);

const CON_MOVIMIENTO = '(prefers-reduced-motion: no-preference)';
const EN_COLUMNAS = '(min-width: 64rem)';
const EN_LISTA = '(max-width: 63.99rem)';
const PARTE_VISIBLE = 0.25;
const MARGEN_ENCABEZADO = '-64px 0px 0px 0px';

function crearLineaIlustracion(ilustracion: SVGSVGElement) {
  return gsap
    .timeline({ paused: true, defaults: { ease: 'power2.out', duration: 0.35 } })
    .fromTo(
      ilustracion.querySelectorAll('[data-caja]'),
      { y: -16, autoAlpha: 0 },
      { y: 0, autoAlpha: 1, stagger: 0.05 },
    )
    .fromTo(
      ilustracion.querySelectorAll('[data-visto]'),
      { autoAlpha: 0, strokeDasharray: 1, strokeDashoffset: 1 },
      { autoAlpha: 1, strokeDasharray: 1, strokeDashoffset: 0 },
      '-=0.1',
    );
}

function animarIlustracion(raiz: HTMLElement) {
  const ilustracion = raiz.querySelector('[data-visto]')?.closest('svg');
  if (!ilustracion) {
    return undefined;
  }
  const linea = crearLineaIlustracion(ilustracion);
  const observador = new IntersectionObserver(
    function (entradas) {
      entradas.forEach(function (entrada) {
        if (!entrada.isIntersecting) {
          linea.pause(0);
        } else if (linea.paused() && entrada.intersectionRatio >= PARTE_VISIBLE) {
          linea.restart();
        }
      });
    },
    { rootMargin: MARGEN_ENCABEZADO, threshold: [0, PARTE_VISIBLE] },
  );
  observador.observe(ilustracion);
  return function () {
    observador.disconnect();
  };
}

function animarEntradas(raiz: HTMLElement) {
  raiz.querySelectorAll('[data-entrada]').forEach(function (bloque) {
    gsap.from(bloque, {
      y: 24,
      duration: 0.4,
      ease: 'power2.out',
      scrollTrigger: { trigger: bloque, start: 'top 90%', once: true },
    });
  });
}

function animarRecorrido(raiz: HTMLElement, eje: 'scaleX' | 'scaleY') {
  const recorrido = raiz.querySelector('[data-recorrido]');
  if (!recorrido) {
    return;
  }
  gsap.from(recorrido.querySelectorAll('[data-tramo]'), {
    [eje]: 0,
    transformOrigin: 'left top',
    ease: 'none',
    stagger: 0.5,
    scrollTrigger: {
      trigger: recorrido,
      start: 'top 75%',
      end: eje === 'scaleX' ? 'top 45%' : 'bottom 60%',
      scrub: 0.3,
    },
  });
}

export function useAnimacionesPortada(contenedor: RefObject<HTMLElement | null>): void {
  useLayoutEffect(
    function () {
      const raiz = contenedor.current;
      if (!raiz) {
        return;
      }
      const medios = gsap.matchMedia(raiz);
      medios.add(CON_MOVIMIENTO, function () {
        animarEntradas(raiz);
        return animarIlustracion(raiz);
      });
      medios.add(`${CON_MOVIMIENTO} and ${EN_COLUMNAS}`, function () {
        animarRecorrido(raiz, 'scaleX');
      });
      medios.add(`${CON_MOVIMIENTO} and ${EN_LISTA}`, function () {
        animarRecorrido(raiz, 'scaleY');
      });
      return function () {
        medios.revert();
      };
    },
    [contenedor],
  );
}
