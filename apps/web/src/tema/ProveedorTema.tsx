import esES from '@astryxdesign/core/locales/es-ES.generated.js';
import { InternationalizationProvider } from '@astryxdesign/core/i18n';
import { Theme } from '@astryxdesign/core/theme';
import { useEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { almacenityTheme } from './almacenity.js';
import { COLOR_BARRA_NAVEGADOR } from './modoTema';
import { useModoTema } from './useModoTema';

const MENSAJES = { es: esES };

interface PropiedadesProveedorTema {
  children: ReactNode;
}

function useImprimiendo(): boolean {
  const [imprimiendo, asignarImprimiendo] = useState(false);
  useEffect(function () {
    function alEmpezar() {
      flushSync(function () {
        asignarImprimiendo(true);
      });
    }
    function alTerminar() {
      asignarImprimiendo(false);
    }
    window.addEventListener('beforeprint', alEmpezar);
    window.addEventListener('afterprint', alTerminar);
    return function () {
      window.removeEventListener('beforeprint', alEmpezar);
      window.removeEventListener('afterprint', alTerminar);
    };
  }, []);
  return imprimiendo;
}

export function ProveedorTema({ children }: PropiedadesProveedorTema) {
  const modo = useModoTema();
  const imprimiendo = useImprimiendo();

  useEffect(
    function () {
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', COLOR_BARRA_NAVEGADOR[modo]);
    },
    [modo],
  );

  return (
    <InternationalizationProvider locale="es-CO" messages={MENSAJES}>
      <Theme theme={almacenityTheme} mode={modo === 'oscuro' && !imprimiendo ? 'dark' : 'light'}>
        {children}
      </Theme>
    </InternationalizationProvider>
  );
}
