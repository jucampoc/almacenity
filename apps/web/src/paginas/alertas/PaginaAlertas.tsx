import { PackageX, TriangleAlert } from 'lucide-react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import type { AlertaStock, FiltroAlertas } from '@almacenity/tipos';
import {
  actualizarVariante,
  clavesInventario,
  invalidarProductosYAlertas,
  listarAlertas,
  listarCategorias,
} from '../../api/inventario';
import { AvisoExito } from '../../componentes/AvisoExito';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { MiniaturaProducto } from '../../componentes/MiniaturaProducto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { formatearPesos } from '../../utilidades/formato';
import type { EstadoReposicion, LineaReposicion } from '../../utilidades/navegacion';
import { useFiltrosUrl } from '../../utilidades/useFiltrosUrl';

const RUTA_ENTRADA = '/movimientos?tipo=entrada';
const MENSAJE_MINIMO_INVALIDO = 'Escribe un número entero mayor o igual a 0';
const ALERTAS_POR_PAGINA = 10;

function leerCategoria(valor: string | null): number | undefined {
  const numero = Number(valor);
  return valor && Number.isInteger(numero) && numero > 0 ? numero : undefined;
}

function nombreAlerta(alerta: AlertaStock): string {
  return alerta.variante
    ? `${alerta.producto.nombre} (${alerta.variante})`
    : alerta.producto.nombre;
}

function aReposicion(alerta: AlertaStock): LineaReposicion {
  return {
    varianteId: alerta.varianteId,
    producto: {
      id: alerta.producto.id,
      codigo: alerta.producto.codigo,
      nombre: alerta.producto.nombre,
    },
    variante: alerta.variante,
    stockActual: alerta.stockActual,
    costoPromedio: alerta.costoPromedio,
    cantidad: alerta.faltante,
  };
}

function plural(cantidad: number, singular: string, varios: string): string {
  return `${cantidad} ${cantidad === 1 ? singular : varios}`;
}

interface PropiedadesEditarMinimo {
  alerta: AlertaStock;
  alGuardar: () => void;
  alCancelar: () => void;
}

function EditarMinimo({ alerta, alGuardar, alCancelar }: PropiedadesEditarMinimo) {
  const clienteConsultas = useQueryClient();
  const [valor, asignarValor] = useState(String(alerta.stockMinimo));
  const [error, asignarError] = useState('');
  const idCampo = `minimo-${alerta.varianteId}`;

  const mutacion = useMutation({
    mutationFn: function (stockMinimo: number) {
      return actualizarVariante(alerta.varianteId, { stockMinimo });
    },
    onSuccess: async function () {
      await invalidarProductosYAlertas(clienteConsultas);
      alGuardar();
    },
  });

  function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const limpio = valor.trim();
    if (!/^\d+$/.test(limpio)) {
      asignarError(MENSAJE_MINIMO_INVALIDO);
      return;
    }
    asignarError('');
    mutacion.mutate(Number(limpio));
  }

  return (
    <form onSubmit={guardar} noValidate className="flex flex-col gap-2 rounded-md bg-fondo p-3">
      <label htmlFor={idCampo} className={CLASES_ETIQUETA}>
        Stock mínimo de {nombreAlerta(alerta)}
      </label>
      <input
        id={idCampo}
        inputMode="numeric"
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${idCampo}-error` : undefined}
        value={valor}
        onChange={function (evento) {
          asignarValor(evento.target.value);
        }}
        className={CLASES_CONTROL}
      />
      {error && (
        <p id={`${idCampo}-error`} className="text-cuerpo-pequeno text-error-texto">
          {error}
        </p>
      )}
      <ErroresApi error={mutacion.error} />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={mutacion.isPending}
          className={`${CLASES_BOTON_PRINCIPAL} py-2 text-cuerpo-pequeno`}
        >
          {mutacion.isPending ? 'Guardando…' : 'Guardar'}
        </button>
        <button
          type="button"
          onClick={alCancelar}
          className={`${CLASES_BOTON_SECUNDARIO} py-2 text-cuerpo-pequeno`}
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

interface PropiedadesTarjetaAlerta {
  alerta: AlertaStock;
  alReponer: (alertas: AlertaStock[]) => void;
  alActualizarMinimo: () => void;
}

function TarjetaAlerta({ alerta, alReponer, alActualizarMinimo }: PropiedadesTarjetaAlerta) {
  const [editando, asignarEditando] = useState(false);
  const nombre = nombreAlerta(alerta);
  const disponible = Math.max(alerta.stockDisponible, 0);
  const porcentaje = Math.min(100, Math.round((disponible / alerta.stockMinimo) * 100));

  return (
    <li
      aria-label={nombre}
      className="flex h-full min-w-0 flex-col gap-3 rounded-lg bg-superficie p-4 border border-borde"
    >
      <div className="flex items-start gap-3">
        <MiniaturaProducto
          foto={alerta.producto.fotoPrincipal}
          nombre={alerta.producto.nombre}
          tamano="mediana"
        />
        <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
          <span className="font-semibold break-words text-texto">{alerta.producto.nombre}</span>
          {alerta.variante && (
            <span className="text-cuerpo-pequeno text-texto">{alerta.variante}</span>
          )}
          <span className="text-cuerpo-pequeno text-texto-suave">
            {alerta.producto.codigo} ·{' '}
            {alerta.producto.ubicacion
              ? `${alerta.producto.ubicacion.cuarto} · ${alerta.producto.ubicacion.caja}`
              : 'Sin ubicación'}
          </span>
          {alerta.agotado ? (
            <Etiqueta variante="peligro" icono={PackageX}>
              {' '}
              Agotado{' '}
            </Etiqueta>
          ) : (
            <Etiqueta variante="advertencia" icono={TriangleAlert}>
              Bajo mínimo
            </Etiqueta>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <div
          role="progressbar"
          aria-label={`Disponible de ${nombre}`}
          aria-valuenow={disponible}
          aria-valuemin={0}
          aria-valuemax={alerta.stockMinimo}
          className="h-2 overflow-hidden rounded-full bg-borde"
        >
          <div
            className={`h-full ${alerta.agotado ? 'bg-peligro' : 'bg-advertencia'}`}
            style={{ width: `${porcentaje}%` }}
          />
        </div>
        <div className="flex flex-wrap justify-between gap-x-3 text-cuerpo-pequeno">
          <span className="text-texto">
            Disponible {alerta.stockDisponible} de {alerta.stockMinimo}
          </span>
          <span className="font-medium text-texto">Faltan {alerta.faltante}</span>
        </div>
        {alerta.stockReservado > 0 && (
          <span className="text-cuerpo-pequeno text-texto-suave">
            {alerta.stockReservado} reservadas para pedidos
          </span>
        )}
        <span className="text-cuerpo-pequeno text-texto-suave">
          Reponer cuesta aprox. {formatearPesos(alerta.valorReposicion)}
        </span>
      </div>

      <div className="mt-auto">
        {editando ? (
          <EditarMinimo
            alerta={alerta}
            alGuardar={function () {
              asignarEditando(false);
              alActualizarMinimo();
            }}
            alCancelar={function () {
              asignarEditando(false);
            }}
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={function () {
                alReponer([alerta]);
              }}
              aria-label={`Reponer ${nombre}`}
              className={`${CLASES_BOTON_PRINCIPAL} flex-1 py-2 text-cuerpo-pequeno`}
            >
              Reponer
            </button>
            <button
              type="button"
              onClick={function () {
                asignarEditando(true);
              }}
              aria-label={`Editar mínimo de ${nombre}`}
              className={`${CLASES_BOTON_SECUNDARIO} flex-1 py-2 text-cuerpo-pequeno`}
            >
              Editar mínimo
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

export function PaginaAlertas() {
  const navegar = useNavigate();
  const [aviso, asignarAviso] = useState('');
  const { parametros, busqueda, textoBusqueda, asignarTextoBusqueda, actualizarParametro } =
    useFiltrosUrl();
  const categoriaId = leerCategoria(parametros.get('categoria'));

  const filtro: FiltroAlertas = {};
  if (busqueda) {
    filtro.busqueda = busqueda;
  }
  if (categoriaId !== undefined) {
    filtro.categoriaId = categoriaId;
  }

  const claveFiltro = `${busqueda}|${categoriaId ?? ''}`;
  const [paginacion, asignarPaginacion] = useState({ clave: claveFiltro, pagina: 1 });
  const paginaPedida = paginacion.clave === claveFiltro ? paginacion.pagina : 1;

  function cambiarPagina(pagina: number) {
    asignarPaginacion({ clave: claveFiltro, pagina });
  }

  const categorias = useQuery({ queryKey: clavesInventario.categorias, queryFn: listarCategorias });
  const consulta = useQuery({
    queryKey: clavesInventario.alertas(filtro),
    queryFn: function () {
      return listarAlertas(filtro);
    },
    placeholderData: keepPreviousData,
  });

  function reponer(alertas: AlertaStock[]) {
    const estado: EstadoReposicion = { reposicion: alertas.map(aReposicion) };
    navegar(RUTA_ENTRADA, { state: estado });
  }

  const alertas = consulta.data ?? [];
  const agotadas = alertas.filter(function (alerta) {
    return alerta.agotado;
  }).length;
  const valorTotal = alertas.reduce(function (total, alerta) {
    return total + alerta.valorReposicion;
  }, 0);

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando alertas…
      </p>
    );
  } else if (consulta.isError) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (alertas.length === 0) {
    contenido = (
      <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-exito bg-exito-suave p-6 text-center">
        <span aria-hidden="true" className="text-titulo-grande text-exito-texto">
          ✓
        </span>
        <p className="font-medium text-exito-texto">No hay productos bajo el stock mínimo</p>
      </div>
    );
  } else {
    const totalPaginas = Math.ceil(alertas.length / ALERTAS_POR_PAGINA);
    const pagina = Math.min(paginaPedida, totalPaginas);
    const inicio = (pagina - 1) * ALERTAS_POR_PAGINA;
    const visibles = alertas.slice(inicio, inicio + ALERTAS_POR_PAGINA);
    contenido = (
      <>
        <ul
          aria-label="Alertas de stock"
          className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3"
        >
          {visibles.map(function (alerta) {
            return (
              <TarjetaAlerta
                key={alerta.varianteId}
                alerta={alerta}
                alReponer={reponer}
                alActualizarMinimo={function () {
                  asignarAviso('Mínimo actualizado');
                }}
              />
            );
          })}
        </ul>
        {totalPaginas > 1 && (
          <ControlesPaginacion
            etiqueta="Páginas de alertas"
            pagina={pagina}
            total={totalPaginas}
            alCambiar={cambiarPagina}
          />
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-titulo font-bold text-texto">Alertas de stock</h1>
          {consulta.isSuccess && (
            <p className="text-texto-suave">
              {plural(alertas.length, 'alerta', 'alertas')} ·{' '}
              {plural(agotadas, 'agotada', 'agotadas')} · Reponer todo cuesta aprox.{' '}
              {formatearPesos(valorTotal)}
            </p>
          )}
        </div>
        {alertas.length > 0 && (
          <button
            type="button"
            onClick={function () {
              reponer(alertas);
            }}
            className={CLASES_BOTON_PRINCIPAL}
          >
            Reponer todo
          </button>
        )}
      </div>

      <div className="grid gap-3 rounded-lg bg-superficie p-4 border border-borde sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor="busqueda-alertas" className={CLASES_ETIQUETA}>
            Buscar
          </label>
          <input
            id="busqueda-alertas"
            type="search"
            autoComplete="off"
            placeholder="Nombre o código"
            value={textoBusqueda}
            onChange={function (evento) {
              asignarTextoBusqueda(evento.target.value);
            }}
            className={CLASES_CONTROL}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="categoria-alertas" className={CLASES_ETIQUETA}>
            Categoría
          </label>
          <select
            id="categoria-alertas"
            value={categoriaId ?? ''}
            onChange={function (evento) {
              actualizarParametro('categoria', evento.target.value);
            }}
            className={CLASES_CONTROL}
          >
            <option value="">Todas</option>
            {(categorias.data ?? []).map(function (categoria) {
              return (
                <option key={categoria.id} value={categoria.id}>
                  {categoria.nombre}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {aviso && <AvisoExito mensaje={aviso} />}
      {contenido}
    </div>
  );
}
