import { Heading } from '@astryxdesign/core/Heading';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { clavesSoporte, obtenerCaso, revincularPerfil } from '../../api/soporte';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFechaHora } from '../../utilidades/fechas';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { CargandoSoporte } from './CargandoSoporte';
import { Dato } from './Dato';
import { FormularioDecision } from './FormularioDecision';
import {
  CLASES_TARJETA,
  PERMISO_REVISAR,
  RUTA_CORRECCIONES,
  RUTA_RECLAMOS,
  admiteRevinculacion,
  siONo,
} from './textos';
import { useOperador } from './useOperador';

export function PaginaRevincular() {
  const { id } = useParams();
  const numero = Number(id);
  const navegar = useNavigate();
  const { permisos } = useOperador();
  useTituloDocumento('Revincular un perfil');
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
    if (!evidencia || !admiteRevinculacion(caso) || !permisos.includes(PERMISO_REVISAR)) {
      contenido = <EstadoVacio mensaje="Este caso no permite proponer una revinculación." />;
    } else {
      contenido = (
        <div className="grid grid-cols-1 items-start gap-4 @4xl:grid-cols-2">
          <section aria-labelledby="titulo-vinculo" className={CLASES_TARJETA}>
            <Heading level={2} id="titulo-vinculo" className="text-subtitulo font-semibold">
              Qué cambia
            </Heading>
            <p className="text-cuerpo text-texto">
              El perfil pasa a la cuenta que demostró control de su contacto
              {caso.perfilDeOtraCuenta && ' y la cuenta que lo tiene hoy deja de verlo'}. Los
              pedidos no se mueven: siguen en el perfil.
            </p>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Dato etiqueta="Caso">{caso.id}</Dato>
              <Dato etiqueta="Empresa">{caso.empresa}</Dato>
              <Dato etiqueta="Prueba de control">
                Código enviado al correo del perfil, confirmado el{' '}
                {formatearFechaHora(evidencia.demostradaEn)}
              </Dato>
              <Dato etiqueta="El perfil es de otra cuenta">{siONo(caso.perfilDeOtraCuenta)}</Dato>
            </dl>
          </section>
          <FormularioDecision
            titulo="Proponer la revinculación"
            opciones={[
              {
                valor: 'revincular',
                texto: 'Vincular el perfil a la cuenta que reclama',
                ayuda:
                  'Si el perfil tiene pedidos, otra persona debe aprobarlo antes de que cambie algo. Si no, se aplica al registrar la decisión.',
              },
            ]}
            registrar={async function (_decision, motivo) {
              const { id: correccion } = await revincularPerfil({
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
      <EnlaceBoton
        to={`${RUTA_RECLAMOS}/${numero}`}
        variante="texto"
        icono={ArrowLeft}
        className="-ml-3 self-start"
      >
        Volver al caso
      </EnlaceBoton>
      <Heading level={1}>Revincular a otra cuenta</Heading>
      {contenido}
    </>
  );
}
