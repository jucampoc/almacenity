import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import type { ColaCorreo } from '@almacenity/tipos';
import { clavesSoporte, listarColasCorreo, reanudarCola } from '../../api/soporte';
import { MensajeError } from '../../componentes/MensajeError';
import { CLASES_BOTON_SECUNDARIO } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { formatearFechaHora } from '../../utilidades/fechas';
import { Dato } from './Dato';
import { FormularioDecision } from './FormularioDecision';
import { CLASES_TARJETA, PERMISO_REANUDAR, TEXTO_AMBITO_CORREO } from './textos';
import { useOperador } from './useOperador';

function TarjetaCola({ cola, alReanudar }: { cola: ColaCorreo; alReanudar?: () => void }) {
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-lg border border-borde bg-superficie p-4">
      <h3 className="text-cuerpo-destacado font-semibold text-texto">
        {TEXTO_AMBITO_CORREO[cola.tipo]}
        {!cola.actual && ' (ya no está en uso)'}
      </h3>
      <dl className="flex flex-col gap-2">
        <Dato etiqueta="Avisos en revisión por el plazo">{cola.avisos}</Dato>
        <Dato etiqueta="No enviar antes de">
          {cola.plazoEn ? formatearFechaHora(cola.plazoEn) : 'Sin plazo vigente'}
        </Dato>
        {cola.ultimaReanudacion && (
          <Dato etiqueta="Última reanudación">
            {cola.ultimaReanudacion.reanudadaPor},{' '}
            {formatearFechaHora(cola.ultimaReanudacion.reanudadaEn)}. Avisos:{' '}
            {cola.ultimaReanudacion.avisosAfectados}. {cola.ultimaReanudacion.motivo}
          </Dato>
        )}
      </dl>
      {alReanudar && (
        <button
          type="button"
          onClick={alReanudar}
          className={`${CLASES_BOTON_SECUNDARIO} mt-auto self-start`}
        >
          <Play size={TAMANO_ICONO.control} aria-hidden="true" />
          Reanudar cola
        </button>
      )}
    </li>
  );
}

export function ColasCorreo() {
  const { permisos } = useOperador();
  const [elegida, asignarElegida] = useState<string | null>(null);
  const consulta = useQuery({ queryKey: clavesSoporte.colasCorreo, queryFn: listarColasCorreo });
  if (consulta.isPending) {
    return null;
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
  const { colas, avisosPorMinuto } = consulta.data;
  if (colas.length === 0) {
    return null;
  }
  function reanudable(cola: ColaCorreo): boolean {
    return cola.plazoEn === null && cola.reanudables > 0 && permisos.includes(PERMISO_REANUDAR);
  }
  const porReanudar = colas.find(function (cola) {
    return cola.id === elegida && reanudable(cola);
  });
  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="titulo-colas" className={CLASES_TARJETA}>
        <h2 id="titulo-colas" className="text-subtitulo font-semibold text-texto">
          Colas detenidas por el proveedor
        </h2>
        <p className="max-w-3xl text-cuerpo text-texto-suave">
          Cuando pase el plazo y confirmes que el proveedor volvió a funcionar, reanuda la cola
          completa. Los avisos salen poco a poco: hasta {avisosPorMinuto} por minuto.
        </p>
        <ul className="grid grid-cols-1 items-stretch gap-4 @3xl:grid-cols-2">
          {colas.map(function (cola) {
            return (
              <TarjetaCola
                key={cola.id}
                cola={cola}
                alReanudar={
                  reanudable(cola) && cola.id !== porReanudar?.id
                    ? function () {
                        asignarElegida(cola.id);
                      }
                    : undefined
                }
              />
            );
          })}
        </ul>
      </section>
      {porReanudar && (
        <FormularioDecision
          key={porReanudar.id}
          titulo="Reanudar la cola"
          opciones={[
            {
              valor: 'reanudar',
              texto: `Confirmo que el proveedor volvió a funcionar: reanudar ${porReanudar.reanudables} avisos`,
              ayuda:
                'Los avisos con resultado incierto no se incluyen. Los perfiles, las cuentas, los vínculos y los pedidos no cambian.',
            },
          ]}
          registrar={function (_decision, motivo) {
            return reanudarCola(porReanudar.id, motivo);
          }}
        />
      )}
    </div>
  );
}
