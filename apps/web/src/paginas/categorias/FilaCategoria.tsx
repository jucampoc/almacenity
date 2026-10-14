import type { CategoriaConConteo } from '@almacenity/tipos';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  eliminarCategoria,
  moverProductosCategoria,
  renombrarCategoria,
} from '../../api/inventario';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PELIGRO,
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import {
  invalidarCategorias,
  MAXIMO_NOMBRE_CATEGORIA,
  mensajeConflicto,
  rutaProductosDeCategoria,
  textoMovidos,
  textoProductos,
} from './categorias';

type Modo = 'ver' | 'renombrar' | 'eliminar';
type Etapa = 'inactiva' | 'moviendo' | 'eliminando';

interface PropiedadesFila {
  categoria: CategoriaConConteo;
  otras: CategoriaConConteo[];
  alAviso: (avisos: string[]) => void;
}

const CLASES_PANEL =
  'flex flex-col gap-3 rounded-lg border border-borde bg-superficie-elevada p-4 shadow-dialogo';

function Renombrar({
  categoria,
  alTerminar,
  alCancelar,
}: {
  categoria: CategoriaConConteo;
  alTerminar: () => void;
  alCancelar: () => void;
}) {
  const clienteConsultas = useQueryClient();
  const [nombre, asignarNombre] = useState(categoria.nombre);
  const [errorCampo, asignarErrorCampo] = useState('');
  const [error, asignarError] = useState<unknown>(null);
  const [guardando, asignarGuardando] = useState(false);
  const idCampo = `renombrar-categoria-${categoria.id}`;

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!nombre.trim() || guardando) {
      return;
    }
    asignarGuardando(true);
    asignarErrorCampo('');
    asignarError(null);
    try {
      await renombrarCategoria(categoria.id, { nombre: nombre.trim() });
      void invalidarCategorias(clienteConsultas);
      alTerminar();
    } catch (motivo) {
      const conflicto = mensajeConflicto(motivo);
      if (conflicto) {
        asignarErrorCampo(conflicto);
      } else {
        asignarError(motivo);
      }
      asignarGuardando(false);
    }
  }

  return (
    <form
      aria-label={`Renombrar ${categoria.nombre}`}
      onSubmit={guardar}
      onKeyDown={function (evento) {
        if (evento.key === 'Escape') {
          alCancelar();
        }
      }}
      className="flex flex-col gap-3"
    >
      <CampoTexto
        id={idCampo}
        etiqueta="Nombre"
        autoComplete="off"
        autoFocus
        maxLength={MAXIMO_NOMBRE_CATEGORIA}
        error={errorCampo || undefined}
        value={nombre}
        onChange={function (evento) {
          asignarNombre(evento.target.value);
          asignarErrorCampo('');
        }}
      />
      <ErroresApi error={error} />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={guardando || !nombre.trim()}
          className={CLASES_BOTON_PRINCIPAL}
        >
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
        <button type="button" onClick={alCancelar} className={CLASES_BOTON_SECUNDARIO}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function Eliminar({
  categoria,
  otras,
  alAviso,
  alCancelar,
}: {
  categoria: CategoriaConConteo;
  otras: CategoriaConConteo[];
  alAviso: (avisos: string[]) => void;
  alCancelar: () => void;
}) {
  const clienteConsultas = useQueryClient();
  const [destinoId, asignarDestinoId] = useState<number | null>(
    otras.length > 0 ? otras[0].id : null,
  );
  const [etapa, asignarEtapa] = useState<Etapa>('inactiva');
  const [error, asignarError] = useState<unknown>(null);
  const idMensaje = `eliminar-categoria-${categoria.id}`;
  const idDestino = `destino-categoria-${categoria.id}`;
  const ocupada = etapa !== 'inactiva';

  async function eliminar(avisosPrevios: string[]) {
    asignarEtapa('eliminando');
    try {
      await eliminarCategoria(categoria.id);
      alAviso([...avisosPrevios, 'Categoría eliminada']);
      void invalidarCategorias(clienteConsultas);
    } catch (motivo) {
      if (avisosPrevios.length > 0) {
        alAviso(avisosPrevios);
      }
      asignarError(motivo);
      asignarEtapa('inactiva');
      void invalidarCategorias(clienteConsultas);
    }
  }

  async function moverYEliminar() {
    const destino = otras.find(function (opcion) {
      return opcion.id === destinoId;
    });
    if (!destino) {
      return;
    }
    asignarError(null);
    asignarEtapa('moviendo');
    try {
      const resultado = await moverProductosCategoria(categoria.id, {
        categoriaDestinoId: destino.id,
      });
      await eliminar([textoMovidos(resultado.movidos, destino.nombre)]);
    } catch (motivo) {
      asignarError(motivo);
      asignarEtapa('inactiva');
      void invalidarCategorias(clienteConsultas);
    }
  }

  const cancelar = (
    <button
      type="button"
      disabled={ocupada}
      onClick={alCancelar}
      className={CLASES_BOTON_SECUNDARIO}
    >
      Cancelar
    </button>
  );
  const progreso = ocupada && (
    <p role="status" className="text-cuerpo-pequeno text-texto-suave">
      {etapa === 'moviendo' ? 'Moviendo productos…' : 'Eliminando…'}
    </p>
  );

  if (categoria.productos === 0) {
    return (
      <div role="alertdialog" aria-labelledby={idMensaje} className={CLASES_PANEL}>
        <p id={idMensaje} className="text-cuerpo text-texto">
          ¿Eliminar la categoría {categoria.nombre}? Esta acción no se puede deshacer.
        </p>
        <ErroresApi error={error} />
        {progreso}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            disabled={ocupada}
            onClick={function () {
              asignarError(null);
              void eliminar([]);
            }}
            className={CLASES_BOTON_PELIGRO}
          >
            {etapa === 'eliminando' ? 'Eliminando…' : 'Confirmar eliminación'}
          </button>
          {cancelar}
        </div>
      </div>
    );
  }

  if (otras.length === 0) {
    return (
      <div role="alertdialog" aria-labelledby={idMensaje} className={CLASES_PANEL}>
        <p id={idMensaje} className="text-cuerpo text-texto">
          Esta categoría tiene {textoProductos(categoria.productos)} y es la única. Primero crea
          otra categoría para moverlos allí; después podrás eliminar esta.
        </p>
        <div className="flex">{cancelar}</div>
      </div>
    );
  }

  return (
    <div role="alertdialog" aria-labelledby={idMensaje} className={CLASES_PANEL}>
      <p id={idMensaje} className="text-cuerpo text-texto">
        Esta categoría tiene {textoProductos(categoria.productos)}. Para eliminarla, muévelos a:
      </p>
      <div className="flex flex-col gap-1">
        <label htmlFor={idDestino} className={CLASES_ETIQUETA}>
          Categoría de destino
        </label>
        <select
          id={idDestino}
          disabled={ocupada}
          value={destinoId ?? ''}
          onChange={function (evento) {
            asignarDestinoId(Number(evento.target.value));
          }}
          className={CLASES_CONTROL}
        >
          {otras.map(function (opcion) {
            return (
              <option key={opcion.id} value={opcion.id}>
                {opcion.nombre}
              </option>
            );
          })}
        </select>
      </div>
      <ErroresApi error={error} />
      {progreso}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          disabled={ocupada || destinoId === null}
          onClick={function () {
            void moverYEliminar();
          }}
          className={CLASES_BOTON_PELIGRO}
        >
          {etapa === 'moviendo'
            ? 'Moviendo productos…'
            : etapa === 'eliminando'
              ? 'Eliminando…'
              : 'Mover y eliminar'}
        </button>
        {cancelar}
      </div>
    </div>
  );
}

export function FilaCategoria({ categoria, otras, alAviso }: PropiedadesFila) {
  const [modo, asignarModo] = useState<Modo>('ver');
  const conteo =
    categoria.productosActivos === categoria.productos
      ? textoProductos(categoria.productos)
      : `${textoProductos(categoria.productos)} · ${categoria.productosActivos} activos`;

  function volver() {
    asignarModo('ver');
  }

  return (
    <li aria-label={categoria.nombre} className="flex flex-col gap-3 p-4">
      {modo === 'renombrar' ? (
        <Renombrar
          categoria={categoria}
          alCancelar={volver}
          alTerminar={function () {
            alAviso(['Categoría renombrada']);
            volver();
          }}
        />
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-cuerpo-destacado font-semibold text-texto">
              {categoria.nombre}
            </span>
            <Link
              to={rutaProductosDeCategoria(categoria.id)}
              className="inline-flex min-h-12 items-center self-start text-cuerpo-pequeno text-texto-primario underline"
            >
              {conteo}
            </Link>
          </div>
          {modo === 'ver' && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={function () {
                  asignarModo('renombrar');
                }}
                className={CLASES_BOTON_SECUNDARIO}
              >
                <Pencil size={TAMANO_ICONO.control} aria-hidden="true" />
                Renombrar
              </button>
              <button
                type="button"
                onClick={function () {
                  asignarModo('eliminar');
                }}
                className={CLASES_BOTON_PELIGRO}
              >
                <Trash2 size={TAMANO_ICONO.control} aria-hidden="true" />
                Eliminar
              </button>
            </div>
          )}
        </div>
      )}
      {modo === 'eliminar' && (
        <Eliminar categoria={categoria} otras={otras} alAviso={alAviso} alCancelar={volver} />
      )}
    </li>
  );
}
