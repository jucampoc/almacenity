import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { clavesSoporte, obtenerCaso, proponerCorreccion } from '../../api/soporte';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { MensajeError } from '../../componentes/MensajeError';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { formatearFechaHora } from '../../utilidades/fechas';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { CargandoSoporte } from './CargandoSoporte';
import { Dato } from './Dato';
import { FormularioDecision } from './FormularioDecision';
import { CLASES_TARJETA, PERMISO_REVISAR, RUTA_CORRECCIONES, RUTA_RECLAMOS, siONo } from './textos';
import { useOperador } from './useOperador';

export function PaginaNuevaCorreccion() {
  const { id } = useParams();
  const numero = Number(id);
  const navegar = useNavigate();
  const { permisos } = useOperador();
  useTituloDocumento('Corregir un vínculo');
  const consulta = useQuery({
    queryKey: clavesSoporte.caso(numero),
    queryFn: function () {
      return obtenerCaso(numero);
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
  } else {
    const caso = consulta.data;
    const { evidencia } = caso;
    if (
      !evidencia ||
      !caso.perfilDeOtraCuenta ||
      caso.estado !== 'pendiente' ||
      !permisos.includes(PERMISO_REVISAR)
    ) {
      contenido = <EstadoVacio mensaje="Este caso no permite proponer una corrección." />;
    } else {
      contenido = (
        <div className="grid grid-cols-1 items-start gap-4 @4xl:grid-cols-2">
          <section aria-labelledby="titulo-vinculo" className={CLASES_TARJETA}>
            <h2 id="titulo-vinculo" className="text-subtitulo font-semibold text-texto">
              Qué se corrige
            </h2>
            <p className="text-cuerpo text-texto">
              El perfil deja de estar vinculado a la cuenta que lo tiene. Los pedidos siguen en el
              perfil y esa cuenta deja de verlos. Quien reclama no queda vinculado: su caso se
              resuelve después, por separado.
            </p>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Dato etiqueta="Caso">{caso.id}</Dato>
              <Dato etiqueta="Empresa">{caso.empresa}</Dato>
              <Dato etiqueta="Prueba de control">
                Código enviado al correo del perfil, confirmado el{' '}
                {formatearFechaHora(evidencia.demostradaEn)}
              </Dato>
              <Dato etiqueta="Hay historiales distintos">{siONo(caso.historialesDistintos)}</Dato>
            </dl>
          </section>
          <FormularioDecision
            titulo="Proponer la corrección"
            opciones={[
              {
                valor: 'separar',
                texto: 'Separar el perfil de su cuenta actual',
                ayuda: caso.historialesDistintos
                  ? 'Hay historiales distintos: otra persona debe aprobarlo antes de que cambie algo.'
                  : 'El perfil no tiene pedidos: se separa al registrar la decisión.',
              },
            ]}
            registrar={async function (_decision, motivo) {
              const { id: correccion } = await proponerCorreccion({
                reclamoId: caso.id,
                evidenciaId: evidencia.id,
                motivo,
              });
              void navegar(`${RUTA_CORRECCIONES}/${correccion}`, { replace: true });
            }}
          />
        </div>
      );
    }
  }

  return (
    <>
      <Link
        to={`${RUTA_RECLAMOS}/${numero}`}
        className="flex min-h-12 items-center gap-2 self-start text-boton text-texto-primario hover:underline"
      >
        <ArrowLeft size={TAMANO_ICONO.control} aria-hidden="true" />
        Volver al caso
      </Link>
      <h1 className="text-titulo font-bold text-texto">Corregir un vínculo equivocado</h1>
      {contenido}
    </>
  );
}
