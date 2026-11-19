import { useState, type FormEvent, type ReactNode } from 'react';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { MAXIMO_NOMBRE_UBICACION, mensajeConflicto } from './administracion';

interface PropiedadesFormularioNombre {
  id: string;
  nombreFormulario: string;
  etiqueta: string;
  valorInicial?: string;
  textoBoton: string;
  textoGuardando: string;
  alGuardar: (nombre: string) => Promise<void>;
  alCancelar?: () => void;
  children?: ReactNode;
}

export function FormularioNombre({
  id,
  nombreFormulario,
  etiqueta,
  valorInicial = '',
  textoBoton,
  textoGuardando,
  alGuardar,
  alCancelar,
  children,
}: PropiedadesFormularioNombre) {
  const [nombre, asignarNombre] = useState(valorInicial);
  const [errorCampo, asignarErrorCampo] = useState('');
  const [error, asignarError] = useState<unknown>(null);
  const [guardando, asignarGuardando] = useState(false);

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!nombre.trim() || guardando) {
      return;
    }
    asignarGuardando(true);
    asignarErrorCampo('');
    asignarError(null);
    try {
      await alGuardar(nombre.trim());
      if (!alCancelar) {
        asignarNombre('');
      }
    } catch (motivo) {
      const conflicto = mensajeConflicto(motivo);
      if (conflicto) {
        asignarErrorCampo(conflicto);
      } else {
        asignarError(motivo);
      }
    } finally {
      asignarGuardando(false);
    }
  }

  return (
    <form aria-label={nombreFormulario} onSubmit={guardar} className="flex flex-col gap-2">
      <CampoTexto
        id={id}
        etiqueta={etiqueta}
        autoComplete="off"
        maxLength={MAXIMO_NOMBRE_UBICACION}
        error={errorCampo || undefined}
        value={nombre}
        onChange={function (evento) {
          asignarNombre(evento.target.value);
          asignarErrorCampo('');
        }}
      />
      {children}
      <ErroresApi error={error} />
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={guardando || !nombre.trim()}
          className={CLASES_BOTON_PRINCIPAL}
        >
          {guardando ? textoGuardando : textoBoton}
        </button>
        {alCancelar && (
          <button type="button" onClick={alCancelar} className={CLASES_BOTON_SECUNDARIO}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
