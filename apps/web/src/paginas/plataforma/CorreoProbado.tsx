import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EstadoCorreoCobros } from '@almacenity/tipos';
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
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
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
      <h2 id="titulo-correo-cobros" className="text-subtitulo font-semibold text-texto">
        Probar el correo antes de cobrar
      </h2>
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
          <button
            type="button"
            disabled={envio.isPending}
            onClick={function () {
              envio.mutate();
            }}
            className={CLASES_BOTON_SECUNDARIO}
          >
            {envio.isPending ? 'Enviando…' : 'Enviar una prueba a mi correo'}
          </button>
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
            <button
              type="submit"
              disabled={codigo.trim().length !== LONGITUD_CODIGO || confirmacion.isPending}
              className={CLASES_BOTON_PRINCIPAL}
            >
              {confirmacion.isPending ? 'Confirmando…' : 'Confirmar que llegó'}
            </button>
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
