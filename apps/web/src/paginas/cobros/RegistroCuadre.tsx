import type { CuadreRegistrado, EfectivoPendienteRepartidor } from '@almacenity/tipos';
import { useMutation } from '@tanstack/react-query';
import { ClipboardCheck } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { registrarCuadre } from '../../api/finanzas';
import { CampoMonto } from '../../componentes/formulario/CampoMonto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { formatearPesos } from '../../utilidades/formato';
import { interpretarMonto } from '../../utilidades/montos';
import { MENSAJE_MONTO_INVALIDO } from './textos';

interface PropiedadesRegistroCuadre {
  grupo: EfectivoPendienteRepartidor;
  alRegistrar: (cuadre: CuadreRegistrado) => void;
  alFallar: (nombre: string, error: unknown) => void;
}

type Paso = 'cerrado' | 'monto' | 'confirmacion';

export function RegistroCuadre({ grupo, alRegistrar, alFallar }: PropiedadesRegistroCuadre) {
  const [paso, asignarPaso] = useState<Paso>('cerrado');
  const [monto, asignarMonto] = useState('');
  const [entregado, asignarEntregado] = useState<number | null>(null);
  const [errorMonto, asignarErrorMonto] = useState<string | undefined>(undefined);
  const enviando = useRef(false);
  const nombre = grupo.repartidor.nombre;
  const idTitulo = `titulo-confirmar-cuadre-${grupo.repartidor.id}`;
  const idDetalle = `detalle-confirmar-cuadre-${grupo.repartidor.id}`;
  const pagos = grupo.cantidadPagos === 1 ? '1 pago' : `${grupo.cantidadPagos} pagos`;

  const mutacion = useMutation({
    mutationFn: function (montoEntregado: number) {
      return registrarCuadre({ repartidorId: grupo.repartidor.id, montoEntregado });
    },
    onSuccess: function (cuadre) {
      asignarPaso('cerrado');
      asignarMonto('');
      asignarEntregado(null);
      alRegistrar(cuadre);
    },
    onError: function (error) {
      alFallar(nombre, error);
    },
    onSettled: function () {
      enviando.current = false;
    },
  });

  function revisar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const valor = interpretarMonto(monto);
    if (valor === null) {
      asignarErrorMonto(MENSAJE_MONTO_INVALIDO);
      return;
    }
    asignarErrorMonto(undefined);
    asignarEntregado(valor);
    mutacion.reset();
    asignarPaso('confirmacion');
  }

  function confirmar() {
    if (enviando.current || entregado === null) {
      return;
    }
    enviando.current = true;
    mutacion.mutate(entregado);
  }

  if (paso === 'cerrado') {
    return (
      <button
        type="button"
        aria-label={`Registrar cuadre de ${nombre}`}
        onClick={function () {
          mutacion.reset();
          asignarErrorMonto(undefined);
          asignarPaso('monto');
        }}
        className={`${CLASES_BOTON_PRINCIPAL} w-full`}
      >
        <ClipboardCheck size={TAMANO_ICONO.control} aria-hidden="true" />
        Registrar cuadre
      </button>
    );
  }

  const ocupado = mutacion.isPending;
  const confirmando = paso === 'confirmacion';

  return (
    <form
      aria-label={`Cuadre de ${nombre}`}
      onSubmit={revisar}
      noValidate
      className="@container/cuadre flex flex-col gap-4 rounded-md border border-borde bg-fondo p-3"
    >
      <p className="text-cuerpo text-texto">
        Se incluirán {pagos} por un monto esperado de{' '}
        <span className="font-semibold tabular-nums">{formatearPesos(grupo.montoEsperado)}</span>.
      </p>
      <CampoMonto
        id={`monto-cuadre-${grupo.repartidor.id}`}
        etiqueta="Monto entregado"
        valor={monto}
        error={errorMonto}
        deshabilitado={confirmando}
        alCambiar={function (valor) {
          asignarMonto(valor);
          asignarErrorMonto(undefined);
        }}
      />
      {confirmando && entregado !== null ? (
        <div
          role="alertdialog"
          aria-labelledby={idTitulo}
          aria-describedby={idDetalle}
          className="flex flex-col gap-3 rounded-md border border-borde bg-superficie p-3"
        >
          <p id={idTitulo} className="font-semibold text-texto">
            ¿Registrar el cuadre de {nombre}?
          </p>
          <p id={idDetalle} className="text-cuerpo-pequeno text-texto">
            Monto esperado: {formatearPesos(grupo.montoEsperado)}. Monto entregado:{' '}
            {formatearPesos(entregado)}. Se confirmarán {pagos} en efectivo y se descontarán de sus
            facturas. No se puede deshacer.
          </p>
          <ErroresApi error={mutacion.isError ? mutacion.error : null} />
          <div className="grid gap-2 @xs/cuadre:grid-cols-2">
            <button
              type="button"
              disabled={ocupado}
              onClick={confirmar}
              className={CLASES_BOTON_PRINCIPAL}
            >
              {ocupado ? 'Registrando…' : 'Sí, registrar cuadre'}
            </button>
            <button
              type="button"
              disabled={ocupado}
              onClick={function () {
                mutacion.reset();
                asignarPaso('monto');
              }}
              className={CLASES_BOTON_SECUNDARIO}
            >
              Volver
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-2 @xs/cuadre:grid-cols-2">
          <button type="submit" className={CLASES_BOTON_PRINCIPAL}>
            Continuar
          </button>
          <button
            type="button"
            onClick={function () {
              asignarPaso('cerrado');
              asignarMonto('');
              asignarErrorMonto(undefined);
            }}
            className={CLASES_BOTON_SECUNDARIO}
          >
            Cancelar
          </button>
        </div>
      )}
    </form>
  );
}
