import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import type { ProductoResumen, SolicitudAsignarUbicacion } from '@almacenity/tipos';
import {
  asignarUbicacion,
  clavesInventario,
  invalidarProductosYAlertas,
  listarUbicaciones,
  quitarUbicacion,
} from '../../api/inventario';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PELIGRO,
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { guardarUltimaUbicacion, leerUltimaUbicacion } from '../../utilidades/ultimaUbicacion';
import { sugerirCajas, sugerirCuartos, textoUbicacion } from './sugerencias';

const LONGITUD_MAXIMA = 40;

interface PropiedadesAsignarUbicacion {
  producto: ProductoResumen;
  alTerminar: (mensaje: string) => void;
  alCancelar: () => void;
}

interface PropiedadesCampo {
  id: string;
  etiqueta: string;
  valor: string;
  sugerencias: string[];
  error?: string;
  alCambiar: (valor: string) => void;
}

function CampoConSugerencias({
  id,
  etiqueta,
  valor,
  sugerencias,
  error,
  alCambiar,
}: PropiedadesCampo) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={CLASES_ETIQUETA}>
        {etiqueta}
      </label>
      <input
        id={id}
        list={`${id}-sugerencias`}
        maxLength={LONGITUD_MAXIMA}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        value={valor}
        onChange={function (evento) {
          alCambiar(evento.target.value);
        }}
        className={CLASES_CONTROL}
      />
      <datalist id={`${id}-sugerencias`}>
        {sugerencias.map(function (sugerencia) {
          return <option key={sugerencia} value={sugerencia} />;
        })}
      </datalist>
      {error && (
        <p id={`${id}-error`} className="text-cuerpo-pequeno text-error-texto">
          {error}
        </p>
      )}
    </div>
  );
}

export function AsignarUbicacion({
  producto,
  alTerminar,
  alCancelar,
}: PropiedadesAsignarUbicacion) {
  const clienteConsultas = useQueryClient();
  const idPanel = useId();
  const [ultima] = useState(leerUltimaUbicacion);
  const [cuarto, asignarCuarto] = useState('');
  const [caja, asignarCaja] = useState('');
  const [errores, asignarErrores] = useState<{ cuarto?: string; caja?: string }>({});
  const [confirmandoQuitar, asignarConfirmandoQuitar] = useState(false);
  const ubicaciones = useQuery({
    queryKey: clavesInventario.ubicaciones,
    queryFn: listarUbicaciones,
  });
  const existentes = ubicaciones.data ?? [];

  async function invalidar() {
    await Promise.all([
      invalidarProductosYAlertas(clienteConsultas),
      clienteConsultas.invalidateQueries({ queryKey: clavesInventario.ubicaciones }),
    ]);
  }

  const asignacion = useMutation({
    mutationFn: function (solicitud: SolicitudAsignarUbicacion) {
      return asignarUbicacion(producto.id, solicitud);
    },
    onSuccess: async function (actualizado) {
      const ubicacion = actualizado.ubicacion as SolicitudAsignarUbicacion;
      guardarUltimaUbicacion({ cuarto: ubicacion.cuarto, caja: ubicacion.caja });
      await invalidar();
      alTerminar(`Producto ubicado en ${textoUbicacion(ubicacion)}`);
    },
  });

  const quitada = useMutation({
    mutationFn: function () {
      return quitarUbicacion(producto.id);
    },
    onSuccess: async function () {
      await invalidar();
      alTerminar('Ubicación quitada');
    },
  });

  const ocupado = asignacion.isPending || quitada.isPending;

  function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const nuevosErrores: { cuarto?: string; caja?: string } = {};
    if (cuarto.trim() === '') {
      nuevosErrores.cuarto = 'Escribe el cuarto';
    }
    if (caja.trim() === '') {
      nuevosErrores.caja = 'Escribe la caja';
    }
    asignarErrores(nuevosErrores);
    if (nuevosErrores.cuarto || nuevosErrores.caja) {
      return;
    }
    asignacion.mutate({ cuarto, caja });
  }

  return (
    <form
      onSubmit={guardar}
      noValidate
      aria-labelledby={idPanel}
      className="flex flex-col gap-3 rounded-md border border-borde bg-fondo p-3"
    >
      <h3 id={idPanel} className="font-semibold text-texto">
        Ubicación de {producto.nombre}
      </h3>
      {ultima && (
        <button
          type="button"
          disabled={ocupado}
          onClick={function () {
            asignacion.mutate(ultima);
          }}
          className={`${CLASES_BOTON_PRINCIPAL} w-full`}
        >
          Usar {textoUbicacion(ultima)}
        </button>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <CampoConSugerencias
          id={`${idPanel}-cuarto`}
          etiqueta="Cuarto"
          valor={cuarto}
          sugerencias={sugerirCuartos(existentes)}
          error={errores.cuarto}
          alCambiar={asignarCuarto}
        />
        <CampoConSugerencias
          id={`${idPanel}-caja`}
          etiqueta="Caja"
          valor={caja}
          sugerencias={sugerirCajas(existentes, cuarto)}
          error={errores.caja}
          alCambiar={asignarCaja}
        />
      </div>
      <ErroresApi error={asignacion.error ?? quitada.error} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={ocupado} className={CLASES_BOTON_PRINCIPAL}>
          {asignacion.isPending ? 'Guardando…' : 'Guardar ubicación'}
        </button>
        <button type="button" onClick={alCancelar} className={CLASES_BOTON_SECUNDARIO}>
          Cancelar
        </button>
      </div>
      {producto.ubicacion &&
        (confirmandoQuitar ? (
          <div
            role="alertdialog"
            aria-labelledby={`${idPanel}-quitar`}
            className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie-elevada p-4 shadow-dialogo"
          >
            <p id={`${idPanel}-quitar`} className="text-cuerpo text-texto">
              {producto.nombre} quedará sin ubicación.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={ocupado}
                onClick={function () {
                  quitada.mutate();
                }}
                className={CLASES_BOTON_PELIGRO}
              >
                Confirmar
              </button>
              <button
                type="button"
                onClick={function () {
                  asignarConfirmandoQuitar(false);
                }}
                className={CLASES_BOTON_SECUNDARIO}
              >
                No quitar
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={function () {
              asignarConfirmandoQuitar(true);
            }}
            className="-ml-2 inline-flex min-h-10 items-center gap-2 self-start rounded-sm px-2 text-boton text-error-texto hover:underline"
          >
            Quitar ubicación
          </button>
        ))}
    </form>
  );
}
