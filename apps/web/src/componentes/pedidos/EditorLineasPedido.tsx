import type { ProductoCatalogo, ProductoCatalogoDetalle } from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { clavesCatalogo, listarCatalogo, obtenerProductoCatalogo } from '../../api/catalogo';
import {
  calcularTotales,
  MAXIMO_LINEAS_CARRITO,
  nombreLineaCarrito,
  subtotalCentavos,
  type DatosLineaCarrito,
} from '../../carrito/lineas';
import { SelectorCantidad } from '../catalogo/SelectorCantidad';
import { SelectorVariante } from '../catalogo/SelectorVariante';
import { manejaVariantes } from '../catalogo/variantes';
import { ErroresApi } from '../formulario/ErroresApi';
import { CLASES_BOTON_TEXTO, CLASES_CONTROL, CLASES_ETIQUETA } from '../formulario/estilos';
import { MiniaturaProducto } from '../MiniaturaProducto';
import { formatearPesos } from '../../utilidades/formato';
import { useValorDiferido } from '../../utilidades/useValorDiferido';
import {
  ESPERA_BUSQUEDA_MS,
  idLineaPedido,
  type LineaEditable,
  type ResultadoAgregarLinea,
} from '../../pedidos/lineasPedido';

const MAXIMO_RESULTADOS = 10;
const CLASES_ACCION_TEXTO = CLASES_BOTON_TEXTO.replace('min-h-10', 'min-h-12');

function datosDeProducto(
  producto: ProductoCatalogo | ProductoCatalogoDetalle,
  varianteId: number,
  variante: string | null,
  codigoVariante: string | null,
  disponible: number,
): DatosLineaCarrito {
  return {
    varianteId,
    productoId: producto.id,
    codigo: producto.codigo,
    nombre: producto.nombre,
    variante,
    codigoVariante,
    precio: producto.precio,
    disponible,
    fotoMiniatura: producto.fotoPrincipal ? producto.fotoPrincipal.urlMiniatura : null,
  };
}

interface PropiedadesElegirVariante {
  productoId: number;
  alElegir: (datos: DatosLineaCarrito) => void;
  alCancelar: () => void;
}

function ElegirVariante({ productoId, alElegir, alCancelar }: PropiedadesElegirVariante) {
  const consulta = useQuery({
    queryKey: clavesCatalogo.producto(productoId),
    queryFn: function () {
      return obtenerProductoCatalogo(productoId);
    },
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-cuerpo-pequeno text-texto-suave">
        Cargando variantes…
      </p>
    );
  } else if (consulta.isError) {
    contenido = <ErroresApi error={consulta.error} />;
  } else {
    const producto = consulta.data;
    contenido = (
      <>
        <p className="font-medium text-texto">{producto.nombre}: elige la variante</p>
        {manejaVariantes(producto) && (
          <SelectorVariante
            variantes={producto.variantes}
            seleccionada={null}
            alElegir={function (varianteId) {
              const variante = producto.variantes.find(function (opcion) {
                return opcion.id === varianteId;
              });
              if (variante) {
                alElegir(
                  datosDeProducto(
                    producto,
                    variante.id,
                    variante.nombre,
                    variante.codigo,
                    variante.disponible,
                  ),
                );
              }
            }}
          />
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4">
      {contenido}
      <button type="button" onClick={alCancelar} className={`${CLASES_ACCION_TEXTO} self-start`}>
        Cancelar
      </button>
    </div>
  );
}

interface PropiedadesLinea {
  linea: LineaEditable;
  alCambiarCantidad: (varianteId: number, cantidad: number) => void;
  alQuitar: (varianteId: number) => void;
}

function LineaPedido({ linea, alCambiarCantidad, alQuitar }: PropiedadesLinea) {
  const nombre = nombreLineaCarrito(linea);
  return (
    <li
      id={idLineaPedido(linea.varianteId)}
      aria-label={nombre}
      className={`flex flex-col gap-2 py-3 ${linea.noDisponible ? 'opacity-60' : ''}`}
    >
      <div className="flex flex-col gap-1">
        <span className="font-medium text-texto">{linea.nombre}</span>
        {linea.variante && <span className="text-cuerpo-pequeno text-texto">{linea.variante}</span>}
        <span className="text-cuerpo-pequeno text-texto-suave">
          {linea.codigo}
          {linea.codigoVariante ? ` · ${linea.codigoVariante}` : ''}
        </span>
      </div>
      {linea.noDisponible ? (
        <span className="text-cuerpo-pequeno font-medium text-error-texto">
          Ya no está disponible
        </span>
      ) : (
        <>
          <span className="text-cuerpo-pequeno text-texto-suave">
            {linea.precioCopiado
              ? `Precio de tu pedido: ${formatearPesos(linea.precio)} c/u · Hasta ${linea.disponible}`
              : `${formatearPesos(linea.precio)} c/u · Disponible: ${linea.disponible}`}
          </span>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SelectorCantidad
              etiqueta={`Cantidad de ${nombre}`}
              valor={linea.cantidad}
              maximo={linea.disponible}
              alCambiar={function (cantidad) {
                alCambiarCantidad(linea.varianteId, cantidad);
              }}
            />
            <span className="font-semibold text-texto tabular-nums">
              {formatearPesos(subtotalCentavos(linea) / 100)}
            </span>
          </div>
        </>
      )}
      <button
        type="button"
        aria-label={`Quitar ${nombre}`}
        onClick={function () {
          alQuitar(linea.varianteId);
        }}
        className={`${CLASES_ACCION_TEXTO} -ml-2 self-start`}
      >
        Quitar
      </button>
    </li>
  );
}

interface PropiedadesEditorLineasPedido {
  titulo: string;
  habilitado: boolean;
  avisoDeshabilitado?: string;
  lineas: LineaEditable[];
  alAgregar: (datos: DatosLineaCarrito) => ResultadoAgregarLinea;
  alCambiarCantidad: (varianteId: number, cantidad: number) => void;
  alQuitar: (varianteId: number) => void;
}

export function EditorLineasPedido({
  titulo,
  habilitado,
  avisoDeshabilitado,
  lineas,
  alAgregar,
  alCambiarCantidad,
  alQuitar,
}: PropiedadesEditorLineasPedido) {
  const idTitulo = useId();
  const idBuscador = useId();
  const [texto, asignarTexto] = useState('');
  const [productoAbierto, asignarProductoAbierto] = useState<number | null>(null);
  const [aviso, asignarAviso] = useState('');
  const busqueda = useValorDiferido(texto.trim(), ESPERA_BUSQUEDA_MS);
  const filtro = { busqueda, soloDisponibles: true, porPagina: MAXIMO_RESULTADOS };

  const consulta = useQuery({
    queryKey: clavesCatalogo.productos(filtro),
    queryFn: function () {
      return listarCatalogo(filtro);
    },
    enabled: habilitado && busqueda !== '' && productoAbierto === null,
  });

  function agregar(datos: DatosLineaCarrito) {
    const resultado = alAgregar(datos);
    asignarProductoAbierto(null);
    const nombre = nombreLineaCarrito(datos);
    if (resultado === 'repetida') {
      asignarAviso(`${nombre} ya está en el pedido`);
    } else if (resultado === 'maximo') {
      asignarAviso(`El pedido admite hasta ${MAXIMO_LINEAS_CARRITO} productos`);
    } else {
      asignarAviso('');
    }
  }

  function elegirProducto(producto: ProductoCatalogo) {
    if (producto.varianteId === null) {
      asignarProductoAbierto(producto.id);
      return;
    }
    agregar(datosDeProducto(producto, producto.varianteId, null, null, producto.disponible));
  }

  let resultados = null;
  if (productoAbierto !== null) {
    resultados = (
      <ElegirVariante
        productoId={productoAbierto}
        alElegir={agregar}
        alCancelar={function () {
          asignarProductoAbierto(null);
        }}
      />
    );
  } else if (habilitado && busqueda !== '') {
    if (consulta.isPending) {
      resultados = (
        <p role="status" className="text-cuerpo-pequeno text-texto-suave">
          Buscando…
        </p>
      );
    } else if (consulta.isError) {
      resultados = <ErroresApi error={consulta.error} />;
    } else if (consulta.data.productos.length === 0) {
      resultados = (
        <p className="text-cuerpo-pequeno text-texto-suave">
          No encontramos productos disponibles con esa búsqueda
        </p>
      );
    } else {
      resultados = (
        <ul aria-label="Productos encontrados" className="flex flex-col gap-2">
          {consulta.data.productos.map(function (producto) {
            return (
              <li key={producto.id}>
                <button
                  type="button"
                  aria-label={`Agregar ${producto.nombre}`}
                  onClick={function () {
                    elegirProducto(producto);
                  }}
                  className="flex min-h-12 w-full items-center gap-3 rounded-lg border border-borde bg-superficie p-3 text-left hover:border-borde-interactivo"
                >
                  <MiniaturaProducto
                    foto={producto.fotoPrincipal}
                    nombre={producto.nombre}
                    tamano="pequena"
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-medium text-texto">{producto.nombre}</span>
                    <span className="text-cuerpo-pequeno text-texto-suave">
                      {producto.codigo} · Disponible: {producto.disponible}
                    </span>
                  </span>
                  <span className="font-semibold text-texto tabular-nums">
                    {formatearPesos(producto.precio)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      );
    }
  }

  const totales = calcularTotales(lineas);

  return (
    <section aria-labelledby={idTitulo} className="flex flex-col gap-3">
      <h2 id={idTitulo} className="text-subtitulo font-semibold text-texto">
        {titulo}
      </h2>
      {!habilitado && avisoDeshabilitado && (
        <p className="text-cuerpo-pequeno text-texto-suave">{avisoDeshabilitado}</p>
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor={idBuscador} className={CLASES_ETIQUETA}>
          Buscar producto
        </label>
        <input
          id={idBuscador}
          type="search"
          placeholder="Nombre o código"
          autoComplete="off"
          disabled={!habilitado}
          value={texto}
          onChange={function (evento) {
            asignarTexto(evento.target.value);
            asignarProductoAbierto(null);
          }}
          className={CLASES_CONTROL}
        />
      </div>
      {aviso && (
        <p
          role="status"
          className="rounded-md bg-informacion-suave px-4 py-3 text-cuerpo-pequeno text-informacion-texto"
        >
          {aviso}
        </p>
      )}
      {resultados}
      {lineas.length > 0 && (
        <div className="flex flex-col rounded-lg border border-borde bg-superficie px-4 py-1">
          <ul aria-label="Productos del pedido" className="divide-y divide-borde">
            {lineas.map(function (linea) {
              return (
                <LineaPedido
                  key={linea.varianteId}
                  linea={linea}
                  alCambiarCantidad={alCambiarCantidad}
                  alQuitar={alQuitar}
                />
              );
            })}
          </ul>
          <div className="flex items-center justify-between border-t border-borde py-3">
            <span className="text-texto">
              {totales.unidades === 1 ? '1 unidad' : `${totales.unidades} unidades`}
            </span>
            <span className="text-precio font-bold text-texto tabular-nums">
              Total {formatearPesos(totales.total)}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
