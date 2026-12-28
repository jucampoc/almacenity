import { Heading } from '@astryxdesign/core/Heading';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LONGITUD_MOTIVO_SUSCRIPCION,
  type EmpresaPlataforma,
  type PlanPlataforma,
} from '@almacenity/tipos';
import { Boton } from '../../componentes/formulario/Boton';
import {
  clavesEmpresas,
  listarPlanes,
  reemplazarSuscripcion,
  registrarSuscripcion,
} from '../../api/empresasPlataforma';
import { MensajeError } from '../../componentes/MensajeError';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_CONTROL, CLASES_ETIQUETA } from '../../componentes/formulario/estilos';
import { hoyEnZona } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { CargandoSoporte } from './CargandoSoporte';
import { CLASES_TARJETA, formatearLimites } from './textos';

function FormularioSuscripcion({
  empresa,
  planes,
}: {
  empresa: EmpresaPlataforma;
  planes: PlanPlataforma[];
}) {
  const clienteConsultas = useQueryClient();
  const actual = empresa.suscripcion;
  const [planId, asignarPlanId] = useState('');
  const [contratadaEl, asignarContratadaEl] = useState(hoyEnZona);
  const [motivo, asignarMotivo] = useState('');
  const elegido = planes.find(function (plan) {
    return String(plan.id) === planId;
  });
  const registro = useMutation<unknown, Error, PlanPlataforma>({
    mutationFn: function (plan) {
      const contrato = {
        planId: plan.id,
        contratadaEl,
        precioEsperado: plan.precioMensualCop,
      };
      return actual
        ? reemplazarSuscripcion(empresa.id, {
            ...contrato,
            suscripcionId: actual.id,
            motivo: motivo.trim(),
          })
        : registrarSuscripcion(empresa.id, contrato);
    },
    onSettled: function () {
      return Promise.all([
        clienteConsultas.invalidateQueries({ queryKey: clavesEmpresas.todas }),
        clienteConsultas.invalidateQueries({ queryKey: clavesEmpresas.planes }),
      ]);
    },
  });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={function (evento: FormEvent<HTMLFormElement>) {
        evento.preventDefault();
        if (elegido) {
          registro.mutate(elegido);
        }
      }}
    >
      <p className="text-cuerpo text-texto">
        {actual
          ? 'Cierra la suscripción actual en la fecha efectiva y abre otra ese día, también para corregir un error. La anterior queda en el historial. Los pagos y las deudas no pasan a la nueva: si hay un saldo, regístralo después en la suscripción cerrada.'
          : 'Registra el plan que contrató la empresa. El precio y los límites de hoy quedan pactados aunque después cambie el plan. No cobra nada.'}
      </p>
      <div className="flex flex-col gap-1">
        <label htmlFor="plan-empresa" className={CLASES_ETIQUETA}>
          Plan
        </label>
        <select
          id="plan-empresa"
          required
          value={planId}
          onChange={function (evento) {
            asignarPlanId(evento.target.value);
          }}
          className={CLASES_CONTROL}
        >
          <option value="">Elige un plan</option>
          {planes.map(function (plan) {
            return (
              <option key={plan.id} value={plan.id}>
                {plan.nombre} ({formatearPesos(plan.precioMensualCop)} al mes)
              </option>
            );
          })}
        </select>
      </div>
      <CampoTexto
        id="contratada-el"
        type="date"
        etiqueta={actual ? 'Fecha efectiva del cambio' : 'Fecha de contratación'}
        ayuda="Los periodos son mensuales desde este día y se pagan por adelantado."
        required
        max={hoyEnZona()}
        value={contratadaEl}
        onChange={function (evento) {
          asignarContratadaEl(evento.target.value);
        }}
      />
      {elegido && (
        <p className="text-cuerpo-pequeno text-texto-suave">
          Límites: {formatearLimites(elegido)}.
        </p>
      )}
      {actual && (
        <CampoTexto
          id="motivo-reemplazo"
          etiqueta="Motivo del cambio"
          required
          maxLength={LONGITUD_MOTIVO_SUSCRIPCION}
          value={motivo}
          onChange={function (evento) {
            asignarMotivo(evento.target.value);
          }}
        />
      )}
      <ErroresApi error={registro.error} />
      <Boton
        type="submit"
        disabled={
          !elegido ||
          contratadaEl === '' ||
          (actual !== null && motivo.trim() === '') ||
          registro.isPending
        }
        variante={actual ? 'secundario' : 'principal'}
      >
        {registro.isPending
          ? 'Guardando…'
          : actual
            ? 'Reemplazar suscripción'
            : 'Registrar suscripción'}
      </Boton>
    </form>
  );
}

export function SuscripcionEmpresa({ empresa }: { empresa: EmpresaPlataforma }) {
  const planes = useQuery({ queryKey: clavesEmpresas.planes, queryFn: listarPlanes });

  let contenido;
  if (planes.isPending) {
    contenido = <CargandoSoporte />;
  } else if (planes.isError) {
    contenido = (
      <MensajeError
        error={planes.error}
        alReintentar={function () {
          void planes.refetch();
        }}
      />
    );
  } else if (planes.data.length === 0) {
    contenido = (
      <p className="text-cuerpo text-texto">
        Todavía no hay planes definidos, así que no se puede registrar ninguna suscripción.
      </p>
    );
  } else {
    contenido = <FormularioSuscripcion empresa={empresa} planes={planes.data} />;
  }

  return (
    <section aria-labelledby="titulo-suscripcion" className={CLASES_TARJETA}>
      <Heading level={2} id="titulo-suscripcion" className="text-subtitulo font-semibold">
        {empresa.suscripcion ? 'Reemplazar la suscripción' : 'Registrar la suscripción'}
      </Heading>
      {contenido}
    </section>
  );
}
