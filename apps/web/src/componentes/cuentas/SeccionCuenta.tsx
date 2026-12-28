import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { useId, type ReactNode } from 'react';

interface PropiedadesSeccionCuenta {
  titulo: string;
  descripcion: string;
  children: ReactNode;
}

export function SeccionCuenta({ titulo, descripcion, children }: PropiedadesSeccionCuenta) {
  const idTitulo = useId();
  return (
    <section
      aria-labelledby={idTitulo}
      className="grid min-w-0 grid-cols-1 gap-4 border-t border-borde pt-6 @4xl:grid-cols-[16rem_minmax(0,1fr)] @4xl:gap-10"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <Heading level={2} id={idTitulo} className="text-subtitulo">
          {titulo}
        </Heading>
        <Text type="supporting" color="secondary" display="block">
          {descripcion}
        </Text>
      </div>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </section>
  );
}
