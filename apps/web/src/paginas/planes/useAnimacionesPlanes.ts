import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { prepararTarjetas, vibrarTarjetaEquipo } from './animacionesTarjetas';
import type { Modalidad } from './calculos';

gsap.registerPlugin(ScrollTrigger);

const CON_MOVIMIENTO = '(prefers-reduced-motion: no-preference)';
const MOVIMIENTO_REDUCIDO = '(prefers-reduced-motion: reduce)';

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

function animarCobros(raiz: HTMLElement) {
  gsap.from(raiz.querySelectorAll('[data-cobro]'), {
    y: 8,
    duration: 0.18,
    ease: 'power2.out',
  });
}

export function useAnimacionesPlanes(
  contenedor: RefObject<HTMLElement | null>,
  modalidad: Modalidad,
): void {
  const modalidadAnterior = useRef(modalidad);

  useLayoutEffect(
    function () {
      const raiz = contenedor.current;
      if (!raiz) {
        return;
      }
      const medios = gsap.matchMedia(raiz);
      medios.add(CON_MOVIMIENTO, function () {
        animarEntradas(raiz);
        vibrarTarjetaEquipo(raiz);
        return prepararTarjetas(raiz, true);
      });
      medios.add(MOVIMIENTO_REDUCIDO, function () {
        return prepararTarjetas(raiz, false);
      });
      return function () {
        medios.revert();
      };
    },
    [contenedor],
  );

  useLayoutEffect(
    function () {
      const raiz = contenedor.current;
      if (!raiz || modalidadAnterior.current === modalidad) {
        return;
      }
      modalidadAnterior.current = modalidad;
      const medios = gsap.matchMedia(raiz);
      medios.add(CON_MOVIMIENTO, function () {
        animarCobros(raiz);
      });
      return function () {
        medios.revert();
      };
    },
    [contenedor, modalidad],
  );
}
