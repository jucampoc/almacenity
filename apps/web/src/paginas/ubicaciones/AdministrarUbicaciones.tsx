import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import type { CuartoConCajas, UbicacionConConteo } from '@almacenity/tipos';
import {
  clavesInventario,
  crearCuarto,
  crearUbicacion,
  editarUbicacion,
  listarCuartos,
  listarUbicaciones,
  renombrarCuarto,
} from '../../api/inventario';
import { AvisoExito } from '../../componentes/AvisoExito';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { MensajeError } from '../../componentes/MensajeError';
import {
  CLASES_BOTON_SECUNDARIO,
  CLASES_BOTON_TEXTO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { invalidarUbicaciones, textoCajas } from './administracion';
import { FormularioNombre } from './FormularioNombre';

interface PropiedadesCaja {
  ubicacion: UbicacionConConteo;
  cuartos: CuartoConCajas[];
  cuartoActual: CuartoConCajas;
  alAviso: (aviso: string) => void;
}

function CajaEditable({ ubicacion, cuartos, cuartoActual, alAviso }: PropiedadesCaja) {
  const clienteConsultas = useQueryClient();
  const [editando, asignarEditando] = useState(false);
  const [cuartoId, asignarCuartoId] = useState(cuartoActual.id);
  const idCuarto = `cuarto-caja-${ubicacion.id}`;

  return (
    <li aria-label={ubicacion.caja} className="flex flex-col gap-2 py-3">
      {editando ? (
        <FormularioNombre
          id={`caja-${ubicacion.id}`}
          nombreFormulario={`Editar ${ubicacion.caja}`}
          etiqueta="Nombre de la caja"
          valorInicial={ubicacion.caja}
          textoBoton="Guardar caja"
          textoGuardando="Guardando…"
          alGuardar={async function (caja) {
            await editarUbicacion(ubicacion.id, { cuartoId, caja });
            asignarEditando(false);
            alAviso('Caja actualizada');
            void invalidarUbicaciones(clienteConsultas);
          }}
          alCancelar={function () {
            asignarCuartoId(cuartoActual.id);
            asignarEditando(false);
          }}
        >
          <div className="flex flex-col gap-1">
            <label htmlFor={idCuarto} className={CLASES_ETIQUETA}>
              Cuarto
            </label>
            <select
              id={idCuarto}
              value={cuartoId}
              onChange={function (evento) {
                asignarCuartoId(Number(evento.target.value));
              }}
              className={CLASES_CONTROL}
            >
              {cuartos.map(function (cuarto) {
                return (
                  <option key={cuarto.id} value={cuarto.id}>
                    {cuarto.nombre}
                  </option>
                );
              })}
            </select>
          </div>
        </FormularioNombre>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col">
            <span className="font-medium break-words text-texto">{ubicacion.caja}</span>
            <span className="text-cuerpo-pequeno text-texto-suave">
              {ubicacion.productos} {ubicacion.productos === 1 ? 'producto' : 'productos'}
            </span>
          </div>
          <button
            type="button"
            aria-label={`Editar ${ubicacion.caja} de ${cuartoActual.nombre}`}
            onClick={function () {
              asignarEditando(true);
            }}
            className={`${CLASES_BOTON_TEXTO} min-h-12`}
          >
            <Pencil size={TAMANO_ICONO.control} aria-hidden="true" />
            Editar
          </button>
        </div>
      )}
    </li>
  );
}

interface PropiedadesCuarto {
  cuarto: CuartoConCajas;
  cuartos: CuartoConCajas[];
  cajas: UbicacionConConteo[];
  alAviso: (aviso: string) => void;
}

function CuartoEditable({ cuarto, cuartos, cajas, alAviso }: PropiedadesCuarto) {
  const clienteConsultas = useQueryClient();
  const [renombrando, asignarRenombrando] = useState(false);
  const [creandoCaja, asignarCreandoCaja] = useState(false);

  return (
    <section
      aria-label={cuarto.nombre}
      className="flex h-full min-w-0 flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
    >
      {renombrando ? (
        <FormularioNombre
          id={`cuarto-${cuarto.id}`}
          nombreFormulario={`Renombrar ${cuarto.nombre}`}
          etiqueta="Nombre del cuarto"
          valorInicial={cuarto.nombre}
          textoBoton="Guardar cuarto"
          textoGuardando="Guardando…"
          alGuardar={async function (nombre) {
            await renombrarCuarto(cuarto.id, { nombre });
            asignarRenombrando(false);
            alAviso('Cuarto renombrado');
            void invalidarUbicaciones(clienteConsultas);
          }}
          alCancelar={function () {
            asignarRenombrando(false);
          }}
        />
      ) : (
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col">
            <h2 className="text-cuerpo-destacado font-semibold break-words text-texto">
              {cuarto.nombre}
            </h2>
            <span className="text-cuerpo-pequeno text-texto-suave">{textoCajas(cuarto.cajas)}</span>
          </div>
          <button
            type="button"
            aria-label={`Renombrar ${cuarto.nombre}`}
            onClick={function () {
              asignarRenombrando(true);
            }}
            className={`${CLASES_BOTON_TEXTO} min-h-12`}
          >
            <Pencil size={TAMANO_ICONO.control} aria-hidden="true" />
            Renombrar
          </button>
        </div>
      )}
      {cajas.length > 0 ? (
        <div
          role="region"
          aria-label={`Cajas de ${cuarto.nombre}, desplazable`}
          tabIndex={0}
          className="max-h-72 overflow-y-auto rounded-md border border-borde px-3"
        >
          <ul aria-label={`Cajas de ${cuarto.nombre}`} className="divide-y divide-borde">
            {cajas.map(function (ubicacion) {
              return (
                <CajaEditable
                  key={ubicacion.id}
                  ubicacion={ubicacion}
                  cuartos={cuartos}
                  cuartoActual={cuarto}
                  alAviso={alAviso}
                />
              );
            })}
          </ul>
        </div>
      ) : (
        <p className="text-cuerpo-pequeno text-texto-suave">Este cuarto todavía no tiene cajas.</p>
      )}
      <div className="mt-auto">
        {creandoCaja ? (
          <FormularioNombre
            id={`nueva-caja-${cuarto.id}`}
            nombreFormulario={`Nueva caja en ${cuarto.nombre}`}
            etiqueta="Nueva caja"
            textoBoton="Agregar caja"
            textoGuardando="Agregando…"
            alGuardar={async function (caja) {
              await crearUbicacion({ cuartoId: cuarto.id, caja });
              asignarCreandoCaja(false);
              alAviso('Caja creada');
              void invalidarUbicaciones(clienteConsultas);
            }}
            alCancelar={function () {
              asignarCreandoCaja(false);
            }}
          />
        ) : (
          <button
            type="button"
            aria-label={`Nueva caja en ${cuarto.nombre}`}
            onClick={function () {
              asignarCreandoCaja(true);
            }}
            className={`${CLASES_BOTON_SECUNDARIO} w-full sm:w-auto`}
          >
            <Plus size={TAMANO_ICONO.control} aria-hidden="true" />
            Nueva caja
          </button>
        )}
      </div>
    </section>
  );
}

export function AdministrarUbicaciones() {
  const clienteConsultas = useQueryClient();
  const [aviso, asignarAviso] = useState('');
  const cuartos = useQuery({ queryKey: clavesInventario.cuartos, queryFn: listarCuartos });
  const ubicaciones = useQuery({
    queryKey: clavesInventario.ubicaciones,
    queryFn: listarUbicaciones,
  });

  let contenido;
  if (cuartos.isPending || ubicaciones.isPending) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando cuartos…
      </p>
    );
  } else if (cuartos.isError || ubicaciones.isError) {
    contenido = (
      <MensajeError
        error={cuartos.error ?? ubicaciones.error}
        alReintentar={function () {
          void cuartos.refetch();
          void ubicaciones.refetch();
        }}
      />
    );
  } else if (cuartos.data.length === 0) {
    contenido = <EstadoVacio mensaje="Todavía no hay cuartos. Crea el primero arriba." />;
  } else {
    contenido = (
      <div className="grid grid-cols-1 items-stretch gap-3 @3xl:grid-cols-2 @6xl:grid-cols-3">
        {cuartos.data.map(function (cuarto) {
          return (
            <CuartoEditable
              key={cuarto.id}
              cuarto={cuarto}
              cuartos={cuartos.data}
              cajas={ubicaciones.data.filter(function (ubicacion) {
                return ubicacion.cuarto === cuarto.nombre;
              })}
              alAviso={asignarAviso}
            />
          );
        })}
      </div>
    );
  }

  return (
    <div className="@container flex flex-col gap-4">
      <div className="w-full rounded-lg border border-borde bg-superficie p-4 sm:max-w-xl">
        <FormularioNombre
          id="nuevo-cuarto"
          nombreFormulario="Crear cuarto"
          etiqueta="Nuevo cuarto"
          textoBoton="Crear cuarto"
          textoGuardando="Creando…"
          alGuardar={async function (nombre) {
            await crearCuarto({ nombre });
            asignarAviso('Cuarto creado');
            void invalidarUbicaciones(clienteConsultas);
          }}
        />
      </div>
      {aviso && <AvisoExito mensaje={aviso} />}
      {contenido}
    </div>
  );
}
