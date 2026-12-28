import { Heading } from '@astryxdesign/core/Heading';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { FotoProducto, ProductoDetalle } from '@almacenity/tipos';
import { Aviso } from '../../componentes/Aviso';
import { Boton } from '../../componentes/formulario/Boton';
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
import { ListaSubidas } from './ListaSubidas';
import { clasificarArchivos, MAXIMO_FOTOS, TIPOS_ACEPTADOS, type Subida } from './reglasFotos';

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
        <Boton ref={botonCerrar} onClick={alCerrar} variante="secundario" className="bg-superficie">
          Cerrar
        </Boton>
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
    const { aceptados, rechazos } = clasificarArchivos(archivos, MAXIMO_FOTOS - fotos.length);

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
        <Heading level={2} id="titulo-fotos" className="text-cuerpo-destacado font-semibold">
          Fotos
        </Heading>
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
          <Boton
            disabled={cupoAgotado || subiendo}
            onClick={function () {
              entradaArchivos.current?.click();
            }}
            variante="principal"
            className="self-start"
          >
            Agregar fotos
          </Boton>
        </div>
      )}

      {descartes.length > 0 && (
        <Aviso role="alert" variante="advertencia">
          {descartes.map(function (mensaje) {
            return <li key={mensaje}>{mensaje}</li>;
          })}
        </Aviso>
      )}

      {subidas.length > 0 && <ListaSubidas subidas={subidas} />}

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
                      <Boton
                        disabled={mutacionEliminar.isPending}
                        onClick={function () {
                          mutacionEliminar.mutate(foto.id);
                        }}
                        variante="peligro"
                      >
                        Confirmar
                      </Boton>
                      <Boton
                        onClick={function () {
                          asignarConfirmandoEliminar(null);
                        }}
                        variante="secundario"
                      >
                        Cancelar
                      </Boton>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2 text-cuerpo-pequeno">
                    {!foto.principal && (
                      <Boton
                        disabled={mutacionPrincipal.isPending}
                        onClick={function () {
                          mutacionPrincipal.mutate(foto.id);
                        }}
                        variante="secundario"
                        tamano="sm"
                      >
                        Hacer principal
                      </Boton>
                    )}
                    <Boton
                      onClick={function () {
                        asignarConfirmandoEliminar(foto.id);
                      }}
                      variante="peligro"
                      tamano="sm"
                    >
                      Eliminar
                    </Boton>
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
