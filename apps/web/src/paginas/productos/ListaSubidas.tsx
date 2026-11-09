import type { EstadoSubida, Subida } from './reglasFotos';

const TEXTOS_ESTADO: Record<EstadoSubida, string> = {
  espera: 'En espera',
  subiendo: 'Subiendo…',
  lista: 'Lista',
  error: 'Error',
};

interface PropiedadesListaSubidas {
  subidas: Subida[];
}

export function ListaSubidas({ subidas }: PropiedadesListaSubidas) {
  return (
    <ul aria-label="Subidas" className="flex flex-col gap-1 text-cuerpo-pequeno">
      {subidas.map(function (subida) {
        return (
          <li key={subida.clave} className="flex justify-between gap-3">
            <span className="truncate text-texto">{subida.nombre}</span>
            <span
              className={
                subida.estado === 'error'
                  ? 'text-error-texto'
                  : subida.estado === 'lista'
                    ? 'text-exito-texto'
                    : 'text-texto-suave'
              }
            >
              {subida.estado === 'error'
                ? `${TEXTOS_ESTADO.error}: ${subida.mensaje ?? ''}`
                : TEXTOS_ESTADO[subida.estado]}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
