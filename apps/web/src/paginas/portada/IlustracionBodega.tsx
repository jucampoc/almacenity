type TonoCaja = 'azul' | 'verde';

interface CajaEstante {
  x: number;
  base: number;
  ancho: number;
  alto: number;
  tono: TonoCaja;
}

const CLASES_TONO: Record<TonoCaja, string> = {
  azul: 'fill-primario',
  verde: 'fill-acento',
};

const ANCHO_CINTA = 18;
const ALTO_CINTA = 22;
const ALTURAS_ESTANTES = [136, 248, 360];

const CAJAS: CajaEstante[] = [
  { x: 64, base: 360, ancho: 92, alto: 68, tono: 'azul' },
  { x: 168, base: 360, ancho: 92, alto: 84, tono: 'verde' },
  { x: 272, base: 360, ancho: 72, alto: 56, tono: 'azul' },
  { x: 356, base: 360, ancho: 68, alto: 74, tono: 'azul' },
  { x: 64, base: 248, ancho: 72, alto: 60, tono: 'verde' },
  { x: 148, base: 248, ancho: 96, alto: 78, tono: 'azul' },
  { x: 256, base: 248, ancho: 84, alto: 64, tono: 'verde' },
  { x: 64, base: 136, ancho: 88, alto: 76, tono: 'azul' },
  { x: 164, base: 136, ancho: 76, alto: 60, tono: 'verde' },
];

export function IlustracionBodega() {
  return (
    <svg
      viewBox="0 0 480 400"
      width={480}
      height={400}
      aria-hidden="true"
      focusable="false"
      className="h-auto w-full"
    >
      <rect x="36" y="24" width="12" height="360" rx="6" className="fill-primario-presionado" />
      <rect x="432" y="24" width="12" height="360" rx="6" className="fill-primario-presionado" />
      {ALTURAS_ESTANTES.map(function (altura) {
        return (
          <rect
            key={altura}
            x="36"
            y={altura}
            width="408"
            height="12"
            rx="6"
            className="fill-primario-presionado"
          />
        );
      })}
      {CAJAS.map(function (caja) {
        const superior = caja.base - caja.alto;
        return (
          <g key={`${caja.x}-${caja.base}`} data-caja>
            <rect
              x={caja.x}
              y={superior}
              width={caja.ancho}
              height={caja.alto}
              rx="8"
              className={CLASES_TONO[caja.tono]}
            />
            <rect
              x={caja.x + (caja.ancho - ANCHO_CINTA) / 2}
              y={superior}
              width={ANCHO_CINTA}
              height={ALTO_CINTA}
              rx="3"
              className="fill-primario-presionado opacity-60"
            />
          </g>
        );
      })}
      <path
        data-visto
        d="M304 74 L334 104 L398 36"
        pathLength={1}
        strokeWidth="24"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="fill-none stroke-magenta"
      />
    </svg>
  );
}
