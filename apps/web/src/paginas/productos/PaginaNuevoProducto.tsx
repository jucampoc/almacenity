import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import type {
  Categoria,
  ProductoDetalle,
  SolicitudCrearProducto,
  SolicitudVarianteNueva,
} from '@almacenity/tipos';
import { mensajesDeError } from '../../api/cliente';
import {
  clavesInventario,
  crearCategoria,
  crearProducto,
  invalidarProductosYAlertas,
  listarCategorias,
  subirFoto,
} from '../../api/inventario';
import { CampoMonto } from '../../componentes/formulario/CampoMonto';
import { CampoSelector } from '../../componentes/formulario/CampoSelector';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_BOTON_TEXTO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { interpretarMonto } from '../../utilidades/montos';
import { interpretarPorcentaje, MENSAJE_PORCENTAJE_INVALIDO } from '../../utilidades/porcentajes';
import { CampoDescuento } from '../../componentes/precios/CampoDescuento';
import { VistaPreviaDescuento } from '../../componentes/precios/VistaPreviaDescuento';
import type { EstadoConAviso } from '../../utilidades/navegacion';
import { clavesCatalogo, listarCategoriasCatalogo } from '../../api/catalogo';
import { AvisoExito } from '../../componentes/AvisoExito';
import { RUTA_INICIO } from '../../rutas/navegacion';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { ListaSubidas } from './ListaSubidas';
import { clasificarArchivos, MAXIMO_FOTOS, type Subida } from './reglasFotos';
import { SelectorFotosNuevoProducto } from './SelectorFotosNuevoProducto';

const MINIMO_VARIANTES = 2;
const MAXIMO_VARIANTES = 50;
const MENSAJE_MONTO_INVALIDO = 'Escribe un valor válido, por ejemplo 22.000 o 12.500,50';
const AVISO_PRODUCTO_CREADO = 'Producto creado. Agrega una foto para el catálogo.';
const AVISO_PRODUCTO_CREADO_SIN_FICHA = 'Producto creado.';
const AVISO_PRODUCTO_CON_FOTOS = 'Producto creado con sus fotos.';

interface FotoSeleccionada extends Subida {
  archivo: File;
}

interface FilaVariante {
  clave: number;
  nombre: string;
  codigo: string;
  costo: string;
  stockMinimo: string;
  stockInicial: string;
}

const MENSAJE_STOCK_INICIAL_INVALIDO = 'Escribe un número entero de 0 en adelante, sin decimales';
const AYUDA_STOCK_INICIAL = 'Unidades que ya tienes. Se registran como entrada de mercancía.';
const AYUDA_STOCK_MINIMO = 'Por debajo de este número aparece en alertas de stock.';

function crearFila(clave: number): FilaVariante {
  return { clave, nombre: '', codigo: '', costo: '', stockMinimo: '0', stockInicial: '0' };
}

function interpretarStockInicial(texto: string): number | null {
  const limpio = texto.trim();
  return /^\d+$/.test(limpio) ? Number(limpio) : null;
}

function ordenarCategorias(categorias: Categoria[]): Categoria[] {
  return [...categorias].sort(function (a, b) {
    return a.nombre.localeCompare(b.nombre, 'es');
  });
}

interface PropiedadesSelectorCategoria {
  categoriaId: string;
  alCambiar: (categoriaId: string) => void;
}

function SelectorCategoria({ categoriaId, alCambiar }: PropiedadesSelectorCategoria) {
  const clienteConsultas = useQueryClient();
  const [creando, asignarCreando] = useState(false);
  const [nombre, asignarNombre] = useState('');
  const puedeVerProductos = useTienePermiso('productos.ver');
  const puedeCrearCategorias = useTienePermiso('categorias.gestionar');
  const claveCategorias = puedeVerProductos
    ? clavesInventario.categorias
    : clavesCatalogo.categorias;
  const categorias = useQuery({
    queryKey: claveCategorias,
    queryFn: puedeVerProductos ? listarCategorias : listarCategoriasCatalogo,
  });

  const mutacion = useMutation({
    mutationFn: function (nombreCategoria: string) {
      return crearCategoria({ nombre: nombreCategoria });
    },
    onSuccess: async function (categoria) {
      clienteConsultas.setQueryData<Categoria[]>(claveCategorias, function (anteriores) {
        return ordenarCategorias([...(anteriores ?? []), categoria]);
      });
      alCambiar(String(categoria.id));
      asignarNombre('');
      asignarCreando(false);
      await clienteConsultas.invalidateQueries({ queryKey: claveCategorias });
    },
  });

  return (
    <div className="flex flex-col gap-2">
      <CampoSelector
        id="categoria"
        etiqueta="Categoría"
        required
        value={categoriaId}
        onChange={function (evento) {
          alCambiar(evento.target.value);
        }}
      >
        <option value="">Selecciona una categoría</option>
        {(categorias.data ?? []).map(function (categoria) {
          return (
            <option key={categoria.id} value={categoria.id}>
              {categoria.nombre}
            </option>
          );
        })}
      </CampoSelector>
      {!puedeVerProductos && (
        <p className="text-cuerpo-pequeno text-texto-suave">
          Solo aparecen las categorías que ya tienen productos en el catálogo.
        </p>
      )}
      {categorias.isError && <ErroresApi error={categorias.error} />}
      {!puedeCrearCategorias ? null : creando ? (
        <div className="flex flex-col gap-2 rounded-md bg-fondo p-3">
          <div className="flex gap-2">
            <input
              aria-label="Nombre de la nueva categoría"
              maxLength={60}
              value={nombre}
              onChange={function (evento) {
                asignarNombre(evento.target.value);
              }}
              className={`${CLASES_CONTROL} min-w-0 flex-1`}
            />
            <button
              type="button"
              disabled={mutacion.isPending}
              onClick={function () {
                mutacion.mutate(nombre);
              }}
              className={CLASES_BOTON_PRINCIPAL}
            >
              {mutacion.isPending ? 'Creando…' : 'Crear categoría'}
            </button>
          </div>
          <ErroresApi error={mutacion.error} />
        </div>
      ) : (
        <button
          type="button"
          onClick={function () {
            asignarCreando(true);
          }}
          className={`${CLASES_BOTON_TEXTO} -ml-2 self-start`}
        >
          Nueva categoría
        </button>
      )}
    </div>
  );
}

export function PaginaNuevoProducto() {
  const [creados, asignarCreados] = useState(0);
  return (
    <FormularioNuevoProducto
      key={creados}
      aviso={creados > 0 ? AVISO_PRODUCTO_CREADO_SIN_FICHA : null}
      alCrearSinFicha={function () {
        asignarCreados(creados + 1);
      }}
    />
  );
}

interface PropiedadesFormularioNuevoProducto {
  aviso: string | null;
  alCrearSinFicha: () => void;
}

function FormularioNuevoProducto({ aviso, alCrearSinFicha }: PropiedadesFormularioNuevoProducto) {
  const clienteConsultas = useQueryClient();
  const navegar = useNavigate();
  const puedeVerProductos = useTienePermiso('productos.ver');
  const puedeRegistrarStock = useTienePermiso('movimientos.registrar');
  const siguienteClave = useRef(MINIMO_VARIANTES);
  const [codigo, asignarCodigo] = useState('');
  const [nombre, asignarNombre] = useState('');
  const [descripcion, asignarDescripcion] = useState('');
  const [categoriaId, asignarCategoriaId] = useState('');
  const [precio, asignarPrecio] = useState('');
  const [descuento, asignarDescuento] = useState('');
  const [tieneVariantes, asignarTieneVariantes] = useState(false);
  const [costo, asignarCosto] = useState('');
  const [stockMinimo, asignarStockMinimo] = useState('0');
  const [stockInicial, asignarStockInicial] = useState('0');
  const [filas, asignarFilas] = useState<FilaVariante[]>([crearFila(0), crearFila(1)]);
  const [erroresMonto, asignarErroresMonto] = useState<Record<string, string>>({});
  const siguienteFoto = useRef(0);
  const [fotos, asignarFotos] = useState<FotoSeleccionada[]>([]);
  const [rechazosFotos, asignarRechazosFotos] = useState<string[]>([]);
  const [productoCreado, asignarProductoCreado] = useState<ProductoDetalle | null>(null);
  const [subiendoFotos, asignarSubiendoFotos] = useState(false);

  function finalizar(producto: ProductoDetalle, avisoFicha: string) {
    const estado: EstadoConAviso = { aviso: avisoFicha };
    if (puedeVerProductos) {
      navegar(`/productos/${producto.id}`, { state: estado });
    } else {
      alCrearSinFicha();
    }
  }

  function actualizarFoto(clave: string, cambios: Partial<FotoSeleccionada>) {
    asignarFotos(function (anteriores) {
      return anteriores.map(function (foto) {
        return foto.clave === clave ? { ...foto, ...cambios } : foto;
      });
    });
  }

  async function subirFotos(producto: ProductoDetalle, pendientes: FotoSeleccionada[]) {
    asignarSubiendoFotos(true);
    let fallidas = 0;
    for (const foto of pendientes) {
      actualizarFoto(foto.clave, { estado: 'subiendo', mensaje: undefined });
      try {
        await subirFoto(producto.id, foto.archivo);
        actualizarFoto(foto.clave, { estado: 'lista' });
      } catch (error) {
        fallidas += 1;
        actualizarFoto(foto.clave, {
          estado: 'error',
          mensaje: mensajesDeError(error).join('. '),
        });
      }
    }
    await invalidarProductosYAlertas(clienteConsultas);
    if (fallidas === 0) {
      finalizar(producto, AVISO_PRODUCTO_CON_FOTOS);
    } else {
      asignarSubiendoFotos(false);
    }
  }

  function agregarFotos(archivos: File[]) {
    const { aceptados, rechazos } = clasificarArchivos(archivos, MAXIMO_FOTOS - fotos.length);
    asignarRechazosFotos(rechazos);
    const nuevas = aceptados.map(function (archivo): FotoSeleccionada {
      const clave = String(siguienteFoto.current);
      siguienteFoto.current += 1;
      return { clave, nombre: archivo.name, estado: 'espera', archivo };
    });
    asignarFotos([...fotos, ...nuevas]);
  }

  function quitarFoto(clave: string) {
    asignarRechazosFotos([]);
    asignarFotos(
      fotos.filter(function (foto) {
        return foto.clave !== clave;
      }),
    );
  }

  const mutacion = useMutation({
    mutationFn: function (solicitud: SolicitudCrearProducto) {
      return crearProducto(solicitud);
    },
    onSuccess: async function (producto) {
      await invalidarProductosYAlertas(clienteConsultas);
      if (fotos.length === 0) {
        finalizar(producto, AVISO_PRODUCTO_CREADO);
        return;
      }
      asignarProductoCreado(producto);
      await subirFotos(producto, fotos);
    },
  });

  function actualizarFila(clave: number, cambios: Partial<FilaVariante>) {
    asignarFilas(function (anteriores) {
      return anteriores.map(function (fila) {
        return fila.clave === clave ? { ...fila, ...cambios } : fila;
      });
    });
  }

  const vistaDescuento = interpretarPorcentaje(descuento);

  function agregarFila() {
    const clave = siguienteClave.current;
    siguienteClave.current += 1;
    asignarFilas(function (anteriores) {
      return [...anteriores, crearFila(clave)];
    });
  }

  function quitarFila(clave: number) {
    asignarFilas(function (anteriores) {
      return anteriores.filter(function (fila) {
        return fila.clave !== clave;
      });
    });
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const errores: Record<string, string> = {};
    const precioInterpretado = interpretarMonto(precio);
    if (precioInterpretado === null) {
      errores.precio = MENSAJE_MONTO_INVALIDO;
    }
    const descuentoInterpretado = interpretarPorcentaje(descuento);
    if (!descuentoInterpretado.valido) {
      errores.descuento = MENSAJE_PORCENTAJE_INVALIDO;
    }

    let variantes: SolicitudVarianteNueva[];
    if (tieneVariantes) {
      variantes = filas.map(function (fila) {
        const costoFila = interpretarMonto(fila.costo);
        if (costoFila === null) {
          errores[`costo-${fila.clave}`] = MENSAJE_MONTO_INVALIDO;
        }
        const variante: SolicitudVarianteNueva = {
          nombre: fila.nombre,
          codigo: fila.codigo.trim() || undefined,
          costo: costoFila ?? 0,
          stockMinimo: Number(fila.stockMinimo),
        };
        if (puedeRegistrarStock) {
          const inicialFila = interpretarStockInicial(fila.stockInicial);
          if (inicialFila === null) {
            errores[`stock-inicial-${fila.clave}`] = MENSAJE_STOCK_INICIAL_INVALIDO;
          }
          variante.stockInicial = inicialFila ?? 0;
        }
        return variante;
      });
    } else {
      const costoUnico = interpretarMonto(costo);
      if (costoUnico === null) {
        errores.costo = MENSAJE_MONTO_INVALIDO;
      }
      const unica: SolicitudVarianteNueva = {
        costo: costoUnico ?? 0,
        stockMinimo: Number(stockMinimo),
      };
      if (puedeRegistrarStock) {
        const inicialUnico = interpretarStockInicial(stockInicial);
        if (inicialUnico === null) {
          errores['stock-inicial'] = MENSAJE_STOCK_INICIAL_INVALIDO;
        }
        unica.stockInicial = inicialUnico ?? 0;
      }
      variantes = [unica];
    }

    asignarErroresMonto(errores);
    if (Object.keys(errores).length > 0) {
      return;
    }
    mutacion.mutate({
      codigo,
      nombre,
      descripcion: descripcion.trim() || undefined,
      categoriaId: Number(categoriaId),
      precio: precioInterpretado as number,
      descuentoPorcentaje: descuentoInterpretado.valido ? descuentoInterpretado.valor : null,
      manejaVariantes: tieneVariantes,
      variantes,
    });
  }

  if (productoCreado) {
    const pendientes = fotos.filter(function (foto) {
      return foto.estado !== 'lista';
    });
    return (
      <div className="flex max-w-3xl flex-col gap-4">
        <h1 className="text-titulo font-bold text-texto">Nuevo producto</h1>
        <section
          aria-labelledby="titulo-fotos-producto-creado"
          className="flex flex-col gap-4 rounded-lg bg-superficie p-4 border border-borde md:p-6"
        >
          <h2
            id="titulo-fotos-producto-creado"
            className="text-cuerpo-destacado font-semibold text-texto"
          >
            Producto {codigo} creado
          </h2>
          {subiendoFotos ? (
            <p role="status" className="text-texto-suave">
              Subiendo fotos…
            </p>
          ) : (
            <p role="alert" className="text-error-texto">
              El producto ya quedó guardado, pero{' '}
              {pendientes.length === 1 ? 'una foto' : `${pendientes.length} fotos`} no se{' '}
              {pendientes.length === 1 ? 'pudo' : 'pudieron'} subir.
            </p>
          )}
          <ListaSubidas subidas={fotos} />
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={subiendoFotos}
              onClick={function () {
                void subirFotos(productoCreado, pendientes);
              }}
              className={CLASES_BOTON_PRINCIPAL}
            >
              Reintentar fotos pendientes
            </button>
            <button
              type="button"
              disabled={subiendoFotos}
              onClick={function () {
                finalizar(productoCreado, AVISO_PRODUCTO_CREADO);
              }}
              className={CLASES_BOTON_SECUNDARIO}
            >
              Continuar sin estas fotos
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <h1 className="text-titulo font-bold text-texto">Nuevo producto</h1>
      {aviso && <AvisoExito mensaje={aviso} />}
      <form
        onSubmit={enviar}
        className="flex flex-col gap-4 rounded-lg bg-superficie p-4 border border-borde md:p-6"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <CampoTexto
            id="codigo"
            etiqueta="Código"
            required
            maxLength={30}
            autoComplete="off"
            ayuda="Letras, números y guiones."
            value={codigo}
            onChange={function (evento) {
              asignarCodigo(evento.target.value.toUpperCase());
            }}
          />
          <CampoTexto
            id="nombre"
            etiqueta="Nombre"
            required
            maxLength={150}
            autoComplete="off"
            value={nombre}
            onChange={function (evento) {
              asignarNombre(evento.target.value);
            }}
          />
        </div>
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
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectorCategoria categoriaId={categoriaId} alCambiar={asignarCategoriaId} />
          <CampoMonto
            id="precio"
            etiqueta="Precio de venta"
            valor={precio}
            error={erroresMonto.precio}
            alCambiar={asignarPrecio}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <CampoDescuento
            id="descuento"
            valor={descuento}
            error={erroresMonto.descuento}
            alCambiar={asignarDescuento}
          />
          <VistaPreviaDescuento
            precioNormal={interpretarMonto(precio)}
            porcentaje={vistaDescuento.valido ? vistaDescuento.valor : null}
          />
        </div>
        <label className="flex items-center gap-2 text-texto">
          <input
            type="checkbox"
            checked={tieneVariantes}
            onChange={function (evento) {
              asignarTieneVariantes(evento.target.checked);
            }}
            className="h-5 w-5 rounded-sm border-borde-interactivo"
          />
          Este producto tiene variantes (por ejemplo colores o tallas)
        </label>
        {tieneVariantes ? (
          <fieldset className="@container flex flex-col gap-3">
            <legend className="mb-2 text-cuerpo-pequeno font-semibold text-texto">Variantes</legend>
            {filas.map(function (fila, indice) {
              const numero = indice + 1;
              return (
                <div
                  key={fila.clave}
                  className="grid gap-3 rounded-md border border-borde p-3 @xl:grid-cols-2 @5xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_9rem_9rem_auto] @5xl:items-start"
                >
                  <CampoTexto
                    id={`variante-nombre-${fila.clave}`}
                    etiqueta={`Nombre de la variante ${numero}`}
                    required
                    maxLength={60}
                    value={fila.nombre}
                    onChange={function (evento) {
                      actualizarFila(fila.clave, { nombre: evento.target.value });
                    }}
                  />
                  <CampoTexto
                    id={`variante-codigo-${fila.clave}`}
                    etiqueta={`Código de la variante ${numero} (opcional)`}
                    maxLength={30}
                    value={fila.codigo}
                    onChange={function (evento) {
                      actualizarFila(fila.clave, { codigo: evento.target.value.toUpperCase() });
                    }}
                  />
                  <CampoMonto
                    id={`variante-costo-${fila.clave}`}
                    etiqueta={`Costo de la variante ${numero}`}
                    valor={fila.costo}
                    error={erroresMonto[`costo-${fila.clave}`]}
                    alCambiar={function (valor) {
                      actualizarFila(fila.clave, { costo: valor });
                    }}
                  />
                  {puedeRegistrarStock && (
                    <CampoTexto
                      id={`variante-inicial-${fila.clave}`}
                      etiqueta={`Stock inicial de la variante ${numero}`}
                      type="text"
                      inputMode="numeric"
                      required
                      error={erroresMonto[`stock-inicial-${fila.clave}`]}
                      value={fila.stockInicial}
                      onChange={function (evento) {
                        actualizarFila(fila.clave, { stockInicial: evento.target.value });
                      }}
                    />
                  )}
                  <CampoTexto
                    id={`variante-minimo-${fila.clave}`}
                    etiqueta={`Stock mínimo de la variante ${numero}`}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    required
                    value={fila.stockMinimo}
                    onChange={function (evento) {
                      actualizarFila(fila.clave, { stockMinimo: evento.target.value });
                    }}
                  />
                  <button
                    type="button"
                    disabled={filas.length <= MINIMO_VARIANTES}
                    aria-label={`Quitar variante ${numero}`}
                    onClick={function () {
                      quitarFila(fila.clave);
                    }}
                    className={`${CLASES_BOTON_SECUNDARIO} @5xl:mt-6`}
                  >
                    Quitar
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              disabled={filas.length >= MAXIMO_VARIANTES}
              onClick={agregarFila}
              className={`${CLASES_BOTON_SECUNDARIO} self-start`}
            >
              Agregar variante
            </button>
          </fieldset>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <CampoMonto
              id="costo"
              etiqueta="Costo"
              valor={costo}
              error={erroresMonto.costo}
              alCambiar={asignarCosto}
            />
            {puedeRegistrarStock && (
              <CampoTexto
                id="stock-inicial"
                etiqueta="Stock inicial"
                type="text"
                inputMode="numeric"
                required
                ayuda={AYUDA_STOCK_INICIAL}
                error={erroresMonto['stock-inicial']}
                value={stockInicial}
                onChange={function (evento) {
                  asignarStockInicial(evento.target.value);
                }}
              />
            )}
            <CampoTexto
              id="stock-minimo"
              etiqueta="Stock mínimo"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              required
              ayuda={AYUDA_STOCK_MINIMO}
              value={stockMinimo}
              onChange={function (evento) {
                asignarStockMinimo(evento.target.value);
              }}
            />
          </div>
        )}
        <SelectorFotosNuevoProducto
          seleccionadas={fotos}
          rechazos={rechazosFotos}
          deshabilitado={mutacion.isPending}
          alElegir={agregarFotos}
          alQuitar={quitarFoto}
        />
        <ErroresApi error={mutacion.error} />
        <div className="flex gap-3">
          <button type="submit" disabled={mutacion.isPending} className={CLASES_BOTON_PRINCIPAL}>
            {mutacion.isPending ? 'Guardando…' : 'Crear producto'}
          </button>
          <Link
            to={puedeVerProductos ? '/productos' : RUTA_INICIO}
            className={CLASES_BOTON_SECUNDARIO}
          >
            Cancelar
          </Link>
        </div>
      </form>
    </div>
  );
}
