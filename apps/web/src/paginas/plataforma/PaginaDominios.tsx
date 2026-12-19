import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { LONGITUD_NOMBRE_EMPRESA, type EmpresaConDominios } from '@almacenity/tipos';
import { clavesSoporte, listarEmpresasDominios } from '../../api/soporte';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { useFiltrosUrl } from '../../utilidades/useFiltrosUrl';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { CargandoSoporte } from './CargandoSoporte';
import { PERMISO_DOMINIOS, RUTA_DOMINIOS } from './textos';
import { useOperador } from './useOperador';

function textoVerificados(verificados: number): string {
  if (verificados === 0) {
    return 'Sin dominio verificado';
  }
  return verificados === 1 ? '1 dominio verificado' : `${verificados} dominios verificados`;
}

function TarjetaEmpresa({ empresa }: { empresa: EmpresaConDominios }) {
  return (
    <li className="relative flex min-w-0 flex-col items-start gap-3 rounded-lg border border-borde bg-superficie p-4 focus-within:border-primario hover:border-primario">
      <h2 className="max-w-full break-words text-cuerpo-destacado font-semibold text-texto">
        {empresa.nombre}
      </h2>
      <Etiqueta variante={empresa.verificados > 0 ? 'exito' : 'neutra'}>
        {textoVerificados(empresa.verificados)}
      </Etiqueta>
      <Link
        to={`${RUTA_DOMINIOS}/${empresa.id}`}
        aria-label={`Ver los dominios de ${empresa.nombre}`}
        className="mt-auto flex min-h-12 items-center gap-1 text-boton text-texto-primario after:absolute after:inset-0 hover:underline"
      >
        Ver dominios
        <ChevronRight size={TAMANO_ICONO.control} aria-hidden="true" />
      </Link>
    </li>
  );
}

function ListaEmpresas() {
  const { busqueda, textoBusqueda, asignarTextoBusqueda } = useFiltrosUrl();
  const nombre = busqueda.slice(0, LONGITUD_NOMBRE_EMPRESA);
  const [seleccion, asignarSeleccion] = useState({ nombre, pagina: 1 });
  const pagina = seleccion.nombre === nombre ? seleccion.pagina : 1;
  const consulta = useQuery({
    queryKey: clavesSoporte.empresasDominios(nombre, pagina),
    queryFn: function () {
      return listarEmpresasDominios(nombre, pagina);
    },
  });

  let contenido;
  if (consulta.isPending) {
    contenido = <CargandoSoporte />;
  } else if (consulta.isError) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (consulta.data.empresas.length === 0) {
    contenido = (
      <EstadoVacio
        mensaje={nombre ? 'Ninguna empresa coincide con la búsqueda.' : 'Todavía no hay empresas.'}
      />
    );
  } else {
    const paginas = Math.ceil(consulta.data.total / consulta.data.porPagina);
    contenido = (
      <>
        <ul className="grid grid-cols-1 gap-4 @xl:grid-cols-2 @4xl:grid-cols-3">
          {consulta.data.empresas.map(function (empresa) {
            return <TarjetaEmpresa key={empresa.id} empresa={empresa} />;
          })}
        </ul>
        {paginas > 1 && (
          <ControlesPaginacion
            etiqueta="Páginas de empresas"
            pagina={pagina}
            total={paginas}
            alCambiar={function (numero) {
              asignarSeleccion({ nombre, pagina: numero });
            }}
          />
        )}
      </>
    );
  }

  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-titulo font-bold text-texto">Dominios corporativos</h1>
        <p className="max-w-3xl text-cuerpo text-texto-suave">
          Registra los dominios de cada empresa y compruébalos con un registro TXT en su DNS. Sirven
          para que el correo de recuperación del Administrador único sea de un dominio distinto.
        </p>
      </header>
      <div className="max-w-md">
        <CampoTexto
          id="busqueda-empresa-dominios"
          etiqueta="Buscar por nombre"
          maxLength={LONGITUD_NOMBRE_EMPRESA}
          value={textoBusqueda}
          onChange={function (evento) {
            asignarTextoBusqueda(evento.target.value);
          }}
        />
      </div>
      {contenido}
    </>
  );
}

export function PaginaDominios() {
  useTituloDocumento('Dominios corporativos');
  const { permisos } = useOperador();
  return permisos.includes(PERMISO_DOMINIOS) ? (
    <ListaEmpresas />
  ) : (
    <EstadoVacio mensaje="Tu cuenta de operador no tiene permiso para esta sección." />
  );
}
