import { Heading } from '@astryxdesign/core/Heading';
import type { AutorCambioContacto, CambioContactoReclamo } from '@almacenity/tipos';
import { Etiqueta } from '../../componentes/Etiqueta';
import { formatearFechaHora } from '../../utilidades/fechas';
import { CLASES_TARJETA } from './textos';

const TEXTO_AUTOR: Record<AutorCambioContacto, string> = {
  titular: 'La cuenta vinculada',
  personal: 'Personal de la empresa',
  desconocido: 'Sin autor registrado',
};

export function CambiosContacto({ cambios }: { cambios: CambioContactoReclamo[] }) {
  if (cambios.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="titulo-cambios-contacto" className={CLASES_TARJETA}>
      <Heading level={2} id="titulo-cambios-contacto" className="text-subtitulo font-semibold">
        Cambios del correo de contacto
      </Heading>
      <p className="text-cuerpo text-texto-suave">
        Una prueba anterior al último cambio no sirve. Los correos se muestran recortados.
      </p>
      <ol className="flex flex-col gap-4">
        {cambios.map(function (cambio) {
          return (
            <li
              key={cambio.id}
              className="flex flex-col gap-1 border-t border-borde pt-4 first:border-t-0 first:pt-0"
            >
              <p className="break-words text-cuerpo text-texto">
                De {cambio.anterior ?? 'ninguno'} a {cambio.nuevo ?? 'ninguno'}
              </p>
              <p className="text-cuerpo-pequeno text-texto-suave">
                {TEXTO_AUTOR[cambio.autor]}, {formatearFechaHora(cambio.cambiadoEn)}
              </p>
              {cambio.duranteReclamo && (
                <div>
                  <Etiqueta variante="advertencia">Durante un reclamo</Etiqueta>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
