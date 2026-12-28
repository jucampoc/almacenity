import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Boton } from '../../componentes/formulario/Boton';
import { crearCategoria } from '../../api/inventario';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { invalidarCategorias, MAXIMO_NOMBRE_CATEGORIA, mensajeConflicto } from './categorias';

interface PropiedadesFormularioNuevaCategoria {
  alCrear: (aviso: string) => void;
}

export function FormularioNuevaCategoria({ alCrear }: PropiedadesFormularioNuevaCategoria) {
  const clienteConsultas = useQueryClient();
  const [nombre, asignarNombre] = useState('');
  const [errorCampo, asignarErrorCampo] = useState('');
  const [error, asignarError] = useState<unknown>(null);
  const [guardando, asignarGuardando] = useState(false);

  async function crear(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!nombre.trim() || guardando) {
      return;
    }
    asignarGuardando(true);
    asignarErrorCampo('');
    asignarError(null);
    try {
      await crearCategoria({ nombre: nombre.trim() });
      asignarNombre('');
      alCrear('Categoría creada');
      void invalidarCategorias(clienteConsultas);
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
    <form
      aria-label="Crear categoría"
      onSubmit={crear}
      className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="flex-1">
          <CampoTexto
            id="nueva-categoria"
            etiqueta="Nueva categoría"
            autoComplete="off"
            maxLength={MAXIMO_NOMBRE_CATEGORIA}
            error={errorCampo || undefined}
            value={nombre}
            onChange={function (evento) {
              asignarNombre(evento.target.value);
              asignarErrorCampo('');
            }}
          />
        </div>
        <Boton
          type="submit"
          disabled={guardando || !nombre.trim()}
          variante="principal"
          icono={Plus}
          className="sm:mt-8"
        >
          {guardando ? 'Creando…' : 'Crear'}
        </Boton>
      </div>
      <ErroresApi error={error} />
    </form>
  );
}
