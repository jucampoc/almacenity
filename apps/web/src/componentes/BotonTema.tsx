import { Moon, Sun } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { cambiarModoAnimado, girarIcono } from '../tema/animacionTema';
import { useModoTema } from '../tema/useModoTema';
import { Boton } from './formulario/Boton';

interface PropiedadesBotonTema {
  conTexto?: boolean;
  className?: string;
}

export function BotonTema({ conTexto = false, className }: PropiedadesBotonTema) {
  const modo = useModoTema();
  const boton = useRef<HTMLButtonElement>(null);
  const modoAnterior = useRef(modo);
  const oscuro = modo === 'oscuro';
  const destino = oscuro ? 'modo claro' : 'modo oscuro';

  useLayoutEffect(
    function () {
      const icono = boton.current?.querySelector('svg');
      if (modoAnterior.current === modo || !icono) {
        return;
      }
      modoAnterior.current = modo;
      return girarIcono(icono);
    },
    [modo],
  );

  return (
    <Boton
      ref={boton}
      variante="texto"
      icono={oscuro ? Sun : Moon}
      aria-label={`Cambiar a ${destino}`}
      className={className}
      onClick={function (evento) {
        cambiarModoAnimado(
          oscuro ? 'claro' : 'oscuro',
          evento.currentTarget.getBoundingClientRect(),
        );
      }}
    >
      {conTexto && (oscuro ? 'Modo claro' : 'Modo oscuro')}
    </Boton>
  );
}

export function BotonTemaEsquina() {
  return (
    <div className="absolute top-2 right-2">
      <BotonTema />
    </div>
  );
}
