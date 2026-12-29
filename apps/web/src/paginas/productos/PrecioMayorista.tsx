import { Heading } from '@astryxdesign/core/Heading';
import {
  calcularPrecioFinal,
  calcularPrecioMayorista,
  tieneDescuento,
  type PrecioMayoristaProducto,
  type ProductoDetalle,
} from '@almacenity/tipos';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import {
  clavesMayorista,
  guardarPrecioMayorista,
  obtenerPrecioMayorista,
} from '../../api/mayorista';
import { Aviso } from '../../componentes/Aviso';
import { AvisoExito } from '../../componentes/AvisoExito';
import { Boton } from '../../componentes/formulario/Boton';
import { CampoMonto } from '../../componentes/formulario/CampoMonto';
import { EnlaceTexto } from '../../componentes/formulario/EnlaceTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { MensajeError } from '../../componentes/MensajeError';
import { MENSAJE_MONTO_INVALIDO } from '../cobros/textos';
import { formatearPesos } from '../../utilidades/formato';
import { formatearMontoEditable, interpretarMonto } from '../../utilidades/montos';
import { formatearPorcentaje } from '../../utilidades/porcentajes';

interface PropiedadesVista {
  producto: ProductoDetalle;
  propio: number | null;
  descuentoGeneral: number | null;
}

function VistaPreviaMayorista({ producto, propio, descuentoGeneral }: PropiedadesVista) {
  const normal = producto.precioVigente;
  let origen = 'Sin precio propio ni descuento general';
  if (propio !== null) {
    origen = 'Precio propio de este producto';
  } else if (tieneDescuento(descuentoGeneral)) {
    origen = `Descuento general de ${formatearPorcentaje(descuentoGeneral)}`;
  }
  return (
    <section
      aria-label="Vista previa del precio mayorista"
      className="flex flex-col gap-2 rounded-md border border-borde bg-fondo p-3 text-cuerpo-pequeno"
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-texto-suave">Precio al público</dt>
        <dd className="text-right text-texto tabular-nums">
          {normal === null
            ? 'Sin precio'
            : formatearPesos(calcularPrecioFinal(normal, producto.descuentoPorcentaje))}
        </dd>
        <dt className="font-semibold text-texto">Precio mayorista</dt>
        <dd className="text-right text-cuerpo-destacado font-bold text-texto tabular-nums">
          {normal === null
            ? 'Sin precio'
            : formatearPesos(
                calcularPrecioMayorista(normal, producto.descuentoPorcentaje, {
                  descuentoGeneral,
                  precioMayorista: propio,
                }),
              )}
        </dd>
      </dl>
      <p className="text-texto-suave">{origen}</p>
    </section>
  );
}

interface PropiedadesFormulario {
  producto: ProductoDetalle;
  precio: PrecioMayoristaProducto;
}

function FormularioPrecioMayorista({ producto, precio }: PropiedadesFormulario) {
  const clienteConsultas = useQueryClient();
  const [texto, asignarTexto] = useState(
    precio.precioMayorista === null ? '' : formatearMontoEditable(precio.precioMayorista),
  );
  const [error, asignarError] = useState('');
  const vacio = texto.trim() === '';
  const valor = vacio ? null : interpretarMonto(texto);
  const invalido = !vacio && valor === null;
  const hayCambios = invalido || valor !== precio.precioMayorista;
  const alPublico =
    producto.precioVigente === null
      ? null
      : calcularPrecioFinal(producto.precioVigente, producto.descuentoPorcentaje);

  const mutacion = useMutation({
    mutationFn: function (nuevo: number | null) {
      return guardarPrecioMayorista(producto.id, nuevo);
    },
    onSuccess: async function (guardado) {
      asignarTexto(
        guardado.precioMayorista === null ? '' : formatearMontoEditable(guardado.precioMayorista),
      );
      clienteConsultas.setQueryData(clavesMayorista.producto(producto.id), guardado);
      await clienteConsultas.invalidateQueries({
        queryKey: clavesMayorista.configuracion,
        exact: true,
      });
    },
  });

  function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (invalido) {
      asignarError(MENSAJE_MONTO_INVALIDO);
      return;
    }
    asignarError('');
    mutacion.mutate(valor);
  }

  return (
    <form
      onSubmit={guardar}
      aria-labelledby="titulo-precio-mayorista"
      className="flex flex-col gap-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoMonto
          id="precio-mayorista"
          etiqueta="Precio mayorista (opcional)"
          opcional
          valor={texto}
          error={error}
          deshabilitado={mutacion.isPending}
          alCambiar={function (nuevo) {
            mutacion.reset();
            asignarTexto(nuevo);
          }}
        />
        <VistaPreviaMayorista
          producto={producto}
          propio={valor}
          descuentoGeneral={precio.descuentoGeneral}
        />
      </div>
      {valor !== null && alPublico !== null && valor > alPublico && (
        <Aviso role="status" variante="advertencia">
          Es mayor que el precio al público, así que el cliente mayorista pagará el precio al
          público.
        </Aviso>
      )}
      <ErroresApi error={mutacion.error} />
      {mutacion.isSuccess && !hayCambios && (
        <AvisoExito
          mensaje={
            precio.precioMayorista === null
              ? 'Producto sin precio mayorista propio'
              : 'Precio mayorista guardado'
          }
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Boton type="submit" disabled={!hayCambios || mutacion.isPending} variante="principal">
          {mutacion.isPending ? 'Guardando…' : 'Guardar precio mayorista'}
        </Boton>
        {precio.precioMayorista !== null && (
          <Boton
            disabled={mutacion.isPending}
            onClick={function () {
              asignarError('');
              mutacion.mutate(null);
            }}
          >
            Quitar precio mayorista
          </Boton>
        )}
      </div>
    </form>
  );
}

export function PrecioMayorista({ producto }: { producto: ProductoDetalle }) {
  const consulta = useQuery({
    queryKey: clavesMayorista.producto(producto.id),
    queryFn: function () {
      return obtenerPrecioMayorista(producto.id);
    },
  });
  return (
    <section
      aria-labelledby="titulo-precio-mayorista"
      className="flex flex-col gap-4 rounded-lg border border-borde bg-superficie p-4 md:p-6"
    >
      <Heading
        level={2}
        id="titulo-precio-mayorista"
        className="text-cuerpo-destacado font-semibold"
      >
        Precio mayorista
      </Heading>
      <p className="text-cuerpo-pequeno text-texto-suave">
        Solo se cobra en el{' '}
        <EnlaceTexto to="/enlaces/mayorista" subrayado>
          catálogo mayorista
        </EnlaceTexto>
        . Si lo dejas vacío, se aplica el descuento general de ese catálogo.
      </p>
      {consulta.isPending && (
        <p role="status" className="text-texto-suave">
          Cargando el precio mayorista…
        </p>
      )}
      {consulta.isError && !consulta.data && (
        <MensajeError
          error={consulta.error}
          alReintentar={function () {
            void consulta.refetch();
          }}
        />
      )}
      {consulta.data && <FormularioPrecioMayorista producto={producto} precio={consulta.data} />}
    </section>
  );
}
