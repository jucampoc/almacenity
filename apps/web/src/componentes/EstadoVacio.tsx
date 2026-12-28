import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { Inbox } from 'lucide-react';
import type { ReactNode } from 'react';
import { TAMANO_ICONO } from './iconos';

interface PropiedadesEstadoVacio {
  mensaje: string;
  accion?: ReactNode;
}

export function EstadoVacio({ mensaje, accion }: PropiedadesEstadoVacio) {
  return (
    <VStack gap={3} hAlign="center" className="px-4 py-10 text-center">
      <span className="rounded-full bg-realce p-3 text-texto-suave">
        <Inbox size={TAMANO_ICONO.nav} aria-hidden="true" />
      </span>
      <Text as="p" color="secondary">
        {mensaje}
      </Text>
      {accion}
    </VStack>
  );
}
