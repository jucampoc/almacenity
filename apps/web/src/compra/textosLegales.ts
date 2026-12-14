import type { TextoLegal } from '@almacenity/tipos';

export function versionDe(textos: TextoLegal[], finalidad: TextoLegal['finalidad']): string {
  return (
    textos.find(function (texto) {
      return texto.finalidad === finalidad;
    })?.version ?? ''
  );
}
