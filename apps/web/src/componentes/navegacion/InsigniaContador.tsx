const MAXIMO_VISIBLE = 99;

interface PropiedadesInsigniaContador {
  total: number;
  singular: string;
  plural: string;
}

export function InsigniaContador({ total, singular, plural }: PropiedadesInsigniaContador) {
  if (total <= 0) {
    return null;
  }
  return (
    <>
      <span
        aria-hidden="true"
        className="inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-peligro px-1.5 text-etiqueta font-bold text-on-peligro tabular-nums"
      >
        {total > MAXIMO_VISIBLE ? `${MAXIMO_VISIBLE}+` : total}
      </span>
      <span className="sr-only">{`, ${total} ${total === 1 ? singular : plural}`}</span>
    </>
  );
}
