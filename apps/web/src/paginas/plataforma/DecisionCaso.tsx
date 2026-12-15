import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import { LONGITUD_MOTIVO_SOPORTE, type DetalleCasoReclamo } from '@almacenity/tipos';
import {
  aprobarCaso,
  clavesSoporte,
  obtenerMfaOperador,
  opcionesReautenticacionOperador,
  reautenticarPasskeyOperador,
  reautenticarTotpOperador,
  revisarCaso,
} from '../../api/soporte';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_AYUDA,
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { passkeysDisponibles, usarPasskey } from '../../componentes/mfa/webauthn';
import { errorDeFactor } from './factores';

interface OpcionDecision {
  valor: string;
  texto: string;
  ayuda: string;
  deshabilitada?: boolean;
}

interface PropiedadesDecisionCaso {
  caso: DetalleCasoReclamo;
  tipo: 'revision' | 'aprobacion';
}

function opcionesDe({ caso, tipo }: PropiedadesDecisionCaso): OpcionDecision[] {
  const impedida = caso.impedimento !== null;
  if (tipo === 'aprobacion') {
    return [
      {
        valor: 'aprobada',
        texto: 'Aprobar la vinculación',
        ayuda: 'El perfil y sus pedidos pasan a la cuenta que reclama.',
        deshabilitada: impedida,
      },
      {
        valor: 'rechazada',
        texto: 'Rechazar',
        ayuda: 'No cambia ningún vínculo y el caso vuelve a revisión.',
      },
    ];
  }
  return [
    {
      valor: 'vincular',
      texto: 'Vincular el perfil',
      ayuda: caso.historialesDistintos
        ? 'Hay historiales distintos: otra persona debe aprobarlo antes de que cambie algo.'
        : 'No junta historiales distintos: se vincula al registrar la decisión.',
      deshabilitada: impedida,
    },
    {
      valor: 'no_resuelto',
      texto: 'Cerrar sin resolver',
      ayuda: 'Los perfiles siguen separados.',
    },
  ];
}

export function DecisionCaso({ caso, tipo }: PropiedadesDecisionCaso) {
  const clienteConsultas = useQueryClient();
  const factores = useQuery({ queryKey: clavesSoporte.mfa, queryFn: obtenerMfaOperador });
  const [decision, asignarDecision] = useState('');
  const [motivo, asignarMotivo] = useState('');
  const [codigo, asignarCodigo] = useState('');
  const conTotp = factores.data?.totp === 'confirmado';
  const conPasskey = (factores.data?.passkeys ?? 0) > 0 && passkeysDisponibles();

  async function reautenticar(metodo: 'totp' | 'passkey') {
    if (metodo === 'totp') {
      await reautenticarTotpOperador(codigo.trim());
      return;
    }
    const opciones = await opcionesReautenticacionOperador();
    await reautenticarPasskeyOperador(await usarPasskey(opciones));
  }

  const registro = useMutation({
    mutationFn: async function (metodo: 'totp' | 'passkey') {
      try {
        await reautenticar(metodo);
      } catch (error) {
        throw errorDeFactor(error);
      }
      if (tipo === 'revision') {
        return revisarCaso(caso.id, {
          decision: decision === 'vincular' ? 'vincular' : 'no_resuelto',
          motivo: motivo.trim(),
          evidenciaId: caso.evidencia?.id ?? null,
        });
      }
      return aprobarCaso(caso.id, {
        revisionId: caso.revisionPorAprobar?.id ?? 0,
        decision: decision === 'aprobada' ? 'aprobada' : 'rechazada',
        motivo: motivo.trim(),
      });
    },
    onSettled: function () {
      asignarCodigo('');
      void clienteConsultas.invalidateQueries({ queryKey: ['plataforma', 'reclamos'] });
    },
  });
  const listo = decision !== '' && motivo.trim().length >= LONGITUD_MOTIVO_SOPORTE.minima;

  return (
    <section
      aria-labelledby="titulo-decision"
      className="flex flex-col gap-4 rounded-lg border border-borde bg-superficie p-4 md:p-6"
    >
      <h2 id="titulo-decision" className="text-subtitulo font-semibold text-texto">
        {tipo === 'revision' ? 'Registrar la revisión' : 'Segunda aprobación'}
      </h2>
      <form
        className="flex flex-col gap-4"
        onSubmit={function (evento: FormEvent<HTMLFormElement>) {
          evento.preventDefault();
          if (conTotp) {
            registro.mutate('totp');
          }
        }}
      >
        <fieldset className="flex flex-col gap-2">
          <legend className={`${CLASES_ETIQUETA} mb-1`}>Decisión</legend>
          {opcionesDe({ caso, tipo }).map(function (opcion) {
            return (
              <label
                key={opcion.valor}
                className="flex min-h-12 items-start gap-3 rounded-md border border-borde p-3 has-checked:border-primario has-checked:bg-primario-suave"
              >
                <input
                  type="radio"
                  name="decision"
                  value={opcion.valor}
                  checked={decision === opcion.valor}
                  disabled={opcion.deshabilitada}
                  onChange={function () {
                    asignarDecision(opcion.valor);
                  }}
                  className="mt-1 size-5 shrink-0 accent-primario"
                />
                <span className="flex flex-col">
                  <span className="text-cuerpo font-semibold text-texto">{opcion.texto}</span>
                  <span className={CLASES_AYUDA}>{opcion.ayuda}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
        <div className="flex flex-col gap-1">
          <label htmlFor="motivo-decision" className={CLASES_ETIQUETA}>
            Motivo
          </label>
          <textarea
            id="motivo-decision"
            rows={4}
            required
            minLength={LONGITUD_MOTIVO_SOPORTE.minima}
            maxLength={LONGITUD_MOTIVO_SOPORTE.maxima}
            aria-describedby="motivo-decision-ayuda"
            value={motivo}
            onChange={function (evento) {
              asignarMotivo(evento.target.value);
            }}
            className={CLASES_CONTROL}
          />
          <p id="motivo-decision-ayuda" className={CLASES_AYUDA}>
            Entre {LONGITUD_MOTIVO_SOPORTE.minima} y {LONGITUD_MOTIVO_SOPORTE.maxima} caracteres. No
            escribas nombres, teléfonos, correos ni datos de pedidos: este texto no se puede borrar.
          </p>
        </div>
        <p className="text-cuerpo text-texto">
          Para registrar la decisión, confirma que eres tú con tu segundo factor.
        </p>
        <ErroresApi error={registro.error ?? factores.error} />
        {conPasskey && (
          <button
            type="button"
            disabled={!listo || registro.isPending}
            onClick={function () {
              registro.mutate('passkey');
            }}
            className={CLASES_BOTON_PRINCIPAL}
          >
            <KeyRound size={TAMANO_ICONO.control} aria-hidden="true" />
            Confirmar con mi llave de acceso
          </button>
        )}
        {conTotp && (
          <>
            <CampoTexto
              id="codigo-decision"
              etiqueta="Código de tu app de autenticación"
              autoComplete="one-time-code"
              inputMode="numeric"
              maxLength={64}
              required
              value={codigo}
              onChange={function (evento) {
                asignarCodigo(evento.target.value);
              }}
            />
            <button
              type="submit"
              disabled={!listo || codigo.trim() === '' || registro.isPending}
              className={conPasskey ? CLASES_BOTON_SECUNDARIO : CLASES_BOTON_PRINCIPAL}
            >
              {registro.isPending ? 'Registrando…' : 'Confirmar con el código'}
            </button>
          </>
        )}
      </form>
    </section>
  );
}
