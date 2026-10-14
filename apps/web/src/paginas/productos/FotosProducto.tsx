import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { FotoProducto, ProductoDetalle } from '@almacenity/tipos';
import { mensajesDeError } from '../../api/cliente';
import {
  eliminarFoto,
  invalidarProductosYAlertas,
  marcarFotoPrincipal,
  subirFoto,
} from '../../api/inventario';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { Etiqueta } from '../../componentes/Etiqueta';
import { CampoSelector } from '../../componentes/formulario/CampoSelector';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PELIGRO,
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';

const MAXIMO_FOTOS = 10;
const TAMANO_MAXIMO_MB = 10;
const TAMANO_MAXIMO_BYTES = TAMANO_MAXIMO_MB * 1024 * 1024;
const TIPOS_ACEPTADOS = 'image/jpeg,image/png,image/webp';

type EstadoSubida = 'espera' | 'subiendo' | 'lista' | 'error';

interface Subida {
  clave: string;
  nombre: string;
  estado: EstadoSubida;
  mensaje?: string;
}

const TEXTOS_ESTADO: Record<EstadoSubida, string> = {
  espera: 'En espera',
  subiendo: 'Subiendo…',
  lista: 'Lista',
  error: 'Error',
};

interface PropiedadesFotoAmpliada {
  foto: FotoProducto;
  descripcion: string;
  alCerrar: () => void;
}

function FotoAmpliada({ foto, descripcion, alCerrar }: PropiedadesFotoAmpliada) {
  const botonCerrar = useRef<HTMLButtonElement>(null);

  useEffect(
    function () {
      botonCerrar.current?.focus();
      function alPresionarTecla(evento: KeyboardEvent) {
        if (evento.key === 'Escape') {
          alCerrar();
        }
      }
      document.addEventListener('keydown', alPresionarTecla);
      return function () {
        document.removeEventListener('keydown', alPresionarTecla);
      };
    },
    [alCerrar],
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={descripcion}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Cerrar foto"
        onClick={alCerrar}
        className="absolute inset-0 bg-texto/80"
      />
      <div className="relative flex max-h-full max-w-4xl flex-col items-end gap-2">
        <button
          ref={botonCerrar}
          type="button"
          onClick={alCerrar}
          className="rounded-md bg-superficie px-3 py-1.5 text-cuerpo-pequeno font-medium text-texto"
        >
          Cerrar
        </button>
        <img
          src={foto.url}
          alt={descripcion}
          className="max-h-[80dvh] w-auto rounded-md object-contain"
        />
      </div>
    </div>
  );
}

interface PropiedadesFotosProducto {
  producto: ProductoDetalle;
  editable?: boolean;
}

export function FotosProducto({ producto, editable = true }: PropiedadesFotosProducto) {
  const clienteConsultas = useQueryClient();
  const entradaArchivos = useRef<HTMLInputElement>(null);
  const contadorLotes = useRef(0);
  const [idFotoAmpliada, asignarIdFotoAmpliada] = useState<number | null>(null);
  const [confirmandoEliminar, asignarConfirmandoEliminar] = useState<number | null>(null);
  const [subidas, asignarSubidas] = useState<Subida[]>([]);
  const [descartes, asignarDescartes] = useState<string[]>([]);
  const [subiendo, asignarSubiendo] = useState(false);
  const [varianteId, asignarVarianteId] = useState('');

  const fotos = producto.fotos;
  const cupoAgotado = fotos.length >= MAXIMO_FOTOS;
  const indiceAmpliada = fotos.findIndex(function (foto) {
    return foto.id === idFotoAmpliada;
  });

  const cerrarFotoAmpliada = useCallback(function () {
    asignarIdFotoAmpliada(null);
  }, []);

  function nombreVariante(id: number | null): string | null {
    const variante = producto.variantes.find(function (opcion) {
      return opcion.id === id;
    });
    return variante ? variante.nombre : null;
  }

  function descripcionFoto(foto: FotoProducto, posicion: number): string {
    const variante = nombreVariante(foto.varianteId);
    return `Foto ${posicion} de ${producto.nombre}${variante ? ` (${variante})` : ''}`;
  }

  function invalidarProductos() {
    return invalidarProductosYAlertas(clienteConsultas);
  }

  const mutacionPrincipal = useMutation({
    mutationFn: function (fotoId: number) {
      return marcarFotoPrincipal(producto.id, fotoId);
    },
    onSuccess: invalidarProductos,
  });

  const mutacionEliminar = useMutation({
    mutationFn: function (fotoId: number) {
      return eliminarFoto(producto.id, fotoId);
    },
    onSuccess: async function () {
      asignarConfirmandoEliminar(null);
      await invalidarProductos();
    },
  });

  function actualizarSubida(clave: string, cambios: Partial<Subida>) {
    asignarSubidas(function (anteriores) {
      return anteriores.map(function (subida) {
        return subida.clave === clave ? { ...subida, ...cambios } : subida;
      });
    });
  }

  async function subirArchivos(archivos: File[]) {
    const cupo = MAXIMO_FOTOS - fotos.length;
    const aceptados: File[] = [];
    const rechazos: string[] = [];
    for (const archivo of archivos) {
      if (archivo.size > TAMANO_MAXIMO_BYTES) {
        rechazos.push(`${archivo.name}: pesa más de ${TAMANO_MAXIMO_MB} MB`);
      } else if (aceptados.length >= cupo) {
        rechazos.push(`${archivo.name}: supera el máximo de ${MAXIMO_FOTOS} fotos por producto`);
      } else {
        aceptados.push(archivo);
      }
    }

    contadorLotes.current += 1;
    const lote = contadorLotes.current;
    const nuevas: Subida[] = aceptados.map(function (archivo, indice) {
      return { clave: `${lote}-${indice}`, nombre: archivo.name, estado: 'espera' };
    });
    asignarDescartes(rechazos);
    asignarSubidas(nuevas);
    asignarSubiendo(true);

    const variante = varianteId ? Number(varianteId) : undefined;
    for (const [indice, archivo] of aceptados.entries()) {
      const clave = nuevas[indice].clave;
      actualizarSubida(clave, { estado: 'subiendo' });
      try {
        await subirFoto(producto.id, archivo, variante);
        actualizarSubida(clave, { estado: 'lista' });
        await invalidarProductos();
      } catch (error) {
        actualizarSubida(clave, { estado: 'error', mensaje: mensajesDeError(error).join('. ') });
      }
    }

    asignarSubiendo(false);
    if (entradaArchivos.current) {
      entradaArchivos.current.value = '';
    }
  }

  function alElegirArchivos(evento: ChangeEvent<HTMLInputElement>) {
    const archivos = Array.from(evento.target.files ?? []);
    if (archivos.length > 0) {
      void subirArchivos(archivos);
    }
  }

  return (
    <section
      aria-labelledby="titulo-fotos"
      className="flex flex-col gap-4 rounded-lg bg-superficie p-4 border border-borde md:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="titulo-fotos" className="text-cuerpo-destacado font-semibold text-texto">
          Fotos
        </h2>
        <span className="text-cuerpo-pequeno text-texto-suave">
          {fotos.length} de {MAXIMO_FOTOS} fotos
        </span>
      </div>

      {editable && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          {producto.manejaVariantes && (
            <div className="sm:w-64">
              <CampoSelector
                id="variante-fotos"
                etiqueta="Asociar a variante"
                value={varianteId}
                disabled={subiendo}
                onChange={function (evento) {
                  asignarVarianteId(evento.target.value);
                }}
              >
                <option value="">Todo el producto</option>
                {producto.variantes.map(function (variante) {
                  return (
                    <option key={variante.id} value={variante.id}>
                      {variante.nombre}
                    </option>
                  );
                })}
              </CampoSelector>
            </div>
          )}
          <input
            ref={entradaArchivos}
            type="file"
            accept={TIPOS_ACEPTADOS}
            multiple
            aria-label="Elegir fotos"
            onChange={alElegirArchivos}
            className="sr-only"
            tabIndex={-1}
          />
          <button
            type="button"
            disabled={cupoAgotado || subiendo}
            onClick={function () {
              entradaArchivos.current?.click();
            }}
            className={`${CLASES_BOTON_PRINCIPAL} self-start`}
          >
            Agregar fotos
          </button>
        </div>
      )}

      {descartes.length > 0 && (
        <ul
          role="alert"
          className="rounded-md bg-advertencia-suave px-4 py-3 text-cuerpo-pequeno text-advertencia-texto"
        >
          {descartes.map(function (mensaje) {
            return <li key={mensaje}>{mensaje}</li>;
          })}
        </ul>
      )}

      {subidas.length > 0 && (
        <ul aria-label="Subidas" className="flex flex-col gap-1 text-cuerpo-pequeno">
          {subidas.map(function (subida) {
            return (
              <li key={subida.clave} className="flex justify-between gap-3">
                <span className="truncate text-texto">{subida.nombre}</span>
                <span
                  className={
                    subida.estado === 'error'
                      ? 'text-error-texto'
                      : subida.estado === 'lista'
                        ? 'text-exito-texto'
                        : 'text-texto-suave'
                  }
                >
                  {subida.estado === 'error'
                    ? `${TEXTOS_ESTADO.error}: ${subida.mensaje ?? ''}`
                    : TEXTOS_ESTADO[subida.estado]}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <ErroresApi error={mutacionPrincipal.error ?? mutacionEliminar.error} />

      {fotos.length === 0 ? (
        <EstadoVacio
          mensaje={
            editable
              ? 'Aún no hay fotos. Agrega la primera: la primera foto será la principal del catálogo.'
              : 'Este producto aún no tiene fotos.'
          }
        />
      ) : (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {fotos.map(function (foto, indice) {
            const descripcion = descripcionFoto(foto, indice + 1);
            const variante = nombreVariante(foto.varianteId);
            return (
              <li
                key={foto.id}
                aria-label={descripcion}
                className="flex flex-col gap-2 rounded-md border border-borde p-2"
              >
                <button
                  type="button"
                  aria-label={`Ver ${descripcion.charAt(0).toLowerCase()}${descripcion.slice(1)}`}
                  onClick={function () {
                    asignarIdFotoAmpliada(foto.id);
                  }}
                  className="overflow-hidden rounded-sm bg-fondo"
                >
                  <img
                    src={foto.urlMiniatura}
                    alt={descripcion}
                    loading="lazy"
                    className="aspect-square w-full object-cover"
                  />
                </button>
                <div className="flex flex-wrap gap-1">
                  {foto.principal && <Etiqueta variante="exito">Principal</Etiqueta>}
                  {variante && <Etiqueta variante="neutra">{variante}</Etiqueta>}
                </div>
                {!editable ? null : confirmandoEliminar === foto.id ? (
                  <div className="flex flex-col gap-2 rounded-sm bg-error-suave p-2 text-cuerpo-pequeno">
                    <span className="text-error-texto">¿Eliminar esta foto?</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={mutacionEliminar.isPending}
                        onClick={function () {
                          mutacionEliminar.mutate(foto.id);
                        }}
                        className={CLASES_BOTON_PELIGRO}
                      >
                        Confirmar
                      </button>
                      <button
                        type="button"
                        onClick={function () {
                          asignarConfirmandoEliminar(null);
                        }}
                        className={CLASES_BOTON_SECUNDARIO}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2 text-cuerpo-pequeno">
                    {!foto.principal && (
                      <button
                        type="button"
                        disabled={mutacionPrincipal.isPending}
                        onClick={function () {
                          mutacionPrincipal.mutate(foto.id);
                        }}
                        className={`${CLASES_BOTON_SECUNDARIO} px-2 py-1 text-cuerpo-pequeno`}
                      >
                        Hacer principal
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={function () {
                        asignarConfirmandoEliminar(foto.id);
                      }}
                      className="rounded-md border border-error bg-superficie px-2 py-1 font-medium text-error-texto"
                    >
                      Eliminar
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {indiceAmpliada >= 0 && (
        <FotoAmpliada
          foto={fotos[indiceAmpliada]}
          descripcion={descripcionFoto(fotos[indiceAmpliada], indiceAmpliada + 1)}
          alCerrar={cerrarFotoAmpliada}
        />
      )}
    </section>
  );
}
