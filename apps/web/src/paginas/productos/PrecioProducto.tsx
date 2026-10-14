import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { EstadoPrecio, PrecioHistorial, ProductoDetalle } from '@almacenity/tipos';
import {
  cancelarPrecio,
  clavesInventario,
  listarPrecios,
  programarPrecio,
} from '../../api/inventario';
import { AvisoExito } from '../../componentes/AvisoExito';
import { Etiqueta, type VarianteEtiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { CampoMonto } from '../../componentes/formulario/CampoMonto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PELIGRO,
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_BOTON_TEXTO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import {
  formatearFecha,
  formatearFechaHora,
  formatearFechaLarga,
  hoyEnZona,
  iniciaAMedianoche,
} from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { interpretarMonto } from '../../utilidades/montos';

const MENSAJE_PRECIO_INVALIDO = 'Escribe un precio válido, por ejemplo 12.500 o 12.500,50';

const ESTADOS: Record<EstadoPrecio, { texto: string; variante: VarianteEtiqueta }> = {
  vigente: { texto: 'Vigente', variante: 'exito' },
  programado: { texto: 'Programado', variante: 'informacion' },
  anterior: { texto: 'Anterior', variante: 'neutra' },
};

function formatearInicio(vigenteDesde: string): string {
  return iniciaAMedianoche(vigenteDesde)
    ? formatearFecha(vigenteDesde)
    : formatearFechaHora(vigenteDesde);
}

interface PropiedadesPrecio {
  producto: ProductoDetalle;
}

interface PropiedadesPrecioProducto extends PropiedadesPrecio {
  editable?: boolean;
}

function HistorialPrecios({ producto }: PropiedadesPrecio) {
  const [abierto, asignarAbierto] = useState(false);
  const consulta = useQuery({
    queryKey: clavesInventario.preciosProducto(producto.id),
    queryFn: function () {
      return listarPrecios(producto.id);
    },
    enabled: abierto,
  });

  let contenido = null;
  if (abierto && consulta.isPending) {
    contenido = (
      <p role="status" className="text-cuerpo-pequeno text-texto-suave">
        Cargando historial…
      </p>
    );
  } else if (abierto && consulta.isError) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (abierto && consulta.data) {
    const precios: PrecioHistorial[] = consulta.data;
    contenido = (
      <div id="historial-precios">
        <ul aria-label="Historial de precios" className="flex flex-col gap-2 md:hidden">
          {precios.map(function (precio) {
            const estado = ESTADOS[precio.estado];
            return (
              <li
                key={precio.id}
                className="rounded-md border border-borde p-3 text-cuerpo-pequeno"
              >
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="font-semibold text-texto">{formatearPesos(precio.precio)}</span>
                  <Etiqueta variante={estado.variante}>{estado.texto}</Etiqueta>
                </div>
                <p className="text-texto-suave">Desde {formatearInicio(precio.vigenteDesde)}</p>
                <p className="text-texto-suave">Registró {precio.usuario.nombre}</p>
              </li>
            );
          })}
        </ul>
        <table className="hidden w-full text-left text-cuerpo-pequeno md:table">
          <thead className="bg-fondo text-texto-suave">
            <tr>
              <th className="px-3 py-2 text-right font-medium">Precio</th>
              <th className="px-3 py-2 font-medium">Desde</th>
              <th className="px-3 py-2 font-medium">Estado</th>
              <th className="px-3 py-2 font-medium">Registró</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borde">
            {precios.map(function (precio) {
              const estado = ESTADOS[precio.estado];
              return (
                <tr key={precio.id}>
                  <td className="px-3 py-2 text-right font-medium">
                    {formatearPesos(precio.precio)}
                  </td>
                  <td className="px-3 py-2 text-texto-suave">
                    {formatearInicio(precio.vigenteDesde)}
                  </td>
                  <td className="px-3 py-2">
                    <Etiqueta variante={estado.variante}>{estado.texto}</Etiqueta>
                  </td>
                  <td className="px-3 py-2 text-texto-suave">{precio.usuario.nombre}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        aria-expanded={abierto}
        aria-controls="historial-precios"
        onClick={function () {
          asignarAbierto(!abierto);
        }}
        className={`${CLASES_BOTON_TEXTO} -ml-2 self-start`}
      >
        {abierto ? 'Ocultar historial de precios' : 'Ver historial de precios'}
      </button>
      {contenido}
    </div>
  );
}

export function PrecioProducto({ producto, editable = true }: PropiedadesPrecioProducto) {
  const clienteConsultas = useQueryClient();
  const [precio, asignarPrecio] = useState('');
  const [fecha, asignarFecha] = useState(hoyEnZona);
  const [errorPrecio, asignarErrorPrecio] = useState('');
  const [aviso, asignarAviso] = useState('');
  const [confirmandoCancelacion, asignarConfirmandoCancelacion] = useState(false);
  const programado = producto.precioProgramado;

  async function invalidar() {
    await clienteConsultas.invalidateQueries({ queryKey: clavesInventario.productos });
  }

  const programacion = useMutation({
    mutationFn: function (solicitud: { precio: number; vigenteDesde: string }) {
      return programarPrecio(producto.id, solicitud);
    },
    onSuccess: async function (registrado) {
      asignarPrecio('');
      asignarFecha(hoyEnZona());
      asignarAviso(
        registrado.estado === 'programado'
          ? `Precio programado para el ${formatearFechaLarga(registrado.vigenteDesde)}`
          : 'Precio actualizado',
      );
      await invalidar();
    },
  });

  const cancelacion = useMutation({
    mutationFn: function (precioId: number) {
      return cancelarPrecio(producto.id, precioId);
    },
    onSuccess: async function () {
      asignarConfirmandoCancelacion(false);
      asignarAviso('Precio programado cancelado');
      await invalidar();
    },
  });

  function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarAviso('');
    cancelacion.reset();
    const monto = interpretarMonto(precio);
    if (monto === null) {
      asignarErrorPrecio(MENSAJE_PRECIO_INVALIDO);
      return;
    }
    asignarErrorPrecio('');
    programacion.mutate({ precio: monto, vigenteDesde: fecha });
  }

  return (
    <section
      aria-labelledby="titulo-precio"
      className="flex flex-col gap-4 rounded-lg bg-superficie p-4 border border-borde md:p-6"
    >
      <h2 id="titulo-precio" className="text-cuerpo-destacado font-semibold text-texto">
        Precio
      </h2>
      <div className="flex flex-col gap-1">
        <span className={CLASES_ETIQUETA}>Precio vigente</span>
        <span className="text-titulo-grande font-bold text-texto">
          {producto.precioVigente === null ? 'Sin precio' : formatearPesos(producto.precioVigente)}
        </span>
      </div>

      {programado && (
        <div className="flex flex-col gap-3 rounded-md bg-advertencia-suave p-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-cuerpo-pequeno text-advertencia-texto">
              Próximo precio: {formatearPesos(programado.precio)} desde el{' '}
              {formatearFechaLarga(programado.vigenteDesde)}
            </p>
            {editable && !confirmandoCancelacion && (
              <button
                type="button"
                onClick={function () {
                  asignarAviso('');
                  asignarConfirmandoCancelacion(true);
                }}
                className={`${CLASES_BOTON_SECUNDARIO} px-3 py-1.5 text-cuerpo-pequeno`}
              >
                Cancelar
              </button>
            )}
          </div>
          {confirmandoCancelacion && (
            <div
              role="alertdialog"
              aria-labelledby="mensaje-cancelar-precio"
              className="flex flex-col gap-3"
            >
              <p id="mensaje-cancelar-precio" className="text-cuerpo text-texto">
                El precio de {formatearPesos(programado.precio)} no entrará en vigencia.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={cancelacion.isPending}
                  onClick={function () {
                    cancelacion.mutate(programado.id);
                  }}
                  className={CLASES_BOTON_PELIGRO}
                >
                  Confirmar cancelación
                </button>
                <button
                  type="button"
                  onClick={function () {
                    asignarConfirmandoCancelacion(false);
                    cancelacion.reset();
                  }}
                  className={CLASES_BOTON_SECUNDARIO}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
          <ErroresApi error={cancelacion.error} />
        </div>
      )}

      {aviso && <AvisoExito mensaje={aviso} />}

      {!editable ? null : producto.activo ? (
        <form
          onSubmit={guardar}
          aria-labelledby="titulo-cambiar-precio"
          noValidate
          className="flex flex-col gap-3 border-t border-borde pt-4"
        >
          <h3 id="titulo-cambiar-precio" className="font-semibold text-texto">
            Cambiar precio
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <CampoMonto
              id="precio-nuevo"
              etiqueta="Precio nuevo"
              valor={precio}
              error={errorPrecio}
              alCambiar={asignarPrecio}
            />
            <div className="flex flex-col gap-1">
              <label htmlFor="fecha-precio" className={CLASES_ETIQUETA}>
                Fecha de inicio
              </label>
              <input
                id="fecha-precio"
                type="date"
                required
                min={hoyEnZona()}
                aria-describedby="ayuda-fecha-precio"
                value={fecha}
                onChange={function (evento) {
                  asignarFecha(evento.target.value);
                }}
                className={CLASES_CONTROL}
              />
              <p id="ayuda-fecha-precio" className="text-cuerpo-pequeno text-texto-suave">
                Si eliges hoy, el precio rige de inmediato.
              </p>
            </div>
          </div>
          <ErroresApi error={programacion.error} />
          <div>
            <button
              type="submit"
              disabled={programacion.isPending}
              className={CLASES_BOTON_PRINCIPAL}
            >
              {programacion.isPending ? 'Guardando…' : 'Guardar precio'}
            </button>
          </div>
        </form>
      ) : (
        <p className="border-t border-borde pt-4 text-cuerpo-pequeno text-texto-suave">
          Activa el producto para cambiar su precio.
        </p>
      )}

      {editable && <HistorialPrecios producto={producto} />}
    </section>
  );
}
