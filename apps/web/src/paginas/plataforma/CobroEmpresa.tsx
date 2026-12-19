import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  LONGITUD_REFERENCIA_COBRO,
  type ResultadoCobroSuscripcion,
  type SuscripcionEmpresa,
} from '@almacenity/tipos';
import { clavesEmpresas, registrarCobro } from '../../api/empresasPlataforma';
import { AvisoExito } from '../../componentes/AvisoExito';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';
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
  const cobro = useMutation({
    mutationFn: function () {
      return registrarCobro(empresaId, {
        suscripcionId: suscripcion.id,
        periodoDesde: suscripcion.periodoPendienteDesde,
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
        cobro.mutate();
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
      <ErroresApi error={cobro.error} />
      <button
        type="submit"
        disabled={fechaPago === '' || referencia.trim() === '' || cobro.isPending}
        className={CLASES_BOTON_PRINCIPAL}
      >
        {cobro.isPending ? 'Registrando…' : 'Registrar cobro'}
      </button>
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
      <h2 id="titulo-cobro" className="text-subtitulo font-semibold text-texto">
        Registrar un cobro
      </h2>
      <dl className="grid grid-cols-1 gap-3 @lg:grid-cols-2">
        <Dato etiqueta="Periodo que cubre">
          {formatearDia(suscripcion.periodoPendienteDesde)} –{' '}
          {formatearDia(suscripcion.periodoPendienteHasta)}
        </Dato>
        <Dato etiqueta="Monto">{formatearPesos(suscripcion.precioPactadoCop)}</Dato>
      </dl>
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
