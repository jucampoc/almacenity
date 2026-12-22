import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useLayoutEffect, type RefObject } from 'react';

gsap.registerPlugin(ScrollTrigger);

const CON_MOVIMIENTO = '(prefers-reduced-motion: no-preference)';
const EN_COLUMNAS = '(min-width: 64rem)';
const EN_LISTA = '(max-width: 63.99rem)';

function animarIlustracion(raiz: HTMLElement) {
  gsap
    .timeline({ defaults: { ease: 'power2.out' } })
    .from(raiz.querySelectorAll('[data-caja]'), {
      y: -16,
      autoAlpha: 0,
      duration: 0.35,
      stagger: 0.05,
    })
    .fromTo(
      raiz.querySelectorAll('[data-visto]'),
      { autoAlpha: 0, strokeDasharray: 1, strokeDashoffset: 1 },
      { autoAlpha: 1, strokeDashoffset: 0, duration: 0.35 },
      '-=0.1',
    );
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
        animarIlustracion(raiz);
        animarEntradas(raiz);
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
