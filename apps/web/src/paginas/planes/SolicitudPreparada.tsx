import { Heading } from '@astryxdesign/core/Heading';
import { Mail, MessageCircle } from 'lucide-react';
import { useState, type Ref } from 'react';
import { AnclaBoton } from '../../componentes/formulario/AnclaBoton';
import { Boton } from '../../componentes/formulario/Boton';
import { AvisoExito } from '../../componentes/AvisoExito';
import type { ContactoComercial } from '../portada/contenido';
import { enlaceDeEnvio } from './solicitud';

type ResultadoCopia = { texto: string; copiado: boolean };

interface PropiedadesSolicitudPreparada {
  contacto: ContactoComercial | null;
  texto: string;
  ref: Ref<HTMLDivElement>;
}

function EnlaceEnvio({ contacto, texto }: { contacto: ContactoComercial; texto: string }) {
  const esWhatsapp = contacto.canal === 'whatsapp';
  const Icono = esWhatsapp ? MessageCircle : Mail;
  return (
    <AnclaBoton
      href={enlaceDeEnvio(contacto, texto)}
      target={esWhatsapp ? '_blank' : undefined}
      rel="noopener noreferrer"
      variante="principal"
      icono={Icono}
    >
      {esWhatsapp ? 'Abrir en WhatsApp' : 'Abrir en mi correo'}
    </AnclaBoton>
  );
}

export function SolicitudPreparada({ contacto, texto, ref }: PropiedadesSolicitudPreparada) {
  const [copia, asignarCopia] = useState<ResultadoCopia | null>(null);
  const copiaVigente = copia?.texto === texto ? copia : null;

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      asignarCopia({ texto, copiado: true });
    } catch {
      asignarCopia({ texto, copiado: false });
    }
  }

  return (
    <div
      ref={ref}
      tabIndex={-1}
      aria-labelledby="titulo-solicitud-preparada"
      role="group"
      className="flex scroll-mt-20 flex-col gap-4 border-t border-borde pt-6"
    >
      <div className="flex flex-col gap-1">
        <Heading level={3} id="titulo-solicitud-preparada" className="text-subtitulo">
          Tu mensaje está listo, pero no se ha enviado
        </Heading>
        <p className="text-cuerpo text-texto-suave">
          {contacto
            ? 'Revísalo y ábrelo en tu aplicación para enviarlo.'
            : 'Cópialo y guárdalo hasta que haya un canal de contacto publicado.'}
        </p>
      </div>
      <p className="rounded-md bg-fondo p-4 text-cuerpo break-words whitespace-pre-wrap text-texto">
        {texto}
      </p>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {contacto && <EnlaceEnvio contacto={contacto} texto={texto} />}
        <Boton
          onClick={function () {
            void copiar();
          }}
          variante="secundario"
        >
          Copiar mensaje
        </Boton>
      </div>
      {copiaVigente?.copiado && <AvisoExito mensaje="Mensaje copiado" />}
      {copiaVigente && !copiaVigente.copiado && (
        <p role="alert" className="text-cuerpo text-error-texto">
          No pudimos copiarlo. Selecciona el texto y cópialo tú.
        </p>
      )}
    </div>
  );
}
