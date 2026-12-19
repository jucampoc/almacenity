import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  LONGITUD_MOTIVO_SUSCRIPCION,
  SENTIDOS_SALDO,
  type SaldoSuscripcion,
  type SentidoSaldo,
  type SuscripcionHistorial,
} from '@almacenity/tipos';
import {
  anularSaldo,
  clavesEmpresas,
  liquidarSaldo,
  registrarSaldo,
} from '../../api/empresasPlataforma';
import { Etiqueta } from '../../componentes/Etiqueta';
import { CampoMonto } from '../../componentes/formulario/CampoMonto';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_SECUNDARIO,
  CLASES_BOTON_TEXTO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { generarUuid } from '../../pedidos/claveIdempotencia';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { interpretarMonto } from '../../utilidades/montos';
import { AccionConMotivo } from './AccionConMotivo';
import { Dato } from './Dato';
import { TEXTO_SENTIDO_SALDO } from './textos';

function FormularioSaldo({
  empresaId,
  suscripcionId,
  alCerrar,
}: {
  empresaId: number;
  suscripcionId: number;
  alCerrar: () => void;
}) {
  const clienteConsultas = useQueryClient();
  const [sentido, asignarSentido] = useState<SentidoSaldo | ''>('');
  const [monto, asignarMonto] = useState('');
  const [motivo, asignarMotivo] = useState('');
  const [clave, asignarClave] = useState(generarUuid);
  const montoCop = interpretarMonto(monto);
  const registro = useMutation({
    mutationFn: function (saldo: { sentido: SentidoSaldo; montoCop: number }) {
      return registrarSaldo(empresaId, suscripcionId, {
        ...saldo,
        motivo: motivo.trim(),
        claveIdempotencia: clave,
      });
    },
    onSuccess: alCerrar,
    onSettled: function () {
      return clienteConsultas.invalidateQueries({ queryKey: clavesEmpresas.todas });
    },
  });

  return (
    <form
      className="flex max-w-xl flex-col gap-3"
      onSubmit={function (evento: FormEvent<HTMLFormElement>) {
        evento.preventDefault();
        if (sentido !== '' && montoCop) {
          registro.mutate({ sentido, montoCop });
        }
      }}
    >
      <p className="text-cuerpo-pequeno text-texto-suave">
        Solo deja constancia. No se aplica a ningún pago ni suscripción y no cambia el estado de la
        empresa. Cuando se liquide por fuera, márcalo como liquidado.
      </p>
      <div className="flex flex-col gap-1">
        <label htmlFor={`sentido-saldo-${suscripcionId}`} className={CLASES_ETIQUETA}>
          Saldo
        </label>
        <select
          id={`sentido-saldo-${suscripcionId}`}
          required
          value={sentido}
          onChange={function (evento) {
            asignarSentido(evento.target.value as SentidoSaldo | '');
            asignarClave(generarUuid());
          }}
          className={CLASES_CONTROL}
        >
          <option value="">Elige una opción</option>
          {SENTIDOS_SALDO.map(function (opcion) {
            return (
              <option key={opcion} value={opcion}>
                {TEXTO_SENTIDO_SALDO[opcion]}
              </option>
            );
          })}
        </select>
      </div>
      <CampoMonto
        id={`monto-saldo-${suscripcionId}`}
        etiqueta="Monto del saldo"
        valor={monto}
        error={monto !== '' && !montoCop ? 'Escribe un monto mayor que cero.' : undefined}
        alCambiar={function (valor) {
          asignarMonto(valor);
          asignarClave(generarUuid());
        }}
      />
      <CampoTexto
        id={`motivo-saldo-${suscripcionId}`}
        etiqueta="Motivo del saldo"
        required
        maxLength={LONGITUD_MOTIVO_SUSCRIPCION}
        value={motivo}
        onChange={function (evento) {
          asignarMotivo(evento.target.value);
          asignarClave(generarUuid());
        }}
      />
      <ErroresApi error={registro.error} />
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={sentido === '' || !montoCop || motivo.trim() === '' || registro.isPending}
          className={CLASES_BOTON_SECUNDARIO}
        >
          {registro.isPending ? 'Guardando…' : 'Guardar saldo'}
        </button>
        <button type="button" onClick={alCerrar} className={`${CLASES_BOTON_TEXTO} min-h-12`}>
          Volver
        </button>
      </div>
    </form>
  );
}

function Saldo({ empresaId, saldo }: { empresaId: number; saldo: SaldoSuscripcion }) {
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-lg border border-borde p-4">
      <dl className="flex flex-col gap-2">
        <Dato etiqueta={TEXTO_SENTIDO_SALDO[saldo.sentido]}>{formatearPesos(saldo.montoCop)}</Dato>
        <Dato etiqueta="Motivo">{saldo.motivo}</Dato>
        <Dato etiqueta="Registrado por">
          {saldo.registradoPor}, {formatearFechaHora(saldo.registradoEn)}
        </Dato>
        {saldo.liquidadoEn !== null && (
          <>
            <Dato etiqueta="Liquidado por">
              {saldo.liquidadoPor}, {formatearFechaHora(saldo.liquidadoEn)}
            </Dato>
            <Dato etiqueta="Motivo de la liquidación">{saldo.motivoLiquidacion}</Dato>
          </>
        )}
        {saldo.anuladoEn !== null && (
          <>
            <Dato etiqueta="Anulado por">
              {saldo.anuladoPor}, {formatearFechaHora(saldo.anuladoEn)}
            </Dato>
            <Dato etiqueta="Motivo de la anulación">{saldo.motivoAnulacion}</Dato>
          </>
        )}
      </dl>
      <div className="mt-auto flex flex-col gap-3">
        {saldo.anuladoEn === null ? (
          <>
            {saldo.liquidadoEn === null ? (
              <AccionConMotivo
                id={`motivo-liquidacion-saldo-${saldo.id}`}
                texto="Marcar como liquidado"
                descripcion={`Liquidar el saldo de ${formatearPesos(saldo.montoCop)}`}
                ayuda="Escribe cómo se liquidó. Solo deja constancia: no registra ningún pago."
                etiqueta="Motivo de la liquidación"
                confirmar="Confirmar liquidación"
                accion={function (motivo) {
                  return liquidarSaldo(empresaId, saldo.id, { motivo });
                }}
              />
            ) : (
              <Etiqueta variante="exito">Liquidado</Etiqueta>
            )}
            <AccionConMotivo
              id={`motivo-anulacion-saldo-${saldo.id}`}
              texto="Anular saldo"
              descripcion={`Anular el saldo de ${formatearPesos(saldo.montoCop)}`}
              ayuda="Para corregir un error. El saldo queda en el historial como anulado."
              accion={function (motivo) {
                return anularSaldo(empresaId, saldo.id, { motivo });
              }}
            />
          </>
        ) : (
          <Etiqueta variante="neutra">Anulado</Etiqueta>
        )}
      </div>
    </li>
  );
}

export function SaldosSuscripcion({
  empresaId,
  suscripcion,
}: {
  empresaId: number;
  suscripcion: SuscripcionHistorial;
}) {
  const [abierto, asignarAbierto] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <h4 className="text-cuerpo font-semibold text-texto">Saldos del cierre</h4>
      {suscripcion.saldos.length === 0 ? (
        <p className="text-cuerpo text-texto-suave">Sin saldos registrados.</p>
      ) : (
        <ul className="grid grid-cols-1 items-stretch gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {suscripcion.saldos.map(function (saldo) {
            return <Saldo key={saldo.id} empresaId={empresaId} saldo={saldo} />;
          })}
        </ul>
      )}
      {abierto ? (
        <FormularioSaldo
          empresaId={empresaId}
          suscripcionId={suscripcion.id}
          alCerrar={function () {
            asignarAbierto(false);
          }}
        />
      ) : (
        <button
          type="button"
          onClick={function () {
            asignarAbierto(true);
          }}
          className={`${CLASES_BOTON_TEXTO} min-h-12 self-start`}
        >
          Registrar un saldo
        </button>
      )}
    </div>
  );
}
