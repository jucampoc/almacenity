import { Heading } from '@astryxdesign/core/Heading';
import { useState } from 'react';
import { Send } from 'lucide-react';
import type { AvisoVinculo, BloqueoAvisos, ResultadoCierreAviso } from '@almacenity/tipos';
import { Aviso } from '../../componentes/Aviso';
import { Boton } from '../../componentes/formulario/Boton';
import { cerrarAviso, reenviarAviso } from '../../api/soporte';
import { Etiqueta } from '../../componentes/Etiqueta';
import { formatearFechaHora } from '../../utilidades/fechas';
import { FormularioDecision, type OpcionDecision } from './FormularioDecision';
import {
  CLASES_TARJETA,
  PERMISO_CERRAR,
  PERMISO_REENVIAR,
  TEXTO_BLOQUEO_AVISOS,
  TEXTO_CIERRE_AVISO,
  TEXTO_ESTADO_AVISO,
  TEXTO_ESTADO_INTENTO,
  TEXTO_FALLO_AVISO,
  TEXTO_TIPO_AVISO,
  VARIANTE_ESTADO_AVISO,
} from './textos';
import { useOperador } from './useOperador';

interface PropiedadesAvisosVinculo {
  avisos: AvisoVinculo[];
  bloqueo: BloqueoAvisos | null;
  nota: string;
}

interface PropiedadesAviso {
  aviso: AvisoVinculo;
  alResolver?: () => void;
}

function admiteReenvio(aviso: AvisoVinculo): boolean {
  return aviso.estado === 'no_entregado' || aviso.motivoRevision !== null;
}

function sePuedeReenviar(aviso: AvisoVinculo): boolean {
  return (
    admiteReenvio(aviso) &&
    aviso.destinatarioVerificado &&
    aviso.plazoProveedorEn === null &&
    aviso.reenvioDisponibleEn === null
  );
}

type DecisionAviso = 'reenviar' | ResultadoCierreAviso;

const OPCION_REENVIAR: OpcionDecision<DecisionAviso> = {
  valor: 'reenviar',
  texto: 'Reenviar solo el correo',
  ayuda:
    'Empieza un envío nuevo con sus propios intentos. El perfil, la cuenta, el vínculo y los pedidos no cambian. La persona puede recibir el aviso más de una vez.',
};
const OPCION_REENVIAR_INCIERTO: OpcionDecision<DecisionAviso> = {
  valor: 'reenviar',
  texto: 'Reenviar aunque el correo pueda llegar dos veces',
  ayuda:
    'No se sabe si el envío anterior llegó. Tu decisión queda registrada con tu cuenta. El perfil, la cuenta, el vínculo y los pedidos no cambian.',
};
const OPCION_CERRAR: OpcionDecision<DecisionAviso> = {
  valor: 'entrega_no_confirmada',
  texto: 'Cerrar sin reenviar; entrega no confirmada',
  ayuda: 'No se envía nada más. El registro no dirá que el correo llegó. No se puede deshacer.',
};
const OPCION_CONFIRMAR: OpcionDecision<DecisionAviso> = {
  valor: 'entrega_confirmada',
  texto: 'Cerrar con la entrega confirmada por el proveedor',
  ayuda:
    'El sistema le pregunta al proveedor por este envío. Solo se cierra si responde que lo entregó.',
};

function opcionesDe(
  aviso: AvisoVinculo,
  permisos: readonly string[],
): OpcionDecision<DecisionAviso>[] {
  const incierto = aviso.motivoRevision === 'resultado_incierto';
  const reenviable = sePuedeReenviar(aviso) && permisos.includes(PERMISO_REENVIAR);
  const cerrable = incierto && permisos.includes(PERMISO_CERRAR);
  return [
    ...(reenviable ? [incierto ? OPCION_REENVIAR_INCIERTO : OPCION_REENVIAR] : []),
    ...(cerrable && aviso.entregaConsultable ? [OPCION_CONFIRMAR] : []),
    ...(cerrable ? [OPCION_CERRAR] : []),
  ];
}

function TarjetaAviso({ aviso, alResolver }: PropiedadesAviso) {
  return (
    <li className="flex flex-col gap-2 border-t border-borde pt-4 first:border-t-0 first:pt-0">
      <p className="flex flex-wrap items-center gap-2 text-cuerpo text-texto">
        {TEXTO_TIPO_AVISO[aviso.tipo]}
        <Etiqueta
          variante={aviso.motivoRevision ? 'advertencia' : VARIANTE_ESTADO_AVISO[aviso.estado]}
        >
          {aviso.motivoRevision ? 'En revisión' : TEXTO_ESTADO_AVISO[aviso.estado]}
        </Etiqueta>
      </p>
      <p className="text-cuerpo-pequeno text-texto-suave">
        Envío {aviso.generacion}. Intentos: {aviso.intentos}
        {aviso.resueltoEn && `, ${formatearFechaHora(aviso.resueltoEn)}`}
        {aviso.fallo && `. ${TEXTO_FALLO_AVISO[aviso.fallo]}`}
      </p>
      {aviso.proximoIntentoEn && (
        <p className="text-cuerpo-pequeno text-texto-suave">
          Próximo intento desde: {formatearFechaHora(aviso.proximoIntentoEn)}
        </p>
      )}
      {aviso.estado !== 'enviado' &&
        aviso.estado !== 'cerrado' &&
        !aviso.destinatarioVerificado && (
          <Aviso variante="advertencia">
            Bloqueado: la cuenta no tiene un correo de acceso verificado. El aviso se conserva hasta
            que la persona verifique uno; el soporte no puede escribir otra dirección.
          </Aviso>
        )}
      {aviso.ultimoIntento && (
        <p className="text-cuerpo-pequeno text-texto-suave">
          Último intento: {formatearFechaHora(aviso.ultimoIntento.iniciadoEn)}.{' '}
          {TEXTO_ESTADO_INTENTO[aviso.ultimoIntento.estado]}.
        </p>
      )}
      {aviso.motivoRevision && (
        <Aviso variante="advertencia">
          {aviso.motivoRevision === 'resultado_incierto'
            ? 'No se sabe si el correo llegó: el proveedor no dio una respuesta que se pudiera guardar. El sistema no lo reintenta solo, porque la persona podría recibirlo dos veces.'
            : 'El proveedor de correo pidió esperar más de 24 horas. El sistema ya no reintenta solo: cuando pase ese plazo, revisa el aviso y decide si lo reenvías.'}
        </Aviso>
      )}
      {aviso.estado !== 'enviado' && aviso.plazoProveedorEn && (
        <p className="text-cuerpo-pequeno text-texto-suave">
          El proveedor pidió no enviar antes de: {formatearFechaHora(aviso.plazoProveedorEn)}.
          Tampoco se puede reenviar a mano.
        </p>
      )}
      {admiteReenvio(aviso) && aviso.reenvioDisponibleEn && (
        <p className="text-cuerpo-pequeno text-texto-suave">
          Se puede reenviar desde: {formatearFechaHora(aviso.reenvioDisponibleEn)}. Máximo tres
          reenvíos en 24 horas, con 15 minutos entre ellos.
        </p>
      )}
      {aviso.reanudadoEn && (
        <p className="text-cuerpo-pequeno text-texto-suave">
          El soporte reanudó su cola el {formatearFechaHora(aviso.reanudadoEn)}.
        </p>
      )}
      {aviso.cierre && (
        <div className="flex flex-col gap-1 rounded-md bg-fondo p-3">
          <p className="text-cuerpo-pequeno font-semibold text-texto">
            {TEXTO_CIERRE_AVISO[aviso.cierre.resultado]}
          </p>
          <p className="text-cuerpo break-words whitespace-pre-wrap text-texto">
            {aviso.cierre.motivo}
          </p>
          <p className="text-cuerpo-pequeno text-texto-suave">
            Por {aviso.cierre.cerradoPor} el {formatearFechaHora(aviso.cierre.cerradoEn)}
            {aviso.cierre.evidenciaEn &&
              `. El proveedor lo confirmó el ${formatearFechaHora(aviso.cierre.evidenciaEn)}`}
          </p>
        </div>
      )}
      {aviso.reenvios.length > 0 && (
        <ol aria-label="Reenvíos pedidos" className="flex flex-col gap-2">
          {aviso.reenvios.map(function (reenvio) {
            return (
              <li key={reenvio.generacion} className="flex flex-col gap-1 rounded-md bg-fondo p-3">
                <p className="text-cuerpo-pequeno font-semibold text-texto">
                  Envío {reenvio.generacion}, pedido por {reenvio.solicitadoPor} el{' '}
                  {formatearFechaHora(reenvio.solicitadoEn)}
                </p>
                {reenvio.aceptoDuplicado && (
                  <p className="text-cuerpo-pequeno text-texto-suave">
                    Quien lo pidió aceptó que el correo podía llegar dos veces.
                  </p>
                )}
                <p className="text-cuerpo break-words whitespace-pre-wrap text-texto">
                  {reenvio.motivo}
                </p>
                <p className="text-cuerpo-pequeno text-texto-suave">
                  El envío {reenvio.generacion - 1} no se entregó. Intentos:{' '}
                  {reenvio.anterior.intentos}, {formatearFechaHora(reenvio.anterior.resueltoEn)}.{' '}
                  {TEXTO_FALLO_AVISO[reenvio.anterior.fallo]}
                </p>
              </li>
            );
          })}
        </ol>
      )}
      {alResolver && (
        <Boton onClick={alResolver} variante="secundario" icono={Send} className="self-start">
          {aviso.motivoRevision === 'resultado_incierto' ? 'Resolver aviso' : 'Reenviar aviso'}
        </Boton>
      )}
    </li>
  );
}

export function AvisosVinculo({ avisos, bloqueo, nota }: PropiedadesAvisosVinculo) {
  const { permisos } = useOperador();
  const [elegido, asignarElegido] = useState<number | null>(null);
  if (avisos.length === 0) {
    return null;
  }
  const porResolver = avisos.find(function (aviso) {
    return aviso.id === elegido && opcionesDe(aviso, permisos).length > 0;
  });
  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="titulo-avisos" className={CLASES_TARJETA}>
        <Heading level={2} id="titulo-avisos" className="text-subtitulo font-semibold">
          Avisos por correo
        </Heading>
        <p className="text-cuerpo text-texto-suave">{nota}</p>
        {bloqueo && <Aviso variante="advertencia">{TEXTO_BLOQUEO_AVISOS[bloqueo]}</Aviso>}
        <ul className="flex flex-col gap-4">
          {avisos.map(function (aviso) {
            const resoluble =
              opcionesDe(aviso, permisos).length > 0 && aviso.id !== porResolver?.id;
            return (
              <TarjetaAviso
                key={aviso.id}
                aviso={aviso}
                alResolver={
                  resoluble
                    ? function () {
                        asignarElegido(aviso.id);
                      }
                    : undefined
                }
              />
            );
          })}
        </ul>
      </section>
      {porResolver && (
        <FormularioDecision
          key={`${porResolver.id}-${porResolver.motivoRevision ?? ''}`}
          titulo={`${porResolver.motivoRevision === 'resultado_incierto' ? 'Resolver' : 'Reenviar'} el aviso ${TEXTO_TIPO_AVISO[porResolver.tipo].toLowerCase()}`}
          opciones={opcionesDe(porResolver, permisos)}
          registrar={function (decision, motivo): Promise<unknown> {
            if (decision !== 'reenviar') {
              return cerrarAviso(porResolver.id, {
                generacion: porResolver.generacion,
                resultado: decision,
                motivo,
              });
            }
            return reenviarAviso(porResolver.id, {
              generacion: porResolver.generacion,
              motivo,
              ...(porResolver.motivoRevision === 'resultado_incierto' && { aceptaDuplicado: true }),
            });
          }}
        />
      )}
    </div>
  );
}
