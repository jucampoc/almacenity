import { Heading } from '@astryxdesign/core/Heading';
import { RUTA_MAYORISTA, type ConfiguracionMayorista } from '@almacenity/tipos';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Link2, Package } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { clavesEnlaces, obtenerEnlacesTienda } from '../../api/enlaces';
import {
  clavesMayorista,
  guardarConfiguracionMayorista,
  obtenerConfiguracionMayorista,
  renovarEnlaceMayorista,
} from '../../api/mayorista';
import { rutaMayorista } from '../../catalogo/enlaceMayorista';
import { Aviso } from '../../componentes/Aviso';
import { AvisoExito } from '../../componentes/AvisoExito';
import { FilaCuenta, TarjetaFilas } from '../../componentes/cuentas/FilaCuenta';
import { SeccionCuenta } from '../../componentes/cuentas/SeccionCuenta';
import { FilaEnlace } from '../../componentes/enlaces/FilaEnlace';
import { Boton } from '../../componentes/formulario/Boton';
import { CampoMonto } from '../../componentes/formulario/CampoMonto';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { MensajeError } from '../../componentes/MensajeError';
import { CampoDescuento } from '../../componentes/precios/CampoDescuento';
import { MENSAJE_MONTO_INVALIDO } from '../cobros/textos';
import { formatearMontoEditable, interpretarMonto } from '../../utilidades/montos';
import {
  formatearPorcentajeEditable,
  interpretarPorcentaje,
  MENSAJE_PORCENTAJE_INVALIDO,
} from '../../utilidades/porcentajes';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

interface Borrador {
  activo: boolean;
  descuento: string;
  minimo: string;
}

function crearBorrador(configuracion: ConfiguracionMayorista): Borrador {
  return {
    activo: configuracion.activo,
    descuento: formatearPorcentajeEditable(configuracion.descuentoPorcentaje),
    minimo:
      configuracion.compraMinima === null ? '' : formatearMontoEditable(configuracion.compraMinima),
  };
}

function describirProductos(cantidad: number): string {
  if (cantidad === 0) {
    return 'Ningún producto tiene precio propio: todos usan el descuento general.';
  }
  return cantidad === 1
    ? '1 producto usa su precio propio en vez del descuento general.'
    : `${cantidad} productos usan su precio propio en vez del descuento general.`;
}

function RenovarEnlace() {
  const clienteConsultas = useQueryClient();
  const [confirmando, asignarConfirmando] = useState(false);
  const renovacion = useMutation({
    mutationFn: renovarEnlaceMayorista,
    onSuccess: async function (configuracion) {
      clienteConsultas.setQueryData(clavesMayorista.configuracion, configuracion);
      asignarConfirmando(false);
      await clienteConsultas.invalidateQueries({ queryKey: clavesEnlaces.tienda });
    },
  });
  return (
    <FilaCuenta
      titulo="Cambiar el enlace"
      icono={Link2}
      detalle="Úsalo si el enlace llegó a alguien que no debía verlo."
      acciones={
        !confirmando && (
          <Boton
            onClick={function () {
              renovacion.reset();
              asignarConfirmando(true);
            }}
          >
            Cambiar
          </Boton>
        )
      }
      contenido={
        renovacion.isSuccess &&
        !confirmando && (
          <AvisoExito mensaje="El enlace cambió. Compártelo de nuevo con tus clientes mayoristas." />
        )
      }
    >
      {confirmando && (
        <>
          <Aviso variante="advertencia" titulo="El enlace actual dejará de abrir">
            Tendrás que compartir el nuevo con todos tus clientes mayoristas, también su código QR.
          </Aviso>
          <ErroresApi error={renovacion.error} />
          <div className="flex flex-wrap gap-2">
            <Boton
              variante="principal"
              disabled={renovacion.isPending}
              onClick={function () {
                renovacion.mutate();
              }}
            >
              {renovacion.isPending ? 'Cambiando…' : 'Cambiar enlace'}
            </Boton>
            <Boton
              variante="texto"
              disabled={renovacion.isPending}
              onClick={function () {
                asignarConfirmando(false);
              }}
            >
              Cancelar
            </Boton>
          </div>
        </>
      )}
    </FilaCuenta>
  );
}

function EnlaceMayorista({ configuracion }: { configuracion: ConfiguracionMayorista }) {
  const enlaces = useQuery({ queryKey: clavesEnlaces.tienda, queryFn: obtenerEnlacesTienda });
  if (!configuracion.activo || !configuracion.codigo) {
    return (
      <p className="text-cuerpo text-texto-suave">
        El enlace aparece aquí cuando actives el catálogo y guardes los cambios.
      </p>
    );
  }
  if (enlaces.isError) {
    return (
      <MensajeError
        error={enlaces.error}
        alReintentar={function () {
          void enlaces.refetch();
        }}
      />
    );
  }
  return (
    <>
      {enlaces.data && !enlaces.data.tienda && (
        <Aviso variante="advertencia" titulo="La dirección pública no está configurada">
          El enlace aparecerá aquí cuando Almacenity configure su dominio público.
        </Aviso>
      )}
      <TarjetaFilas>
        {enlaces.data?.tienda && (
          <FilaEnlace
            key={configuracion.codigo}
            titulo="Catálogo mayorista"
            descripcion="Quien tenga este enlace puede ver los precios mayoristas y reenviarlo."
            icono={Package}
            url={new URL(rutaMayorista(configuracion.codigo), enlaces.data.tienda).href}
            archivoQr={`qr-${enlaces.data.subdominio}${RUTA_MAYORISTA.replace('/', '-')}`}
          />
        )}
        <RenovarEnlace />
      </TarjetaFilas>
    </>
  );
}

function EditorMayorista({ configuracion }: { configuracion: ConfiguracionMayorista }) {
  const clienteConsultas = useQueryClient();
  const [borrador, asignarBorrador] = useState(function () {
    return crearBorrador(configuracion);
  });
  const [errores, asignarErrores] = useState({ descuento: '', minimo: '' });
  const guardado = useMutation({
    mutationFn: guardarConfiguracionMayorista,
    onSuccess: async function (guardada) {
      clienteConsultas.setQueryData(clavesMayorista.configuracion, guardada);
      asignarBorrador(crearBorrador(guardada));
      await clienteConsultas.invalidateQueries({ queryKey: clavesEnlaces.tienda });
    },
  });

  function cambiar(cambios: Partial<Borrador>) {
    guardado.reset();
    asignarBorrador({ ...borrador, ...cambios });
  }

  function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const descuento = interpretarPorcentaje(borrador.descuento);
    const sinMinimo = borrador.minimo.trim() === '';
    const compraMinima = sinMinimo ? null : interpretarMonto(borrador.minimo);
    const minimoValido = sinMinimo || compraMinima !== null;
    asignarErrores({
      descuento: descuento.valido ? '' : MENSAJE_PORCENTAJE_INVALIDO,
      minimo: minimoValido ? '' : MENSAJE_MONTO_INVALIDO,
    });
    if (descuento.valido && minimoValido) {
      guardado.mutate({
        activo: borrador.activo,
        descuentoPorcentaje: descuento.valor,
        compraMinima,
      });
    }
  }

  return (
    <>
      <form className="flex flex-col gap-8" onSubmit={guardar}>
        <fieldset disabled={guardado.isPending} className="flex min-w-0 flex-col gap-8">
          <SeccionCuenta
            titulo="Estado"
            descripcion="Apagado, el enlace deja de abrir. La configuración y los precios se conservan."
          >
            <label className="flex min-h-control items-center gap-3 text-cuerpo text-texto">
              <input
                type="checkbox"
                checked={borrador.activo}
                onChange={function (evento) {
                  cambiar({ activo: evento.target.checked });
                }}
                className="size-5 shrink-0 accent-primario"
              />
              Activar el catálogo mayorista
            </label>
          </SeccionCuenta>
          <SeccionCuenta
            titulo="Precios"
            descripcion="El descuento general se aplica al precio normal de todos los productos que no tengan un precio mayorista propio."
          >
            <div className="w-full max-w-sm">
              <CampoDescuento
                id="descuento-mayorista"
                etiqueta="Descuento general (opcional)"
                valor={borrador.descuento}
                error={errores.descuento}
                alCambiar={function (descuento) {
                  cambiar({ descuento });
                }}
              />
            </div>
            <p className="text-cuerpo text-texto-suave">
              Este descuento no se suma al descuento del producto: el cliente mayorista paga el
              menor de los dos precios.
            </p>
            <TarjetaFilas>
              <FilaCuenta
                titulo="Precios por producto"
                icono={Package}
                detalle={
                  <>
                    <p>{describirProductos(configuracion.productosConPrecio)}</p>
                    <p>Se definen en la ficha de cada producto, en «Precio mayorista».</p>
                  </>
                }
                acciones={<EnlaceBoton to="/productos">Ir a productos</EnlaceBoton>}
              />
            </TarjetaFilas>
          </SeccionCuenta>
          <SeccionCuenta
            titulo="Compra mínima"
            descripcion="El total que debe alcanzar cada pedido mayorista. Déjalo vacío para no exigirlo."
          >
            <div className="w-full max-w-sm">
              <CampoMonto
                id="compra-minima"
                etiqueta="Compra mínima (opcional)"
                opcional
                valor={borrador.minimo}
                error={errores.minimo}
                alCambiar={function (minimo) {
                  cambiar({ minimo });
                }}
              />
            </div>
          </SeccionCuenta>
        </fieldset>
        <div className="flex flex-col items-start gap-4 border-t border-borde pt-6">
          <ErroresApi error={guardado.error} />
          {guardado.isSuccess && <AvisoExito mensaje="El catálogo mayorista se guardó." />}
          <Boton type="submit" variante="principal" disabled={guardado.isPending}>
            {guardado.isPending ? 'Guardando…' : 'Guardar cambios'}
          </Boton>
        </div>
      </form>
      <SeccionCuenta
        titulo="Enlace"
        descripcion="No aparece en tu catálogo público ni en tu página de bienvenida. Compártelo solo con quien quieras."
      >
        <EnlaceMayorista configuracion={configuracion} />
      </SeccionCuenta>
    </>
  );
}

export function PaginaMayorista() {
  useTituloDocumento('Catálogo mayorista');
  const consulta = useQuery({
    queryKey: clavesMayorista.configuracion,
    queryFn: obtenerConfiguracionMayorista,
    refetchOnWindowFocus: false,
  });
  return (
    <div className="@container flex w-full max-w-6xl flex-col gap-8">
      <header className="flex flex-col items-start gap-3">
        <EnlaceBoton to="/enlaces" variante="texto" icono={ArrowLeft}>
          Volver a Enlaces y dominio
        </EnlaceBoton>
        <Heading level={1}>Catálogo mayorista</Heading>
        <p className="text-cuerpo text-texto-suave">
          Los mismos productos con precios para mayoristas, en un enlace que solo abre quien lo
          recibe.
        </p>
      </header>
      {consulta.isPending && (
        <p role="status" className="text-texto-suave">
          Cargando el catálogo mayorista…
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
      {consulta.data && <EditorMayorista configuracion={consulta.data} />}
    </div>
  );
}
