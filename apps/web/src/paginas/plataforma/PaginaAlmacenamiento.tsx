import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import type { ConsumoAlmacenamientoEmpresa } from '@almacenity/tipos';
import { clavesEmpresas, listarConsumoAlmacenamiento } from '../../api/empresasPlataforma';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { MensajeError } from '../../componentes/MensajeError';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { CargandoSoporte } from './CargandoSoporte';
import { Dato } from './Dato';
import { SinPermisoEmpresas } from './SinPermisoEmpresas';
import { formatearFotos, formatearTamano, PERMISO_EMPRESAS_VER, RUTA_EMPRESAS } from './textos';
import { useOperador } from './useOperador';

const EMPRESAS_POR_PAGINA = 24;

function porConsumo(consumos: ConsumoAlmacenamientoEmpresa[]): ConsumoAlmacenamientoEmpresa[] {
  return [...consumos].sort(function (a, b) {
    return b.bytesTotales - a.bytesTotales || a.empresa.localeCompare(b.empresa, 'es');
  });
}

function TarjetaConsumo({ consumo }: { consumo: ConsumoAlmacenamientoEmpresa }) {
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-lg border border-borde bg-superficie p-4">
      <h2 className="break-words text-cuerpo-destacado font-semibold text-texto">
        {consumo.empresa}
      </h2>
      <p className="text-subtitulo font-bold text-texto tabular-nums">
        {formatearTamano(consumo.bytesTotales)}
      </p>
      <dl className="flex flex-col gap-2">
        <Dato etiqueta="Productos">
          {formatearTamano(consumo.bytesProductos)}, {formatearFotos(consumo.fotosProductos)}
        </Dato>
        <Dato etiqueta="Devoluciones">
          {formatearTamano(consumo.bytesDevoluciones)}, {formatearFotos(consumo.fotosDevoluciones)}
        </Dato>
        <Dato etiqueta="Límite contratado">
          {consumo.limiteContratadoBytes === null
            ? 'Sin suscripción abierta'
            : `${formatearTamano(consumo.limiteContratadoBytes)} (todavía no se exige)`}
        </Dato>
        {consumo.fotosSinTamano > 0 && (
          <Dato etiqueta="Fotos sin tamaño registrado">
            {consumo.fotosSinTamano}; no están sumadas en el total
          </Dato>
        )}
        {consumo.archivosPorEliminar > 0 && (
          <Dato etiqueta="Archivos en proceso">
            {consumo.archivosPorEliminar} de subidas sin terminar o fotos borradas; no están sumados
            en el total
          </Dato>
        )}
      </dl>
      <Link
        to={`${RUTA_EMPRESAS}/${consumo.empresaId}`}
        aria-label={`Ver la empresa ${consumo.empresa}`}
        className="mt-auto flex min-h-12 items-center gap-1 text-boton text-texto-primario hover:underline"
      >
        Ver la empresa
        <ChevronRight size={TAMANO_ICONO.control} aria-hidden="true" />
      </Link>
    </li>
  );
}

function ListaConsumo() {
  const [seleccionada, asignarPagina] = useState(1);
  const consulta = useQuery({
    queryKey: clavesEmpresas.almacenamiento,
    queryFn: listarConsumoAlmacenamiento,
  });

  if (consulta.isPending) {
    return <CargandoSoporte />;
  }
  if (consulta.isError) {
    return (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  }
  if (consulta.data.length === 0) {
    return <EstadoVacio mensaje="Todavía no hay empresas." />;
  }
  const paginas = Math.ceil(consulta.data.length / EMPRESAS_POR_PAGINA);
  const pagina = Math.min(seleccionada, paginas);
  const total = consulta.data.reduce(function (suma, consumo) {
    return suma + consumo.bytesTotales;
  }, 0);
  return (
    <>
      <p role="status" className="text-cuerpo text-texto">
        Total registrado: <strong className="tabular-nums">{formatearTamano(total)}</strong>
      </p>
      <ul className="grid grid-cols-1 items-stretch gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
        {porConsumo(consulta.data)
          .slice((pagina - 1) * EMPRESAS_POR_PAGINA, pagina * EMPRESAS_POR_PAGINA)
          .map(function (consumo) {
            return <TarjetaConsumo key={consumo.empresaId} consumo={consumo} />;
          })}
      </ul>
      {paginas > 1 && (
        <ControlesPaginacion
          etiqueta="Páginas de consumo de almacenamiento"
          pagina={pagina}
          total={paginas}
          alCambiar={asignarPagina}
        />
      )}
    </>
  );
}

export function PaginaAlmacenamiento() {
  useTituloDocumento('Almacenamiento');
  const { permisos } = useOperador();
  if (!permisos.includes(PERMISO_EMPRESAS_VER)) {
    return <SinPermisoEmpresas />;
  }
  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-titulo font-bold text-texto">Almacenamiento</h1>
        <p className="max-w-3xl text-cuerpo text-texto-suave">
          Espacio que ocupan las fotos de cada empresa. Es solo informativo: ninguna empresa deja de
          subir fotos por su consumo.
        </p>
      </header>
      <ListaConsumo />
    </>
  );
}
