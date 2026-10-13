import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { clavesConfiguracion, obtenerConfiguracionPublica } from '../../api/configuracion';
import { describirCambio, type CambioCarrito, type LineaCarrito } from '../../carrito/lineas';
import { useCarrito } from '../../carrito/useCarrito';
import { construirMensajePedido, enlaceWhatsApp } from '../../carrito/whatsapp';
import { AvisoExito } from '../../componentes/AvisoExito';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { useSesion } from '../../sesion/useSesion';

const UNA_HORA_MS = 60 * 60 * 1000;
const LONGITUD_NOMBRE = 60;

type ResultadoCopia = 'copiado' | 'manual' | null;

function firmaDe(lineas: LineaCarrito[]): string {
  return JSON.stringify(
    lineas.map(function (linea) {
      return [linea.varianteId, linea.cantidad, linea.precio, linea.noDisponible];
    }),
  );
}

interface Preparado {
  mensaje: string;
  firma: string;
}

interface PropiedadesPanel {
  numero: string;
}

function Panel({ numero }: PropiedadesPanel) {
  const { usuario } = useSesion();
  const { lineas, total, revalidar } = useCarrito();
  const idNombre = useId();
  const [nombre, asignarNombre] = useState(usuario?.nombre ?? '');
  const [preparando, asignarPreparando] = useState(false);
  const [cambios, asignarCambios] = useState<CambioCarrito[]>([]);
  const [error, asignarError] = useState<unknown>(null);
  const [preparado, asignarPreparado] = useState<Preparado | null>(null);
  const [copia, asignarCopia] = useState<ResultadoCopia>(null);
  const vigente = preparado && preparado.firma === firmaDe(lineas) ? preparado : null;

  async function preparar() {
    asignarPreparando(true);
    asignarError(null);
    asignarCopia(null);
    asignarPreparado(null);
    try {
      const encontrados = await revalidar();
      asignarCambios(encontrados);
      if (encontrados.length === 0) {
        asignarPreparado({
          mensaje: construirMensajePedido(lineas, total, nombre),
          firma: firmaDe(lineas),
        });
      }
    } catch (motivo) {
      asignarError(motivo);
    } finally {
      asignarPreparando(false);
    }
  }

  async function copiar(mensaje: string) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(mensaje);
        asignarCopia('copiado');
        return;
      } catch {
        asignarCopia('manual');
        return;
      }
    }
    asignarCopia('manual');
  }

  return (
    <section
      aria-label="Enviar pedido por WhatsApp"
      className="flex flex-col gap-3 rounded-md border border-exito bg-exito-suave p-3"
    >
      <div className="flex flex-col gap-1">
        <label htmlFor={idNombre} className={CLASES_ETIQUETA}>
          Tu nombre (opcional)
        </label>
        <input
          id={idNombre}
          maxLength={LONGITUD_NOMBRE}
          autoComplete="name"
          value={nombre}
          onChange={function (evento) {
            asignarNombre(evento.target.value);
            asignarPreparado(null);
          }}
          className={CLASES_CONTROL}
        />
      </div>
      <button
        type="button"
        disabled={preparando}
        onClick={function () {
          void preparar();
        }}
        className={`${CLASES_BOTON_SECUNDARIO} self-start`}
      >
        {preparando ? 'Preparando…' : 'Preparar mensaje'}
      </button>
      {cambios.length > 0 && (
        <div
          role="status"
          className="rounded-md bg-advertencia-suave px-4 py-3 text-cuerpo-pequeno text-advertencia-texto"
        >
          <p className="font-medium">Actualizamos tu carrito:</p>
          <ul className="list-disc pl-5">
            {cambios.map(function (cambio) {
              const texto = describirCambio(cambio);
              return <li key={texto}>{texto}</li>;
            })}
          </ul>
          <p className="mt-1">Revisa los cambios y vuelve a preparar el mensaje.</p>
        </div>
      )}
      <ErroresApi error={error} />
      {vigente && (
        <div className="flex flex-col gap-3">
          <pre
            aria-label="Vista previa del mensaje"
            className="whitespace-pre-wrap break-words rounded-md bg-superficie p-3 font-sans text-cuerpo-pequeno text-texto"
          >
            {vigente.mensaje}
          </pre>
          <div className="flex flex-wrap gap-2">
            <a
              href={enlaceWhatsApp(numero, vigente.mensaje)}
              target="_blank"
              rel="noopener noreferrer"
              className={`${CLASES_BOTON_PRINCIPAL} bg-exito-texto text-center`}
            >
              Abrir WhatsApp
            </a>
            <button
              type="button"
              onClick={function () {
                void copiar(vigente.mensaje);
              }}
              className={CLASES_BOTON_SECUNDARIO}
            >
              Copiar mensaje
            </button>
          </div>
          {copia === 'copiado' && <AvisoExito mensaje="Mensaje copiado" />}
          {copia === 'manual' && (
            <textarea
              aria-label="Mensaje para copiar"
              readOnly
              rows={8}
              value={vigente.mensaje}
              onFocus={function (evento) {
                evento.target.select();
              }}
              className={CLASES_CONTROL}
            />
          )}
        </div>
      )}
      <p className="text-cuerpo-pequeno text-texto-suave">
        Este mensaje no reserva los productos. Para reservarlos, crea tu cuenta o inicia sesión.
      </p>
    </section>
  );
}

export function BotonWhatsApp() {
  const [abierto, asignarAbierto] = useState(false);
  const configuracion = useQuery({
    queryKey: clavesConfiguracion.publica,
    queryFn: obtenerConfiguracionPublica,
    staleTime: UNA_HORA_MS,
  });
  const numero = configuracion.data?.whatsappBodega ?? null;
  if (!numero) {
    return null;
  }
  return (
    <div className="flex basis-full flex-col gap-2">
      <button
        type="button"
        aria-expanded={abierto}
        onClick={function () {
          asignarAbierto(!abierto);
        }}
        className={`${CLASES_BOTON_SECUNDARIO} self-start`}
      >
        Enviar pedido por WhatsApp
      </button>
      {abierto && <Panel numero={numero} />}
    </div>
  );
}
