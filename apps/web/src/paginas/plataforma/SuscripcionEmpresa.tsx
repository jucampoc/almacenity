import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EmpresaPlataforma, PlanPlataforma } from '@almacenity/tipos';
import { clavesEmpresas, listarPlanes, registrarSuscripcion } from '../../api/empresasPlataforma';
import { MensajeError } from '../../componentes/MensajeError';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { formatearPesos } from '../../utilidades/formato';
import { CargandoSoporte } from './CargandoSoporte';
import { CLASES_TARJETA } from './textos';

function FormularioSuscripcion({
  empresaId,
  planes,
}: {
  empresaId: number;
  planes: PlanPlataforma[];
}) {
  const clienteConsultas = useQueryClient();
  const [planId, asignarPlanId] = useState('');
  const registro = useMutation({
    mutationFn: function () {
      return registrarSuscripcion(empresaId, Number(planId));
    },
    onSettled: function () {
      return clienteConsultas.invalidateQueries({ queryKey: clavesEmpresas.todas });
    },
  });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={function (evento: FormEvent<HTMLFormElement>) {
        evento.preventDefault();
        registro.mutate();
      }}
    >
      <p className="text-cuerpo text-texto">
        Registra el plan que contrató la empresa. No cobra nada ni cambia su estado operativo. Por
        ahora no se puede cambiar ni anular después.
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
      <ErroresApi error={registro.error} />
      <button
        type="submit"
        disabled={planId === '' || registro.isPending}
        className={CLASES_BOTON_PRINCIPAL}
      >
        {registro.isPending ? 'Registrando…' : 'Registrar suscripción'}
      </button>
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
        Todavía no hay planes definidos, así que no se puede registrar la suscripción.
      </p>
    );
  } else {
    contenido = <FormularioSuscripcion empresaId={empresa.id} planes={planes.data} />;
  }

  return (
    <section aria-labelledby="titulo-suscripcion" className={CLASES_TARJETA}>
      <h2 id="titulo-suscripcion" className="text-subtitulo font-semibold text-texto">
        Registrar la suscripción
      </h2>
      {contenido}
    </section>
  );
}
