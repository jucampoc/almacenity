import { ArrowLeft, TriangleAlert } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import type {
  ProductoDetalle,
  ProductoDetalleConCostos,
  SolicitudActualizarProducto,
  VarianteConCosto,
  VarianteResumen,
} from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import {
  actualizarProducto,
  clavesInventario,
  invalidarProductosYAlertas,
  listarCategorias,
  obtenerProducto,
} from '../../api/inventario';
import { AvisoExito } from '../../componentes/AvisoExito';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { CampoSelector } from '../../componentes/formulario/CampoSelector';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ConfirmacionDesactivacion } from '../../componentes/formulario/ConfirmacionDesactivacion';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_TEXTO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { calcularCambios } from '../../utilidades/cambios';
import { formatearPesos } from '../../utilidades/formato';
import { useAvisoNavegacion } from '../../utilidades/useAvisoNavegacion';
import { useDesactivacionConfirmada } from '../../utilidades/useDesactivacionConfirmada';
import { FotosProducto } from './FotosProducto';
import { HistorialMovimientos } from './HistorialMovimientos';
import { DescuentoProducto } from './DescuentoProducto';
import { PrecioProducto } from './PrecioProducto';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { useTienePermiso } from '../../sesion/useTienePermiso';

function varianteBajoMinimo(variante: VarianteResumen): boolean {
  return variante.activo && variante.stockDisponible < variante.stockMinimo;
}

interface PropiedadesProducto {
  producto: ProductoDetalleConCostos;
}

function DatoLectura({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className={CLASES_ETIQUETA}>{etiqueta}</span>
      <span className="text-texto">{valor}</span>
    </div>
  );
}

function DatosProductoLectura({ producto }: { producto: ProductoDetalle }) {
  return (
    <section
      aria-labelledby="titulo-datos"
      className="flex flex-col gap-4 rounded-lg bg-superficie p-4 border border-borde md:p-6"
    >
      <h2 id="titulo-datos" className="text-cuerpo-destacado font-semibold text-texto">
        Datos del producto
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <DatoLectura etiqueta="Código" valor={producto.codigo} />
        <DatoLectura
          etiqueta="Ubicación"
          valor={
            producto.ubicacion
              ? `${producto.ubicacion.cuarto} · ${producto.ubicacion.caja}`
              : 'Sin ubicación'
          }
        />
        <DatoLectura etiqueta="Nombre" valor={producto.nombre} />
        <DatoLectura etiqueta="Categoría" valor={producto.categoria.nombre} />
        <DatoLectura etiqueta="Descripción" valor={producto.descripcion ?? 'Sin descripción'} />
        <DatoLectura etiqueta="Estado" valor={producto.activo ? 'Activo' : 'Inactivo'} />
      </div>
    </section>
  );
}

function FormularioDatosProducto({ producto }: PropiedadesProducto) {
  const clienteConsultas = useQueryClient();
  const [base, asignarBase] = useState(producto);
  const [nombre, asignarNombre] = useState(producto.nombre);
  const [descripcion, asignarDescripcion] = useState(producto.descripcion ?? '');
  const [categoriaId, asignarCategoriaId] = useState(producto.categoria.id);
  const desactivacion = useDesactivacionConfirmada(producto.activo);
  const categorias = useQuery({ queryKey: clavesInventario.categorias, queryFn: listarCategorias });

  const cambios: SolicitudActualizarProducto = calcularCambios(
    {
      nombre: base.nombre,
      descripcion: base.descripcion,
      categoriaId: base.categoria.id,
      activo: base.activo,
    },
    {
      nombre,
      descripcion: descripcion.trim() === '' ? null : descripcion.trim(),
      categoriaId,
      activo: desactivacion.activo,
    },
  );
  const hayCambios = Object.keys(cambios).length > 0;

  const mutacion = useMutation({
    mutationFn: function (solicitud: SolicitudActualizarProducto) {
      return actualizarProducto(producto.id, solicitud);
    },
    onSuccess: async function (actualizado) {
      asignarBase(actualizado);
      asignarNombre(actualizado.nombre);
      asignarDescripcion(actualizado.descripcion ?? '');
      asignarCategoriaId(actualizado.categoria.id);
      desactivacion.reiniciar(actualizado.activo);
      clienteConsultas.setQueryData(clavesInventario.detalleProducto(producto.id), actualizado);
      await invalidarProductosYAlertas(clienteConsultas);
    },
  });

  function guardar() {
    mutacion.mutate(cambios);
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    guardar();
  }

  return (
    <form
      onSubmit={enviar}
      aria-labelledby="titulo-datos"
      className="flex flex-col gap-4 rounded-lg bg-superficie p-4 border border-borde md:p-6"
    >
      <h2 id="titulo-datos" className="text-cuerpo-destacado font-semibold text-texto">
        Datos del producto
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <DatoLectura etiqueta="Código" valor={producto.codigo} />
        <DatoLectura
          etiqueta="Ubicación"
          valor={
            producto.ubicacion
              ? `${producto.ubicacion.cuarto} · ${producto.ubicacion.caja}`
              : 'Sin ubicación'
          }
        />
      </div>
      <CampoTexto
        id="nombre"
        etiqueta="Nombre"
        required
        maxLength={150}
        value={nombre}
        onChange={function (evento) {
          asignarNombre(evento.target.value);
        }}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor="descripcion" className={CLASES_ETIQUETA}>
          Descripción (opcional)
        </label>
        <textarea
          id="descripcion"
          rows={3}
          maxLength={1000}
          value={descripcion}
          onChange={function (evento) {
            asignarDescripcion(evento.target.value);
          }}
          className={CLASES_CONTROL}
        />
      </div>
      <CampoSelector
        id="categoria"
        etiqueta="Categoría"
        value={categoriaId}
        onChange={function (evento) {
          asignarCategoriaId(Number(evento.target.value));
        }}
      >
        {(categorias.data ?? [producto.categoria]).map(function (categoria) {
          return (
            <option key={categoria.id} value={categoria.id}>
              {categoria.nombre}
            </option>
          );
        })}
      </CampoSelector>
      <label className="flex items-center gap-2 text-texto">
        <input
          type="checkbox"
          checked={desactivacion.activo}
          onChange={function (evento) {
            desactivacion.cambiarActivo(evento.target.checked);
          }}
          className="h-5 w-5 rounded-sm border-borde-interactivo"
        />
        Producto activo
      </label>
      {desactivacion.confirmando && (
        <ConfirmacionDesactivacion
          mensaje={`${producto.nombre} dejará de aparecer en el catálogo y en los pedidos nuevos.`}
          deshabilitado={mutacion.isPending}
          alConfirmar={guardar}
          alCancelar={desactivacion.cancelarDesactivacion}
        />
      )}
      <ErroresApi error={mutacion.error} />
      {mutacion.isSuccess && !hayCambios && <AvisoExito mensaje="Cambios guardados" />}
      <div>
        <button
          type="submit"
          disabled={!hayCambios || desactivacion.confirmando || mutacion.isPending}
          className={CLASES_BOTON_PRINCIPAL}
        >
          {mutacion.isPending ? 'Guardando…' : 'Guardar cambios'}
        </button>
      </div>
    </form>
  );
}

interface PropiedadesVariantes {
  producto: ProductoDetalle;
  conCostos: boolean;
}

function costoDe(variante: VarianteResumen): string {
  return formatearPesos((variante as VarianteConCosto).costoPromedio);
}

function Variantes({ producto, conCostos }: PropiedadesVariantes) {
  const conNombre = producto.manejaVariantes;
  return (
    <section
      aria-labelledby="titulo-variantes"
      className="flex flex-col gap-3 rounded-lg bg-superficie p-4 border border-borde md:p-6"
    >
      <h2 id="titulo-variantes" className="text-cuerpo-destacado font-semibold text-texto">
        {conNombre ? 'Variantes y stock' : 'Stock'}
      </h2>
      <ul className="flex flex-col gap-3 md:hidden">
        {producto.variantes.map(function (variante) {
          return (
            <li
              key={variante.id}
              className="rounded-md border border-borde p-3 text-cuerpo-pequeno"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="font-semibold text-texto">
                  {conNombre ? variante.nombre : producto.nombre}
                </span>
                {varianteBajoMinimo(variante) && (
                  <Etiqueta variante="advertencia" icono={TriangleAlert}>
                    Bajo mínimo
                  </Etiqueta>
                )}
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-texto-suave">
                <dt>Código</dt>
                <dd className="text-right">{variante.codigo ?? '—'}</dd>
                <dt>Stock actual</dt>
                <dd className="text-right">{variante.stockActual}</dd>
                <dt>Reservado</dt>
                <dd className="text-right">{variante.stockReservado}</dd>
                <dt>Disponible</dt>
                <dd className="text-right font-medium text-texto">{variante.stockDisponible}</dd>
                <dt>Mínimo</dt>
                <dd className="text-right">{variante.stockMinimo}</dd>
                {conCostos && (
                  <>
                    <dt>Costo promedio</dt>
                    <dd className="text-right">{costoDe(variante)}</dd>
                  </>
                )}
              </dl>
            </li>
          );
        })}
      </ul>
      <table className="hidden w-full text-left text-cuerpo-pequeno md:table">
        <thead className="bg-fondo text-texto-suave">
          <tr>
            {conNombre && <th className="px-3 py-2 font-medium">Variante</th>}
            <th className="px-3 py-2 font-medium">Código</th>
            <th className="px-3 py-2 text-right font-medium">Stock actual</th>
            <th className="px-3 py-2 text-right font-medium">Reservado</th>
            <th className="px-3 py-2 text-right font-medium">Disponible</th>
            <th className="px-3 py-2 text-right font-medium">Mínimo</th>
            {conCostos && <th className="px-3 py-2 text-right font-medium">Costo promedio</th>}
            <th className="px-3 py-2 font-medium">
              <span className="sr-only">Alertas</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-borde">
          {producto.variantes.map(function (variante) {
            return (
              <tr key={variante.id}>
                {conNombre && <td className="px-3 py-2 text-texto">{variante.nombre}</td>}
                <td className="px-3 py-2 text-texto-suave">{variante.codigo ?? '—'}</td>
                <td className="px-3 py-2 text-right">{variante.stockActual}</td>
                <td className="px-3 py-2 text-right">{variante.stockReservado}</td>
                <td className="px-3 py-2 text-right font-medium">{variante.stockDisponible}</td>
                <td className="px-3 py-2 text-right">{variante.stockMinimo}</td>
                {conCostos && <td className="px-3 py-2 text-right">{costoDe(variante)}</td>}
                <td className="px-3 py-2">
                  {varianteBajoMinimo(variante) && (
                    <Etiqueta variante="advertencia" icono={TriangleAlert}>
                      Bajo mínimo
                    </Etiqueta>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export function PaginaProducto() {
  const id = Number(useParams().id);
  const puedeGestionar = useTienePermiso('productos.gestionar');
  const puedeVerCostos = useTienePermiso('costos.ver');
  const puedeVerHistorial = useTienePermiso('movimientos.historial');
  const aviso = useAvisoNavegacion();
  const consulta = useQuery({
    queryKey: clavesInventario.detalleProducto(id),
    queryFn: function () {
      return obtenerProducto(id);
    },
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando producto…
      </p>
    );
  } else if (
    consulta.isError &&
    consulta.error instanceof ErrorApi &&
    consulta.error.estado === 404
  ) {
    contenido = <p className="text-texto">El producto no existe.</p>;
  } else if (consulta.isError) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else {
    const producto = consulta.data;
    contenido = (
      <>
        <div className="flex flex-col gap-1">
          <h1 className="text-titulo font-bold text-texto">{producto.nombre}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-cuerpo-pequeno text-texto-suave">{producto.codigo}</span>
            {producto.bajoMinimo && (
              <Etiqueta variante="advertencia" icono={TriangleAlert}>
                Bajo mínimo
              </Etiqueta>
            )}
            {!producto.activo && <Etiqueta variante="neutra">Inactivo</Etiqueta>}
          </div>
        </div>
        {aviso && <AvisoExito mensaje={aviso} />}
        <FotosProducto producto={producto} editable={puedeGestionar} />
        <PrecioProducto
          key={`precio-${producto.id}`}
          producto={producto}
          editable={puedeGestionar}
        />
        <DescuentoProducto
          key={`descuento-${producto.id}`}
          producto={producto}
          editable={puedeGestionar}
        />
        {puedeGestionar ? (
          <FormularioDatosProducto key={producto.id} producto={producto} />
        ) : (
          <DatosProductoLectura producto={producto} />
        )}
        <Variantes producto={producto} conCostos={puedeVerCostos} />
        {puedeVerHistorial && (
          <HistorialMovimientos key={`movimientos-${producto.id}`} producto={producto} />
        )}
      </>
    );
  }

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <Link to="/productos" className={`${CLASES_BOTON_TEXTO} -ml-2 self-start`}>
        <ArrowLeft size={TAMANO_ICONO.control} aria-hidden="true" />
        Volver a productos
      </Link>
      {contenido}
    </div>
  );
}
