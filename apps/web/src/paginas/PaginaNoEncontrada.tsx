import { Heading } from '@astryxdesign/core/Heading';
import { EnlaceTexto } from '../componentes/formulario/EnlaceTexto';

export function PaginaNoEncontrada() {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
      <Heading level={1}>Página no encontrada</Heading>
      <p className="text-texto-suave">La dirección que buscas no existe.</p>
      <EnlaceTexto to="/" subrayado className="font-semibold">
        Volver al inicio
      </EnlaceTexto>
    </main>
  );
}
