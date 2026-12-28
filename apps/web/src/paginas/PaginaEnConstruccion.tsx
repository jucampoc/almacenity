import { Heading } from '@astryxdesign/core/Heading';
import { Construction } from 'lucide-react';
import { TAMANO_ICONO } from '../componentes/iconos';

interface PropiedadesPaginaEnConstruccion {
  titulo: string;
}

export function PaginaEnConstruccion({ titulo }: PropiedadesPaginaEnConstruccion) {
  return (
    <div className="flex flex-col gap-6">
      <Heading level={1}>{titulo}: en construcción</Heading>
      <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
        <Construction size={TAMANO_ICONO.vacio} className="text-texto-suave" aria-hidden="true" />
        <p className="text-cuerpo text-texto-suave">
          Esta sección todavía no está disponible. Pronto podrás usarla desde aquí.
        </p>
      </div>
    </div>
  );
}
