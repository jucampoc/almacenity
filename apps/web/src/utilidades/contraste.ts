const BLANCO = '#ffffff';
const NEGRO = '#000000';
const LUMINANCIA_DE_CORTE = 0.179;

function canalLineal(valor: number): number {
  const canal = valor / 255;
  return canal <= 0.04045 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4;
}

export function luminancia(color: string): number {
  const valor = Number.parseInt(color.slice(1), 16);
  return (
    0.2126 * canalLineal((valor >> 16) & 255) +
    0.7152 * canalLineal((valor >> 8) & 255) +
    0.0722 * canalLineal(valor & 255)
  );
}

export function colorDeTexto(fondo: string): string {
  return luminancia(fondo) > LUMINANCIA_DE_CORTE ? NEGRO : BLANCO;
}
