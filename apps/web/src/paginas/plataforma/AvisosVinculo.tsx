import type { AvisoVinculo } from '@almacenity/tipos';
import { Etiqueta } from '../../componentes/Etiqueta';
import { formatearFechaHora } from '../../utilidades/fechas';
import {
  CLASES_TARJETA,
  TEXTO_ESTADO_AVISO,
  TEXTO_FALLO_AVISO,
  TEXTO_TIPO_AVISO,
  VARIANTE_ESTADO_AVISO,
} from './textos';

interface PropiedadesAvisosVinculo {
  avisos: AvisoVinculo[];
  nota: string;
}

export function AvisosVinculo({ avisos, nota }: PropiedadesAvisosVinculo) {
  if (avisos.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="titulo-avisos" className={CLASES_TARJETA}>
      <h2 id="titulo-avisos" className="text-subtitulo font-semibold text-texto">
        Avisos por correo
      </h2>
      <p className="text-cuerpo text-texto-suave">{nota}</p>
      <ul className="flex flex-col gap-4">
        {avisos.map(function (aviso) {
          return (
            <li
              key={aviso.tipo}
              className="flex flex-col gap-1 border-t border-borde pt-4 first:border-t-0 first:pt-0"
            >
              <p className="flex flex-wrap items-center gap-2 text-cuerpo text-texto">
                {TEXTO_TIPO_AVISO[aviso.tipo]}
                <Etiqueta variante={VARIANTE_ESTADO_AVISO[aviso.estado]}>
                  {TEXTO_ESTADO_AVISO[aviso.estado]}
                </Etiqueta>
              </p>
              <p className="text-cuerpo-pequeno text-texto-suave">
                Intentos: {aviso.intentos}
                {aviso.resueltoEn && `, ${formatearFechaHora(aviso.resueltoEn)}`}
                {aviso.fallo && `. ${TEXTO_FALLO_AVISO[aviso.fallo]}`}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
