import { ToggleButton } from '@astryxdesign/core/ToggleButton';

interface PropiedadesBotonFiltro {
  etiqueta: string;
  seleccionado: boolean;
  alElegir: () => void;
}

export function BotonFiltro({ etiqueta, seleccionado, alElegir }: PropiedadesBotonFiltro) {
  return (
    <ToggleButton
      label={etiqueta}
      isPressed={seleccionado}
      onPressedChange={alElegir}
      className={`min-h-control shrink-0 border ${
        seleccionado
          ? 'border-primario bg-primario-suave text-on-primario-suave'
          : 'border-borde bg-superficie text-texto'
      }`}
    />
  );
}
