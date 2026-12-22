import { gsap } from 'gsap';

const PERMANENCIA_TOQUE_MS = 1200;

function prepararTarjeta(tarjeta: HTMLElement, conMovimiento: boolean) {
  const zona = tarjeta.closest('li') ?? tarjeta;
  const elevacion = gsap.timeline({
    paused: true,
    defaults: { duration: 0.25, ease: 'power2.out' },
  });
  elevacion.to(tarjeta.querySelector('[data-realce]'), { opacity: 1 }, 0);
  if (conMovimiento) {
    elevacion.to(tarjeta, { y: -6, scale: 1.02 }, 0);
  }

  let conPuntero = false;
  let conFoco = false;
  let conToque = false;
  let esperaToque: number | undefined;

  function actualizar() {
    if (conPuntero || conFoco || conToque) {
      elevacion.play();
    } else {
      elevacion.reverse();
    }
  }

  function alEntrarPuntero(evento: PointerEvent) {
    if (evento.pointerType !== 'touch') {
      conPuntero = true;
      actualizar();
    }
  }

  function alSalirPuntero() {
    conPuntero = false;
    actualizar();
  }

  function alSoltarPuntero(evento: PointerEvent) {
    if (evento.pointerType !== 'touch') {
      return;
    }
    window.clearTimeout(esperaToque);
    conToque = true;
    actualizar();
    esperaToque = window.setTimeout(function () {
      conToque = false;
      actualizar();
    }, PERMANENCIA_TOQUE_MS);
  }

  function alEnfocar(evento: FocusEvent) {
    conFoco = evento.target instanceof Element && evento.target.matches(':focus-visible');
    actualizar();
  }

  function alPerderFoco() {
    conFoco = false;
    actualizar();
  }

  zona.addEventListener('pointerenter', alEntrarPuntero);
  zona.addEventListener('pointerleave', alSalirPuntero);
  zona.addEventListener('pointerup', alSoltarPuntero);
  zona.addEventListener('focusin', alEnfocar);
  zona.addEventListener('focusout', alPerderFoco);

  return function () {
    window.clearTimeout(esperaToque);
    zona.removeEventListener('pointerenter', alEntrarPuntero);
    zona.removeEventListener('pointerleave', alSalirPuntero);
    zona.removeEventListener('pointerup', alSoltarPuntero);
    zona.removeEventListener('focusin', alEnfocar);
    zona.removeEventListener('focusout', alPerderFoco);
  };
}

export function prepararTarjetas(raiz: HTMLElement, conMovimiento: boolean) {
  const limpiezas = Array.from(raiz.querySelectorAll<HTMLElement>('[data-tarjeta]')).map(
    function (tarjeta) {
      return prepararTarjeta(tarjeta, conMovimiento);
    },
  );
  return function () {
    limpiezas.forEach(function (limpiar) {
      limpiar();
    });
  };
}

export function vibrarTarjetaEquipo(raiz: HTMLElement) {
  const tarjeta = raiz.querySelector('[data-tarjeta="equipo"]');
  if (!tarjeta) {
    return;
  }
  gsap.to(tarjeta, {
    keyframes: { x: [0, -2, 2, -2, 2, 0] },
    duration: 0.4,
    delay: 0.5,
    scrollTrigger: { trigger: tarjeta.closest('li'), start: 'top 75%', once: true },
  });
}
