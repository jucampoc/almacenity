import { Heading } from '@astryxdesign/core/Heading';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { clavesInventario, listarCategorias } from '../../api/inventario';
import { AvisoExito } from '../../componentes/AvisoExito';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { MensajeError } from '../../componentes/MensajeError';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { FilaCategoria } from './FilaCategoria';
import { FormularioNuevaCategoria } from './FormularioNuevaCategoria';

const CATEGORIAS_POR_PAGINA = 10;

export function PaginaCategorias() {
  useTituloDocumento('Categorías');
  const [avisos, asignarAvisos] = useState<string[]>([]);
  const [paginaPedida, asignarPagina] = useState(1);
  const consulta = useQuery({ queryKey: clavesInventario.categorias, queryFn: listarCategorias });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando categorías…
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
  } else if (consulta.data.length === 0) {
    contenido = <EstadoVacio mensaje="Aún no hay categorías. Crea la primera arriba." />;
  } else {
    const categorias = consulta.data;
    const totalPaginas = Math.ceil(categorias.length / CATEGORIAS_POR_PAGINA);
    const pagina = Math.min(paginaPedida, totalPaginas);
    const inicio = (pagina - 1) * CATEGORIAS_POR_PAGINA;
    const visibles = categorias.slice(inicio, inicio + CATEGORIAS_POR_PAGINA);
    contenido = (
      <>
        <ul
          aria-label="Categorías"
          className="divide-y divide-borde rounded-lg border border-borde bg-superficie"
        >
          {visibles.map(function (categoria) {
            return (
              <FilaCategoria
                key={categoria.id}
                categoria={categoria}
                otras={categorias.filter(function (otra) {
                  return otra.id !== categoria.id;
                })}
                alAviso={asignarAvisos}
              />
            );
          })}
        </ul>
        {totalPaginas > 1 && (
          <ControlesPaginacion
            etiqueta="Páginas de categorías"
            pagina={pagina}
            total={totalPaginas}
            alCambiar={asignarPagina}
          />
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Heading level={1}>Categorías</Heading>
      <FormularioNuevaCategoria
        alCrear={function (aviso) {
          asignarAvisos([aviso]);
        }}
      />
      {avisos.map(function (aviso) {
        return <AvisoExito key={aviso} mensaje={aviso} />;
      })}
      {contenido}
    </div>
  );
}
