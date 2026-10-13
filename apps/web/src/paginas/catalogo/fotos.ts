import type { FotoCatalogo } from '@almacenity/tipos';

export function fotosParaVariante(
  fotos: FotoCatalogo[],
  varianteId: number | null,
): FotoCatalogo[] {
  if (varianteId === null) {
    return fotos;
  }
  const propias = fotos.filter(function (foto) {
    return foto.varianteId === varianteId;
  });
  if (propias.length > 0) {
    return propias;
  }
  return fotos.filter(function (foto) {
    return foto.varianteId === null;
  });
}
