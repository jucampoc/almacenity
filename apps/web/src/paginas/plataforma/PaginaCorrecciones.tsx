import { Heading } from '@astryxdesign/core/Heading';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Link2, Unlink } from 'lucide-react';
import { useSearchParams } from 'react-router';
import {
  ESTADOS_CORRECCION_VINCULO,
  OPERACIONES_CORRECCION_VINCULO,
  type EstadoCorreccionVinculo,
  type OperacionCorreccionVinculo,
} from '@almacenity/tipos';
import { EnlaceTexto } from '../../componentes/formulario/EnlaceTexto';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { clavesSoporte, listarCorrecciones } from '../../api/soporte';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { CLASES_CONTROL, CLASES_ETIQUETA } from '../../componentes/formulario/estilos';
import { formatearFechaHora } from '../../utilidades/fechas';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { CargandoSoporte } from './CargandoSoporte';
import {
  CLASES_TARJETA,
  RUTA_CORRECCIONES,
  RUTA_RECLAMOS,
  RUTA_SOLICITUDES,
  TEXTO_ESTADO_CORRECCION,
  TEXTO_OPERACION,
  VARIANTE_ESTADO_CORRECCION,
} from './textos';

function estadoValido(texto: string | null): EstadoCorreccionVinculo | '' {
  return (
    ESTADOS_CORRECCION_VINCULO.find(function (estado) {
      return estado === texto;
    }) ?? ''
  );
}

function operacionValida(texto: string | null): OperacionCorreccionVinculo | '' {
  return (
    OPERACIONES_CORRECCION_VINCULO.find(function (operacion) {
      return operacion === texto;
    }) ?? ''
  );
}

function Operaciones() {
  return (
    <div className="grid grid-cols-1 items-stretch gap-4 @3xl:grid-cols-2">
      <section aria-labelledby="titulo-separar" className={CLASES_TARJETA}>
        <Heading level={2} id="titulo-separar" className="text-subtitulo font-semibold">
          Separar un vínculo
        </Heading>
        <p className="text-cuerpo text-texto">
          Lo pide la cuenta vinculada, se reautentica y lo confirma con su correo de acceso. El
          perfil queda sin cuenta y nadie lo recibe.
        </p>
        <EnlaceBoton
          to={RUTA_SOLICITUDES}
          variante="secundario"
          icono={Unlink}
          className="mt-auto self-start"
        >
          Ver las solicitudes de separación
        </EnlaceBoton>
      </section>
      <section aria-labelledby="titulo-revincular" className={CLASES_TARJETA}>
        <Heading level={2} id="titulo-revincular" className="text-subtitulo font-semibold">
          Revincular a otra cuenta
        </Heading>
        <p className="text-cuerpo text-texto">
          Se propone desde el caso de una cuenta que demostró control del contacto del perfil. Sin
          esa prueba el perfil no cambia de cuenta.
        </p>
        <EnlaceBoton
          to={`${RUTA_RECLAMOS}?estado=pendiente`}
          variante="secundario"
          icono={Link2}
          className="mt-auto self-start"
        >
          Ver los casos pendientes
        </EnlaceBoton>
      </section>
    </div>
  );
}

export function PaginaCorrecciones() {
  useTituloDocumento('Correcciones de vínculos');
  const [parametros, asignarParametros] = useSearchParams();
  const estado = estadoValido(parametros.get('estado'));
  const pagina = Math.max(1, Math.trunc(Number(parametros.get('pagina')) || 1));
  const operacion = operacionValida(parametros.get('operacion'));
  const filtro = { estado, operacion, pagina };
  const consulta = useQuery({
    queryKey: clavesSoporte.correcciones(filtro),
    queryFn: function () {
      return listarCorrecciones(filtro);
    },
  });

  function navegar(
    siguiente: EstadoCorreccionVinculo | '',
    otraOperacion: OperacionCorreccionVinculo | '',
    numero: number,
  ) {
    const nuevos = new URLSearchParams();
    if (siguiente) {
      nuevos.set('estado', siguiente);
    }
    if (otraOperacion) {
      nuevos.set('operacion', otraOperacion);
    }
    if (numero > 1) {
      nuevos.set('pagina', String(numero));
    }
    asignarParametros(nuevos, { replace: true });
  }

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
  } else if (consulta.data.correcciones.length === 0) {
    contenido = <EstadoVacio mensaje="No hay correcciones con este filtro." />;
  } else {
    const paginas = Math.ceil(consulta.data.total / consulta.data.porPagina);
    contenido = (
      <>
        <ul className="grid grid-cols-1 items-stretch gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {consulta.data.correcciones.map(function (correccion) {
            return (
              <li
                key={correccion.id}
                className="flex min-w-0 flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Heading level={2} className="text-cuerpo-destacado font-semibold">
                    Corrección {correccion.id}
                  </Heading>
                  <Etiqueta variante={VARIANTE_ESTADO_CORRECCION[correccion.estado]}>
                    {TEXTO_ESTADO_CORRECCION[correccion.estado]}
                  </Etiqueta>
                </div>
                <p className="break-words text-cuerpo text-texto">{correccion.empresa}</p>
                <p className="text-cuerpo-pequeno text-texto-suave">
                  {TEXTO_OPERACION[correccion.operacion]}. Propuso {correccion.propuestaPor}.
                </p>
                <p className="text-cuerpo-pequeno text-texto-suave">
                  {formatearFechaHora(correccion.propuestaEn)}
                </p>
                <EnlaceTexto
                  to={`${RUTA_CORRECCIONES}/${correccion.id}`}
                  aria-label={`Ver la corrección ${correccion.id}`}
                  iconoFinal={ChevronRight}
                  className="mt-auto flex min-h-control text-boton"
                >
                  Ver corrección
                </EnlaceTexto>
              </li>
            );
          })}
        </ul>
        {paginas > 1 && (
          <ControlesPaginacion
            etiqueta="Páginas de correcciones"
            pagina={pagina}
            total={paginas}
            alCambiar={function (numero) {
              navegar(estado, operacion, numero);
            }}
          />
        )}
      </>
    );
  }

  return (
    <>
      <header className="flex flex-col gap-1">
        <Heading level={1}>Correcciones de vínculos</Heading>
        <p className="text-cuerpo text-texto-suave">
          Dos operaciones excepcionales y distintas. Ninguna mueve pedidos; si el perfil los tiene,
          aprueba otra persona.
        </p>
      </header>
      <Operaciones />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-2xl">
        <div className="flex flex-col gap-1">
          <label htmlFor="operacion-correccion" className={CLASES_ETIQUETA}>
            Operación
          </label>
          <select
            id="operacion-correccion"
            value={operacion}
            onChange={function (evento) {
              navegar(estado, operacionValida(evento.target.value), 1);
            }}
            className={CLASES_CONTROL}
          >
            <option value="">Todas</option>
            {OPERACIONES_CORRECCION_VINCULO.map(function (opcion) {
              return (
                <option key={opcion} value={opcion}>
                  {TEXTO_OPERACION[opcion]}
                </option>
              );
            })}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="estado-correccion" className={CLASES_ETIQUETA}>
            Estado
          </label>
          <select
            id="estado-correccion"
            value={estado}
            onChange={function (evento) {
              navegar(estadoValido(evento.target.value), operacion, 1);
            }}
            className={CLASES_CONTROL}
          >
            <option value="">Todos</option>
            {ESTADOS_CORRECCION_VINCULO.map(function (opcion) {
              return (
                <option key={opcion} value={opcion}>
                  {TEXTO_ESTADO_CORRECCION[opcion]}
                </option>
              );
            })}
          </select>
        </div>
      </div>
      {contenido}
    </>
  );
}
