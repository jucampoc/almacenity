import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LONGITUD_MOTIVO_SUSCRIPCION, type SuscripcionEmpresa } from '@almacenity/tipos';
import { clavesEmpresas, terminarSuscripcion } from '../../api/empresasPlataforma';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PELIGRO } from '../../componentes/formulario/estilos';
import { hoyEnZona } from '../../utilidades/fechas';
import { CLASES_TARJETA } from './textos';

export function TerminacionSuscripcion({
  empresaId,
  suscripcion,
}: {
  empresaId: number;
  suscripcion: SuscripcionEmpresa;
}) {
  const clienteConsultas = useQueryClient();
  const [fechaEfectiva, asignarFechaEfectiva] = useState(hoyEnZona);
  const [motivo, asignarMotivo] = useState('');
  const terminacion = useMutation({
    mutationFn: function () {
      return terminarSuscripcion(empresaId, {
        suscripcionId: suscripcion.id,
        fechaEfectiva,
        motivo: motivo.trim(),
      });
    },
    onSettled: function () {
      return clienteConsultas.invalidateQueries({ queryKey: clavesEmpresas.todas });
    },
  });

  return (
    <section aria-labelledby="titulo-terminacion" className={CLASES_TARJETA}>
      <h2 id="titulo-terminacion" className="text-subtitulo font-semibold text-texto">
        Terminar la suscripción
      </h2>
      <p className="text-cuerpo text-texto">
        Cierra la suscripción sin registrar otra. La suscripción y sus cobros quedan en el
        historial. No suspende ni reactiva la empresa, y deja de aplicarle límites y vencimientos.
      </p>
      <form
        className="flex flex-col gap-4"
        onSubmit={function (evento: FormEvent<HTMLFormElement>) {
          evento.preventDefault();
          terminacion.mutate();
        }}
      >
        <CampoTexto
          id="fecha-terminacion"
          type="date"
          etiqueta="Fecha efectiva de la terminación"
          required
          min={suscripcion.contratadaEl}
          max={hoyEnZona()}
          value={fechaEfectiva}
          onChange={function (evento) {
            asignarFechaEfectiva(evento.target.value);
          }}
        />
        <CampoTexto
          id="motivo-terminacion"
          etiqueta="Motivo de la terminación"
          required
          maxLength={LONGITUD_MOTIVO_SUSCRIPCION}
          value={motivo}
          onChange={function (evento) {
            asignarMotivo(evento.target.value);
          }}
        />
        <ErroresApi error={terminacion.error} />
        <button
          type="submit"
          disabled={fechaEfectiva === '' || motivo.trim() === '' || terminacion.isPending}
          className={CLASES_BOTON_PELIGRO}
        >
          {terminacion.isPending ? 'Terminando…' : 'Terminar suscripción'}
        </button>
      </form>
    </section>
  );
}
