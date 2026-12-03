import { useState, type FormEvent } from 'react';
import { CampoTexto } from '../formulario/CampoTexto';
import { ErroresApi } from '../formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../formulario/estilos';

interface PropiedadesFormularioCodigoMfa {
  id: string;
  etiqueta: string;
  ayuda?: string;
  textoBoton: string;
  recuperacion?: boolean;
  alEnviar: (codigo: string) => Promise<void>;
}

export function FormularioCodigoMfa({
  id,
  etiqueta,
  ayuda,
  textoBoton,
  recuperacion = false,
  alEnviar,
}: PropiedadesFormularioCodigoMfa) {
  const [codigo, asignarCodigo] = useState('');
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarError(null);
    asignarEnviando(true);
    try {
      await alEnviar(codigo.trim());
    } catch (motivo) {
      asignarError(motivo);
      asignarCodigo('');
    } finally {
      asignarEnviando(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={function (evento) {
        void enviar(evento);
      }}
    >
      <CampoTexto
        id={id}
        etiqueta={etiqueta}
        ayuda={ayuda}
        name="codigo"
        autoComplete={recuperacion ? 'off' : 'one-time-code'}
        inputMode={recuperacion ? 'text' : 'numeric'}
        autoCapitalize={recuperacion ? 'characters' : 'none'}
        spellCheck={false}
        required
        maxLength={64}
        value={codigo}
        onChange={function (evento) {
          asignarCodigo(evento.target.value);
        }}
      />
      <ErroresApi error={error} />
      <button type="submit" disabled={enviando} className={CLASES_BOTON_PRINCIPAL}>
        {enviando ? 'Comprobando…' : textoBoton}
      </button>
    </form>
  );
}
