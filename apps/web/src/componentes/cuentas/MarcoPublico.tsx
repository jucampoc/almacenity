import { BotonTemaEsquina } from '../BotonTema';
import { Heading } from '@astryxdesign/core/Heading';
import type { ReactNode } from 'react';
import { rutaIniciarSesion } from '../../sesion/almacenamiento';
import { EnlaceTexto } from '../formulario/EnlaceTexto';

interface PropiedadesMarcoPublico {
  titulo: string;
  descripcion?: string;
  codigoEmpresa?: string;
  children: ReactNode;
}

export function MarcoPublico({
  titulo,
  descripcion,
  codigoEmpresa = '',
  children,
}: PropiedadesMarcoPublico) {
  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-fondo px-4 py-16">
      <BotonTemaEsquina />
      <div className="flex w-full max-w-md flex-col gap-4 rounded-lg border border-borde bg-superficie p-6">
        <img
          src="/logo-completo.webp"
          alt="Almacenity"
          width={120}
          height={96}
          className="mx-auto rounded-lg"
        />
        <Heading level={1} className="text-center">
          {titulo}
        </Heading>
        {descripcion && (
          <p className="text-center text-cuerpo-pequeno text-texto-suave">{descripcion}</p>
        )}
        {children}
        <EnlaceTexto
          to={rutaIniciarSesion(codigoEmpresa)}
          subrayado
          className="flex min-h-control justify-center text-cuerpo font-semibold"
        >
          Ir a «Iniciar sesión»
        </EnlaceTexto>
      </div>
    </main>
  );
}
