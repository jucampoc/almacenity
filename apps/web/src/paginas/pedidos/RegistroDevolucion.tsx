import type { DetalleDevolucion } from '@almacenity/tipos';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, CircleCheck, Undo2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { invalidarListasVentas, registrarDevolucion } from '../../api/ventas';
import { nombreLineaCarrito } from '../../carrito/lineas';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_AYUDA,
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ERROR_CAMPO,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { rutaDevolucion } from '../devoluciones/navegacion';

const MINIMO_MOTIVO = 3;
const MAXIMO_MOTIVO = 500;
const PATRON_ENTERO = /^\d+$/;
export const MENSAJE_MOTIVO_DEVOLUCION = `Escribe un motivo de entre ${MINIMO_MOTIVO} y ${MAXIMO_MOTIVO} caracteres`;

function mensajeCantidadDevolucion(vendida: number): string {
  return vendida === 1
    ? 'La cantidad debe ser 1'
    : `Escribe una cantidad entera entre 1 y ${vendida}`;
}

interface ErroresFormulario {
  cantidad?: string;
  motivo?: string;
}

export interface LineaRegistrable {
  pedidoDetalleId: number;
  nombre: string;
  variante: string | null;
  cantidad: number;
}

interface PropiedadesRegistroDevolucion {
  numeroPedido: number;
  linea: LineaRegistrable;
  ayuda?: string;
}

export function RegistroDevolucion({ numeroPedido, linea, ayuda }: PropiedadesRegistroDevolucion) {
  const clienteConsultas = useQueryClient();
  const nombre = nombreLineaCarrito(linea);
  const prefijo = `devolucion-${linea.pedidoDetalleId}`;
  const [abierto, asignarAbierto] = useState(false);
  const [cantidad, asignarCantidad] = useState('1');
  const [motivo, asignarMotivo] = useState('');
  const [errores, asignarErrores] = useState<ErroresFormulario>({});
  const [creada, asignarCreada] = useState<DetalleDevolucion | null>(null);

  const mutacion = useMutation({
    mutationFn: function (solicitud: { cantidad: number; motivo: string }) {
      return registrarDevolucion(numeroPedido, {
        pedidoDetalleId: linea.pedidoDetalleId,
        cantidad: solicitud.cantidad,
        motivo: solicitud.motivo,
      });
    },
    onSuccess: function (detalle) {
      asignarCreada(detalle);
      asignarAbierto(false);
      asignarCantidad('1');
      asignarMotivo('');
      void invalidarListasVentas(clienteConsultas);
    },
  });

  function abrir() {
    asignarCreada(null);
    asignarErrores({});
    mutacion.reset();
    asignarAbierto(true);
  }

  function cerrar() {
    asignarAbierto(false);
    asignarErrores({});
    asignarCantidad('1');
    asignarMotivo('');
    mutacion.reset();
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (mutacion.isPending) {
      return;
    }
    const texto = cantidad.trim();
    const numero = Number(texto);
    const siguientes: ErroresFormulario = {};
    if (!PATRON_ENTERO.test(texto) || numero < 1 || numero > linea.cantidad) {
      siguientes.cantidad = mensajeCantidadDevolucion(linea.cantidad);
    }
    const limpio = motivo.trim();
    if (limpio.length < MINIMO_MOTIVO || limpio.length > MAXIMO_MOTIVO) {
      siguientes.motivo = MENSAJE_MOTIVO_DEVOLUCION;
    }
    asignarErrores(siguientes);
    if (siguientes.cantidad || siguientes.motivo) {
      return;
    }
    mutacion.mutate({ cantidad: numero, motivo: limpio });
  }

  if (!abierto) {
    return (
      <div className="flex flex-col items-start gap-2">
        {creada && (
          <div
            role="status"
            className="flex flex-wrap items-center gap-2 rounded-md bg-exito-suave px-4 py-3 text-cuerpo text-exito-texto"
          >
            <CircleCheck size={TAMANO_ICONO.control} className="shrink-0" aria-hidden="true" />
            <span>Devolución #{creada.id} registrada como pendiente.</span>
            <Link to={rutaDevolucion(creada.id)} className="font-semibold underline">
              Ver devolución #{creada.id}
            </Link>
          </div>
        )}
        {linea.cantidad < 1 ? (
          <p className={CLASES_AYUDA}>Sin unidades disponibles para devolver</p>
        ) : (
          <button
            type="button"
            onClick={abrir}
            aria-label={`Registrar devolución de ${nombre}`}
            className={CLASES_BOTON_SECUNDARIO}
          >
            <Undo2 size={TAMANO_ICONO.control} aria-hidden="true" />
            Registrar devolución
          </button>
        )}
      </div>
    );
  }

  const idMotivo = `${prefijo}-motivo`;
  const idErrorMotivo = `${idMotivo}-error`;
  const idContador = `${idMotivo}-contador`;
  return (
    <form
      onSubmit={enviar}
      noValidate
      aria-label={`Devolución de ${nombre}`}
      className="flex flex-col gap-3 rounded-md border border-borde bg-fondo p-3"
    >
      <CampoTexto
        id={`${prefijo}-cantidad`}
        etiqueta="Cantidad a devolver"
        inputMode="numeric"
        autoComplete="off"
        ayuda={ayuda ?? `Se vendieron ${linea.cantidad}`}
        error={errores.cantidad}
        value={cantidad}
        onChange={function (evento) {
          asignarCantidad(evento.target.value);
        }}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={idMotivo} className={CLASES_ETIQUETA}>
          Motivo
        </label>
        <textarea
          id={idMotivo}
          rows={3}
          maxLength={MAXIMO_MOTIVO}
          aria-invalid={errores.motivo ? true : undefined}
          aria-describedby={errores.motivo ? `${idContador} ${idErrorMotivo}` : idContador}
          value={motivo}
          onChange={function (evento) {
            asignarMotivo(evento.target.value);
          }}
          className={CLASES_CONTROL}
        />
        <p id={idContador} className={`${CLASES_AYUDA} self-end`}>
          {`${motivo.length}/${MAXIMO_MOTIVO}`}
        </p>
        {errores.motivo && (
          <p id={idErrorMotivo} className={CLASES_ERROR_CAMPO}>
            <CircleAlert size={TAMANO_ICONO.etiqueta} className="shrink-0" aria-hidden="true" />
            {errores.motivo}
          </p>
        )}
      </div>
      <ErroresApi error={mutacion.error} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={mutacion.isPending} className={CLASES_BOTON_PRINCIPAL}>
          {mutacion.isPending ? 'Registrando…' : 'Registrar devolución'}
        </button>
        <button
          type="button"
          disabled={mutacion.isPending}
          onClick={cerrar}
          className={CLASES_BOTON_SECUNDARIO}
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
