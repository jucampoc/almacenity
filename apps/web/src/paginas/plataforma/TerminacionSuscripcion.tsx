import { Heading } from '@astryxdesign/core/Heading';
import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LONGITUD_MOTIVO_SUSCRIPCION, type SuscripcionEmpresa } from '@almacenity/tipos';
import { Boton } from '../../componentes/formulario/Boton';
import {
  anularTerminacion,
  clavesEmpresas,
  terminarSuscripcion,
} from '../../api/empresasPlataforma';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { formatearDia } from '../reportes/formato';
import { AccionConMotivo } from './AccionConMotivo';
import { CLASES_TARJETA } from './textos';

export function TerminacionSuscripcion({
  empresaId,
  suscripcion,
}: {
  empresaId: number;
  suscripcion: SuscripcionEmpresa;
}) {
  const clienteConsultas = useQueryClient();
  const [motivo, asignarMotivo] = useState('');
  const terminacion = useMutation({
    mutationFn: function () {
      return terminarSuscripcion(empresaId, {
        suscripcionId: suscripcion.id,
        motivo: motivo.trim(),
      });
    },
    onSettled: function () {
      return clienteConsultas.invalidateQueries({ queryKey: clavesEmpresas.todas });
    },
  });

  return (
    <section aria-labelledby="titulo-terminacion" className={CLASES_TARJETA}>
      <Heading level={2} id="titulo-terminacion" className="text-subtitulo font-semibold">
        Terminar la suscripción
      </Heading>
      {suscripcion.terminaEl === null ? (
        <>
          <p className="text-cuerpo text-texto">
            La suscripción cierra al final del periodo ya pagado, o ahora mismo si no hay ninguno
            pagado por delante. La suscripción y sus cobros quedan en el historial. No suspende,
            reactiva ni elimina la empresa: al cerrar, deja de tener límites y vencimientos.
          </p>
          <form
            className="flex flex-col gap-4"
            onSubmit={function (evento: FormEvent<HTMLFormElement>) {
              evento.preventDefault();
              terminacion.mutate();
            }}
          >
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
            <Boton
              type="submit"
              disabled={motivo.trim() === '' || terminacion.isPending}
              variante="peligro"
            >
              {terminacion.isPending ? 'Terminando…' : 'Terminar suscripción'}
            </Boton>
          </form>
        </>
      ) : (
        <>
          <p className="text-cuerpo text-texto">
            La terminación ya está pedida: la suscripción cierra el{' '}
            {formatearDia(suscripcion.terminaEl)}. Hasta entonces todo sigue igual. Registrar otro
            pago aplaza el cierre al final del periodo que cubra.
          </p>
          <AccionConMotivo
            id="motivo-anular-terminacion"
            texto="Anular la terminación"
            descripcion="Anular la terminación de la suscripción"
            ayuda="La suscripción sigue abierta y la solicitud queda en el historial."
            accion={function (motivoAnulacion) {
              return anularTerminacion(empresaId, {
                suscripcionId: suscripcion.id,
                motivo: motivoAnulacion,
              });
            }}
          />
        </>
      )}
    </section>
  );
}
