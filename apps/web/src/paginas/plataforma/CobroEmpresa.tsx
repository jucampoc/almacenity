import { Heading } from '@astryxdesign/core/Heading';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LONGITUD_REFERENCIA_COBRO,
  type ResultadoCobroSuscripcion,
  type SuscripcionEmpresa,
} from '@almacenity/tipos';
import { Boton } from '../../componentes/formulario/Boton';
import {
  clavesEmpresas,
  obtenerPeriodoPorCobrar,
  registrarCobro,
} from '../../api/empresasPlataforma';
import { AvisoExito } from '../../componentes/AvisoExito';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { generarUuid } from '../../pedidos/claveIdempotencia';
import { hoyEnZona } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { formatearDia } from '../reportes/formato';
import { Dato } from './Dato';
import { CLASES_TARJETA } from './textos';

function FormularioCobro({
  empresaId,
  suscripcion,
  alRegistrar,
}: {
  empresaId: number;
  suscripcion: SuscripcionEmpresa;
  alRegistrar: (resultado: ResultadoCobroSuscripcion) => void;
}) {
  const clienteConsultas = useQueryClient();
  const [fechaPago, asignarFechaPago] = useState(hoyEnZona);
  const [referencia, asignarReferencia] = useState('');
  const [clave, asignarClave] = useState(generarUuid);
  const periodo = useQuery({
    queryKey: clavesEmpresas.periodo(empresaId, suscripcion.id, fechaPago),
    queryFn: function () {
      return obtenerPeriodoPorCobrar(empresaId, fechaPago);
    },
    enabled: fechaPago !== '',
  });
  const cobro = useMutation({
    mutationFn: function (periodoDesde: string) {
      return registrarCobro(empresaId, {
        suscripcionId: suscripcion.id,
        periodoDesde,
        montoCop: suscripcion.precioPactadoCop,
        fechaPago,
        referencia: referencia.trim(),
        claveIdempotencia: clave,
      });
    },
    onSuccess: alRegistrar,
    onSettled: function () {
      return clienteConsultas.invalidateQueries({ queryKey: clavesEmpresas.todas });
    },
  });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={function (evento: FormEvent<HTMLFormElement>) {
        evento.preventDefault();
        if (periodo.data) {
          cobro.mutate(periodo.data.periodoDesde);
        }
      }}
    >
      <CampoTexto
        id="fecha-pago"
        type="date"
        etiqueta="Fecha del pago"
        required
        max={hoyEnZona()}
        value={fechaPago}
        onChange={function (evento) {
          asignarFechaPago(evento.target.value);
          asignarClave(generarUuid());
        }}
      />
      <CampoTexto
        id="referencia-cobro"
        etiqueta="Referencia"
        ayuda="Por ejemplo, el número de la transferencia o del recibo."
        required
        maxLength={LONGITUD_REFERENCIA_COBRO}
        value={referencia}
        onChange={function (evento) {
          asignarReferencia(evento.target.value);
          asignarClave(generarUuid());
        }}
      />
      {periodo.data && (
        <dl className="grid grid-cols-1 gap-3 @lg:grid-cols-2">
          <Dato etiqueta="Periodo que cubre">
            {formatearDia(periodo.data.periodoDesde)} – {formatearDia(periodo.data.periodoHasta)}
          </Dato>
          <Dato etiqueta="Monto">{formatearPesos(suscripcion.precioPactadoCop)}</Dato>
        </dl>
      )}
      {periodo.data?.cicloNuevo && (
        <p className="text-cuerpo-pequeno text-texto">
          El pago se hizo con el servicio suspendido: empieza un periodo nuevo y no se cobra lo
          anterior. Si el pago fue antes de la suspensión, corrige su fecha.
        </p>
      )}
      <ErroresApi error={periodo.error ?? cobro.error} />
      <Boton
        type="submit"
        disabled={!periodo.data || referencia.trim() === '' || cobro.isPending}
        variante="principal"
      >
        {cobro.isPending ? 'Registrando…' : 'Registrar cobro'}
      </Boton>
    </form>
  );
}

export function CobroEmpresa({
  empresaId,
  suscripcion,
}: {
  empresaId: number;
  suscripcion: SuscripcionEmpresa;
}) {
  const [registrado, asignarRegistrado] = useState<ResultadoCobroSuscripcion | null>(null);
  return (
    <section aria-labelledby="titulo-cobro" className={CLASES_TARJETA}>
      <Heading level={2} id="titulo-cobro" className="text-subtitulo font-semibold">
        Registrar un cobro
      </Heading>
      <p className="text-cuerpo-pequeno text-texto-suave">
        Cada cobro cubre un periodo completo por el precio pactado. No se registran pagos parciales.
      </p>
      {registrado && (
        <AvisoExito
          mensaje={
            registrado.empresaReactivada
              ? 'El cobro quedó registrado y la empresa se reactivó.'
              : 'El cobro quedó registrado.'
          }
        />
      )}
      <FormularioCobro
        key={`${suscripcion.id}:${suscripcion.periodoPendienteDesde}`}
        empresaId={empresaId}
        suscripcion={suscripcion}
        alRegistrar={asignarRegistrado}
      />
    </section>
  );
}
