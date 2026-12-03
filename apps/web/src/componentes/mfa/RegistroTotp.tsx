import { ExternalLink } from 'lucide-react';
import type { RegistroTotpCuenta } from '@almacenity/tipos';
import { CLASES_BOTON_TEXTO } from '../formulario/estilos';
import { TAMANO_ICONO } from '../iconos';
import { FormularioCodigoMfa } from './FormularioCodigoMfa';
import { secretoEnGrupos } from './formato';

interface PropiedadesRegistroTotp {
  registro: RegistroTotpCuenta;
  alConfirmar: (codigo: string) => Promise<void>;
}

export function RegistroTotp({ registro, alConfirmar }: PropiedadesRegistroTotp) {
  return (
    <div className="flex flex-col gap-4">
      <ol className="flex list-decimal flex-col gap-2 pl-5 text-cuerpo text-texto">
        <li>
          Abre tu app de autenticación y agrega una cuenta nueva con esta clave, o usa el enlace si
          la app está en este dispositivo.
        </li>
        <li>Escribe el código de seis dígitos que muestra la app.</li>
      </ol>
      <div className="flex flex-col gap-1 rounded-md border border-borde bg-fondo p-3">
        <p className="text-cuerpo-pequeno text-texto-suave">Clave para la app</p>
        <p className="font-mono text-cuerpo-destacado break-all text-texto" translate="no">
          {secretoEnGrupos(registro.secreto)}
        </p>
        <a href={registro.uri} className={`${CLASES_BOTON_TEXTO} -ml-2 self-start`}>
          <ExternalLink size={TAMANO_ICONO.control} aria-hidden="true" />
          Abrir en la app de autenticación
        </a>
      </div>
      <FormularioCodigoMfa
        id="codigo-totp-nuevo"
        etiqueta="Código de la app"
        textoBoton="Confirmar"
        alEnviar={alConfirmar}
      />
    </div>
  );
}
