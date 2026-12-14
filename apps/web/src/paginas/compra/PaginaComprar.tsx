import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PARAMETRO_EMPRESA_ENLACE,
  RUTA_COMPRA_CENTRAL,
  type PedidoCliente,
  type PerfilCompra,
} from '@almacenity/tipos';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import {
  clavesPromociones,
  consumirTraspasoCompra,
  emitirResultadoCompra,
  obtenerPerfilCompra,
  variantesCompra,
} from '../../api/compra';
import { clavesVentas } from '../../api/ventas';
import {
  descartarCompraEnCurso,
  guardarCompraEnCurso,
  leerCompraEnCurso,
  type CompraEnCurso,
} from '../../compra/almacenamiento';
import { useEnlaceCuenta } from '../../componentes/cuentas/useEnlaceCuenta';
import { IndicadorCarga } from '../../componentes/IndicadorCarga';
import { MiniaturaProducto } from '../../componentes/MiniaturaProducto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { rutaMiPedido } from '../pedidos/navegacion';
import { leerEmpresaPestana } from '../../sesion/almacenamiento';
import { useSesion } from '../../sesion/useSesion';
import { formatearPesos } from '../../utilidades/formato';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { AccesoCompra } from './AccesoCompra';
import { lineasDeCompra, totalDeCompra, type LineaCompra } from '../../compra/lineasCompra';
import { ConfirmacionCompra } from './ConfirmacionCompra';
import { AvisoPerfilInactivo, FormularioPerfilCompra } from './PerfilCompra';

type EstadoTraspaso =
  | { tipo: 'cargando' }
  | { tipo: 'vencido'; error: unknown }
  | { tipo: 'listo'; compra: CompraEnCurso };

interface PedidoTerminado {
  pedido: PedidoCliente;
  urlTienda: string | null;
}

function MarcoCompra({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-dvh bg-fondo px-4 py-6">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
        <img src="/logo-completo.webp" alt="Almacenity" width={120} height={96} />
        {children}
      </div>
    </main>
  );
}

function TraspasoVencido({ error }: { error: unknown }) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3 rounded-lg border border-borde bg-superficie p-6 text-center">
      <TriangleAlert size={TAMANO_ICONO.vacio} className="text-advertencia" aria-hidden="true" />
      <h1 className="text-titulo font-bold text-texto">El enlace de compra no es válido</h1>
      {error ? (
        <ErroresApi error={error} />
      ) : (
        <p className="text-texto-suave">El enlace está incompleto o venció.</p>
      )}
      <p className="text-cuerpo-pequeno text-texto-suave">
        Vuelve a la tienda y elige «Continuar compra» de nuevo. Tu carrito sigue guardado en la
        tienda.
      </p>
    </div>
  );
}

function ResumenCompra({ lineas }: { lineas: LineaCompra[] }) {
  return (
    <section
      aria-labelledby="titulo-resumen"
      className="flex flex-col rounded-lg border border-borde bg-superficie px-4 py-3"
    >
      <h2 id="titulo-resumen" className="text-subtitulo font-semibold text-texto">
        Tu pedido
      </h2>
      <ul aria-label="Productos del pedido" className="divide-y divide-borde">
        {lineas.map(function (linea) {
          const variante = linea.variante;
          const nombre = variante.variante
            ? `${variante.nombre} (${variante.variante})`
            : variante.nombre;
          return (
            <li key={variante.varianteId} aria-label={nombre} className="flex gap-3 py-3">
              <MiniaturaProducto
                foto={
                  variante.fotoMiniatura
                    ? { url: variante.fotoMiniatura, urlMiniatura: variante.fotoMiniatura }
                    : null
                }
                nombre={variante.nombre}
                tamano="mediana"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="font-medium text-texto">{variante.nombre}</span>
                {variante.variante && (
                  <span className="text-cuerpo-pequeno text-texto">{variante.variante}</span>
                )}
                <span className="text-cuerpo-pequeno text-texto-suave">
                  {linea.cantidad} × {formatearPesos(variante.precio)}
                </span>
                {linea.cantidad !== linea.solicitada && (
                  <span className="text-cuerpo-pequeno text-advertencia-texto">
                    {linea.cantidad === 0
                      ? 'Sin disponibilidad'
                      : `Pediste ${linea.solicitada}; hay ${linea.cantidad}`}
                  </span>
                )}
              </div>
              <span className="font-semibold text-texto">
                {formatearPesos(totalDeCompra([linea]))}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="flex items-center justify-between border-t border-borde py-3">
        <span className="text-texto">Total</span>
        <span className="text-subtitulo font-bold text-texto">
          {formatearPesos(totalDeCompra(lineas))}
        </span>
      </div>
    </section>
  );
}

function PedidoRecibido({ terminado }: { terminado: PedidoTerminado }) {
  const { pedido, urlTienda } = terminado;
  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3 rounded-lg border border-borde bg-superficie p-6 text-center">
      <CircleCheck size={TAMANO_ICONO.vacio} className="text-exito" aria-hidden="true" />
      <h1 className="text-titulo font-bold text-texto">Pedido #{pedido.numero} recibido</h1>
      <p className="text-texto-suave">
        {`Total ${formatearPesos(pedido.total)}. La bodega revisará tu pedido y te confirmará la factura.`}
      </p>
      <div className="flex w-full flex-col gap-2">
        {urlTienda && (
          <a href={urlTienda} className={`${CLASES_BOTON_PRINCIPAL} text-center`}>
            Volver a la tienda
          </a>
        )}
        <Link
          to={rutaMiPedido(pedido.numero)}
          className={`${urlTienda ? CLASES_BOTON_SECUNDARIO : CLASES_BOTON_PRINCIPAL} text-center`}
        >
          Ver mi pedido
        </Link>
      </div>
    </div>
  );
}

function AvisoCuentaNoCliente() {
  const { cerrarSesion } = useSesion();
  return (
    <div
      role="note"
      className="flex flex-col gap-3 rounded-md bg-informacion-suave px-4 py-3 text-cuerpo text-informacion-texto"
    >
      <p className="font-semibold">Necesitas una cuenta de cliente para hacer este pedido</p>
      <p>Entraste con una cuenta del personal. Cierra sesión y entra con tu cuenta de cliente.</p>
      <button
        type="button"
        onClick={cerrarSesion}
        className={`${CLASES_BOTON_SECUNDARIO} self-start`}
      >
        Cerrar sesión
      </button>
    </div>
  );
}

interface PropiedadesEtapaCliente {
  codigoEmpresa: string;
  lineas: LineaCompra[];
  alRevalidar: () => Promise<unknown>;
  alTerminar: (terminado: PedidoTerminado) => void;
}

function EtapaCliente({ codigoEmpresa, lineas, alRevalidar, alTerminar }: PropiedadesEtapaCliente) {
  const clienteConsultas = useQueryClient();
  const clave = ['compra', 'perfil', codigoEmpresa];
  const consulta = useQuery({ queryKey: clave, queryFn: obtenerPerfilCompra });
  const [editando, asignarEditando] = useState(false);

  if (consulta.isPending) {
    return <IndicadorCarga />;
  }
  if (consulta.isError) {
    return <ErroresApi error={consulta.error} />;
  }
  const perfil = consulta.data.perfil;

  function alGuardar(nuevo: PerfilCompra) {
    clienteConsultas.setQueryData(clave, { ...consulta.data, perfil: nuevo });
    void clienteConsultas.invalidateQueries({ queryKey: clavesPromociones.estado });
    asignarEditando(false);
  }

  if (perfil && !perfil.activo) {
    return <AvisoPerfilInactivo />;
  }
  if (!perfil || editando) {
    return (
      <FormularioPerfilCompra
        perfil={perfil}
        promociones={consulta.data.promociones}
        alGuardar={alGuardar}
        alVincular={function () {
          void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.misPedidos });
          void consulta.refetch();
        }}
        alCancelar={
          perfil
            ? function () {
                asignarEditando(false);
              }
            : undefined
        }
      />
    );
  }

  async function alCrear(pedido: PedidoCliente) {
    void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.misPedidos });
    const urlTienda = await emitirResultadoCompra(pedido.numero).then(
      function (emitido) {
        return emitido.url;
      },
      function () {
        return null;
      },
    );
    descartarCompraEnCurso();
    alTerminar({ pedido, urlTienda });
  }

  return (
    <ConfirmacionCompra
      lineas={lineas}
      perfil={perfil}
      alEditarPerfil={function () {
        asignarEditando(true);
      }}
      alRevalidar={alRevalidar}
      alCrear={function (pedido) {
        void alCrear(pedido);
      }}
    />
  );
}

interface PropiedadesFlujo {
  compra: CompraEnCurso;
  alTerminar: (terminado: PedidoTerminado) => void;
}

function FlujoCompra({ compra, alTerminar }: PropiedadesFlujo) {
  const { usuario, cargando, sesionCentral } = useSesion();
  const ids = compra.lineas.map(function (linea) {
    return linea.varianteId;
  });
  const variantes = useQuery({
    queryKey: ['compra', 'variantes', compra.codigoEmpresa, ids],
    queryFn: function () {
      return variantesCompra(compra.codigoEmpresa, ids);
    },
  });

  if (cargando || variantes.isPending) {
    return <IndicadorCarga />;
  }
  if (variantes.isError) {
    return <ErroresApi error={variantes.error} />;
  }
  const lineas = lineasDeCompra(compra.lineas, variantes.data);
  const sesionDeEstaTienda =
    usuario !== null && sesionCentral && leerEmpresaPestana() === compra.codigoEmpresa;
  const rutaRetorno = `${RUTA_COMPRA_CENTRAL}?${PARAMETRO_EMPRESA_ENLACE}=${encodeURIComponent(compra.codigoEmpresa)}`;

  let etapa: ReactNode;
  if (!sesionDeEstaTienda) {
    etapa = (
      <AccesoCompra
        codigoEmpresa={compra.codigoEmpresa}
        rutaRetorno={rutaRetorno}
        otraEmpresa={usuario !== null && sesionCentral}
      />
    );
  } else if (usuario.clase !== 'cliente') {
    etapa = <AvisoCuentaNoCliente />;
  } else {
    etapa = (
      <EtapaCliente
        codigoEmpresa={compra.codigoEmpresa}
        lineas={lineas}
        alRevalidar={variantes.refetch}
        alTerminar={alTerminar}
      />
    );
  }

  return (
    <div className="@container">
      <h1 className="mb-4 text-titulo font-bold text-texto">Finalizar compra</h1>
      <div className="grid gap-6 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] @3xl:items-start">
        <div className="flex flex-col gap-4 rounded-lg border border-borde bg-superficie p-4 sm:p-6">
          {etapa}
        </div>
        <ResumenCompra lineas={lineas} />
      </div>
    </div>
  );
}

export function PaginaComprar() {
  useTituloDocumento('Finalizar compra');
  const enlace = useEnlaceCuenta();
  const ubicacion = useLocation();
  const [codigoEmpresa] = useState(function () {
    return (
      enlace?.codigoEmpresa ??
      new URLSearchParams(ubicacion.search).get(PARAMETRO_EMPRESA_ENLACE) ??
      ''
    );
  });
  const [estado, asignarEstado] = useState<EstadoTraspaso>(function () {
    if (enlace) {
      return { tipo: 'cargando' };
    }
    const guardada = codigoEmpresa ? leerCompraEnCurso(codigoEmpresa) : null;
    return guardada ? { tipo: 'listo', compra: guardada } : { tipo: 'vencido', error: null };
  });
  const [terminado, asignarTerminado] = useState<PedidoTerminado | null>(null);
  const iniciado = useRef(false);

  useEffect(
    function () {
      if (!enlace || iniciado.current) {
        return;
      }
      iniciado.current = true;
      consumirTraspasoCompra(enlace.codigoEmpresa, enlace.token)
        .then(function (consumido) {
          const compra = { codigoEmpresa: consumido.codigoEmpresa, lineas: consumido.lineas };
          guardarCompraEnCurso(compra);
          asignarEstado({ tipo: 'listo', compra });
        })
        .catch(function (motivo: unknown) {
          const guardada = leerCompraEnCurso(enlace.codigoEmpresa);
          asignarEstado(
            guardada ? { tipo: 'listo', compra: guardada } : { tipo: 'vencido', error: motivo },
          );
        });
    },
    [enlace],
  );

  let contenido: ReactNode;
  if (terminado) {
    contenido = <PedidoRecibido terminado={terminado} />;
  } else if (estado.tipo === 'cargando') {
    contenido = <IndicadorCarga />;
  } else if (estado.tipo === 'vencido') {
    contenido = <TraspasoVencido error={estado.error} />;
  } else {
    contenido = <FlujoCompra compra={estado.compra} alTerminar={asignarTerminado} />;
  }
  return <MarcoCompra>{contenido}</MarcoCompra>;
}
