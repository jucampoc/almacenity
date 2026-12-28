import esES from '@astryxdesign/core/locales/es-ES.generated.js';
import { InternationalizationProvider } from '@astryxdesign/core/i18n';
import { Theme } from '@astryxdesign/core/theme';
import type { ReactNode } from 'react';
import { almacenityTheme } from './almacenity.js';

const MENSAJES = { es: esES };

interface PropiedadesProveedorTema {
  children: ReactNode;
}

export function ProveedorTema({ children }: PropiedadesProveedorTema) {
  return (
    <InternationalizationProvider locale="es-CO" messages={MENSAJES}>
      <Theme theme={almacenityTheme} mode="light">
        {children}
      </Theme>
    </InternationalizationProvider>
  );
}
