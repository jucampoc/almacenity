import { Heading } from '@astryxdesign/core/Heading';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EstadoCorreoCobros } from '@almacenity/tipos';
import { Boton } from '../../componentes/formulario/Boton';
import {
  clavesEmpresas,
  confirmarPruebaCorreo,
  obtenerCorreoCobros,
  pedirPruebaCorreo,
} from '../../api/empresasPlataforma';
import { AvisoExito } from '../../componentes/AvisoExito';
import { MensajeError } from '../../componentes/MensajeError';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CargandoSoporte } from './CargandoSoporte';
import { CLASES_TARJETA } from './textos';

const LONGITUD_CODIGO = 12;

function PruebaCorreo({ estado }: { estado: EstadoCorreoCobros }) {
  const clienteConsultas = useQueryClient();
  const [codigo, asignarCodigo] = useState('');
  const envio = useMutation({ mutationFn: pedirPruebaCorreo });
  const confirmacion = useMutation({
    mutationFn: confirmarPruebaCorreo,
    onSuccess: function (confirmado) {
      clienteConsultas.setQueryData(clavesEmpresas.correo, confirmado);
    },
  });

  return (
    <section aria-labelledby="titulo-correo-cobros" className={CLASES_TARJETA}>
      <Heading level={2} id="titulo-correo-cobros" className="text-subtitulo font-semibold">
        Probar el correo antes de cobrar
      </Heading>
      <p className="text-cuerpo text-texto">
        No se registran suscripciones ni cobros hasta comprobar que los avisos salen por correo.
      </p>
      {!estado.canalConfigurado && (
        <p className="text-cuerpo text-texto">Falta configurar el proveedor de correo.</p>
      )}
      {!estado.reintentosConfigurados && (
        <p className="text-cuerpo text-texto">
          Falta configurar las esperas entre intentos de envío.
        </p>
      )}
      {estado.canalConfigurado && estado.confirmadaEn === null && (
        <>
          {envio.isSuccess && (
            <AvisoExito mensaje="Enviamos un código a tu correo de operador. Vence en 10 minutos." />
          )}
          <ErroresApi error={envio.error} />
          <Boton
            disabled={envio.isPending}
            onClick={function () {
              envio.mutate();
            }}
            variante="secundario"
          >
            {envio.isPending ? 'Enviando…' : 'Enviar una prueba a mi correo'}
          </Boton>
          <form
            className="flex flex-col gap-4"
            onSubmit={function (evento: FormEvent<HTMLFormElement>) {
              evento.preventDefault();
              confirmacion.mutate(codigo.trim());
            }}
          >
            <CampoTexto
              id="codigo-prueba-correo"
              etiqueta="Código que recibiste"
              autoComplete="one-time-code"
              required
              maxLength={LONGITUD_CODIGO}
              value={codigo}
              onChange={function (evento) {
                asignarCodigo(evento.target.value);
              }}
            />
            <ErroresApi error={confirmacion.error} />
            <Boton
              type="submit"
              disabled={codigo.trim().length !== LONGITUD_CODIGO || confirmacion.isPending}
              variante="principal"
            >
              {confirmacion.isPending ? 'Confirmando…' : 'Confirmar que llegó'}
            </Boton>
          </form>
        </>
      )}
    </section>
  );
}

export function CorreoProbado({ children }: { children: ReactNode }) {
  const consulta = useQuery({ queryKey: clavesEmpresas.correo, queryFn: obtenerCorreoCobros });
  if (consulta.isPending) {
    return <CargandoSoporte />;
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
  return consulta.data.habilitado ? children : <PruebaCorreo estado={consulta.data} />;
}
