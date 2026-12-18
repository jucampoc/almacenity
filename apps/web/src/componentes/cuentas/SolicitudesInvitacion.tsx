import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, RotateCw, XCircle } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import type {
  EstadoSolicitudInvitacion,
  SolicitudCorregirInvitacion,
  SolicitudInvitacionResumen,
} from '@almacenity/tipos';
import {
  anularSolicitudInvitacion,
  clavesSolicitudesInvitacion,
  corregirSolicitudInvitacion,
  listarSolicitudesInvitacion,
  reintentarSolicitudInvitacion,
  type AlcanceSolicitudes,
} from '../../api/cuentas';
import { nombreVisibleDelRol } from '../../sesion/etiquetasRol';
import { formatearFechaHora } from '../../utilidades/fechas';
import { AvisoExito } from '../AvisoExito';
import { ControlesPaginacion } from '../ControlesPaginacion';
import { EstadoVacio } from '../EstadoVacio';
import { Etiqueta, type VarianteEtiqueta } from '../Etiqueta';
import { IndicadorCarga } from '../IndicadorCarga';
import { MensajeError } from '../MensajeError';
import { CampoTexto } from '../formulario/CampoTexto';
import { ErroresApi } from '../formulario/ErroresApi';
import {
  CLASES_BOTON_PELIGRO,
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../formulario/estilos';
import { TAMANO_ICONO } from '../iconos';

const ESTADOS: Record<EstadoSolicitudInvitacion, { texto: string; variante: VarianteEtiqueta }> = {
  solicitada: { texto: 'Solicitada', variante: 'informacion' },
  vencida: { texto: 'Vencida', variante: 'advertencia' },
  anulada: { texto: 'Anulada', variante: 'neutra' },
  corregida: { texto: 'Corregida', variante: 'neutra' },
};

export interface CampoRolCorreccion {
  valor: number | null;
  alCambiar: (rolId: number | null) => void;
}

interface PropiedadesSolicitudesInvitacion {
  alcance: AlcanceSolicitudes;
  campoRol?: (campo: CampoRolCorreccion) => ReactNode;
}

interface PropiedadesCorreccion {
  solicitud: SolicitudInvitacionResumen;
  campoRol?: (campo: CampoRolCorreccion) => ReactNode;
  pendiente: boolean;
  error: unknown;
  alEnviar: (datos: SolicitudCorregirInvitacion) => void;
  alCancelar: () => void;
}

function FormularioCorreccion({
  solicitud,
  campoRol,
  pendiente,
  error,
  alEnviar,
  alCancelar,
}: PropiedadesCorreccion) {
  const [nombre, asignarNombre] = useState(solicitud.nombre);
  const [correo, asignarCorreo] = useState('');
  const [telefono, asignarTelefono] = useState('');
  const [rolId, asignarRolId] = useState<number | null>(solicitud.rol?.id ?? null);
  const prefijo = `correccion-${solicitud.id}`;

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (campoRol && rolId === null) {
      return;
    }
    const telefonoLimpio = telefono.trim();
    alEnviar({
      nombre: nombre.trim(),
      correo: correo.trim(),
      telefono: telefonoLimpio || undefined,
      ...(campoRol && rolId !== null ? { rolId } : {}),
    });
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-3 border-t border-borde pt-3">
      <CampoTexto
        id={`${prefijo}-nombre`}
        etiqueta="Nombre"
        required
        maxLength={100}
        autoComplete="off"
        value={nombre}
        onChange={function (evento) {
          asignarNombre(evento.target.value);
        }}
      />
      <CampoTexto
        id={`${prefijo}-correo`}
        etiqueta="Correo correcto"
        type="email"
        required
        maxLength={150}
        autoComplete="off"
        ayuda="Escríbelo completo. La solicitud anterior queda corregida y su enlace deja de servir."
        value={correo}
        onChange={function (evento) {
          asignarCorreo(evento.target.value);
        }}
      />
      <CampoTexto
        id={`${prefijo}-telefono`}
        etiqueta="Teléfono (opcional)"
        type="tel"
        inputMode="numeric"
        maxLength={15}
        autoComplete="off"
        value={telefono}
        onChange={function (evento) {
          asignarTelefono(evento.target.value);
        }}
      />
      {campoRol?.({ valor: rolId, alCambiar: asignarRolId })}
      <ErroresApi error={error} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pendiente} className={CLASES_BOTON_PRINCIPAL}>
          {pendiente ? 'Enviando…' : 'Enviar corrección'}
        </button>
        <button type="button" onClick={alCancelar} className={CLASES_BOTON_SECUNDARIO}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

export function SolicitudesInvitacion({ alcance, campoRol }: PropiedadesSolicitudesInvitacion) {
  const clienteConsultas = useQueryClient();
  const [pagina, asignarPagina] = useState(1);
  const [corrigiendo, asignarCorrigiendo] = useState<string | null>(null);
  const [anulando, asignarAnulando] = useState<string | null>(null);
  const [aviso, asignarAviso] = useState<string | null>(null);
  const consulta = useQuery({
    queryKey: clavesSolicitudesInvitacion.pagina(alcance, pagina),
    queryFn: function () {
      return listarSolicitudesInvitacion(alcance, pagina);
    },
  });

  async function terminar(mensaje: string) {
    asignarAviso(mensaje);
    asignarCorrigiendo(null);
    asignarAnulando(null);
    await clienteConsultas.invalidateQueries({ queryKey: clavesSolicitudesInvitacion.todas });
  }

  const reintento = useMutation({
    mutationFn: function (id: string) {
      return reintentarSolicitudInvitacion(alcance, id);
    },
    onSuccess: function (respuesta) {
      return terminar(respuesta.mensaje);
    },
  });
  const anulacion = useMutation({
    mutationFn: function (id: string) {
      return anularSolicitudInvitacion(alcance, id);
    },
    onSuccess: function (respuesta) {
      return terminar(respuesta.mensaje);
    },
  });
  const correccion = useMutation({
    mutationFn: function (datos: { id: string; solicitud: SolicitudCorregirInvitacion }) {
      return corregirSolicitudInvitacion(alcance, datos.id, datos.solicitud);
    },
    onSuccess: function (respuesta) {
      return terminar(respuesta.mensaje);
    },
  });
  const ocupado = reintento.isPending || anulacion.isPending || correccion.isPending;

  function reiniciarMutaciones() {
    asignarAviso(null);
    reintento.reset();
    anulacion.reset();
    correccion.reset();
  }

  function contenido() {
    if (consulta.isPending) {
      return <IndicadorCarga />;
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
    const { solicitudes, total, tamano } = consulta.data;
    if (solicitudes.length === 0) {
      return <EstadoVacio mensaje="Todavía no hay solicitudes de invitación." />;
    }
    const paginas = Math.max(1, Math.ceil(total / tamano));
    return (
      <>
        <ul className="grid gap-3 @3xl:grid-cols-2">
          {solicitudes.map(function (solicitud) {
            const estado = ESTADOS[solicitud.estado];
            const operable = solicitud.estado === 'solicitada' || solicitud.estado === 'vencida';
            return (
              <li
                key={solicitud.id}
                className="flex flex-col gap-3 rounded-md border border-borde p-4"
                aria-label={`Solicitud para ${solicitud.nombre}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col">
                    <span className="text-cuerpo-destacado font-semibold text-texto">
                      {solicitud.nombre}
                    </span>
                    <span className="break-all text-cuerpo text-texto-suave">
                      {solicitud.correo}
                    </span>
                  </div>
                  <Etiqueta variante={estado.variante}>{estado.texto}</Etiqueta>
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-cuerpo-pequeno">
                  <dt className="text-texto-suave">Rol</dt>
                  <dd className="text-texto">
                    {solicitud.rol ? nombreVisibleDelRol(solicitud.rol) : 'Rol eliminado'}
                  </dd>
                  <dt className="text-texto-suave">Pedida</dt>
                  <dd className="text-texto">
                    {formatearFechaHora(solicitud.solicitadaEn)}
                    {solicitud.solicitadaPor ? ` por ${solicitud.solicitadaPor}` : ''}
                  </dd>
                  <dt className="text-texto-suave">Vigente hasta</dt>
                  <dd className="text-texto">{formatearFechaHora(solicitud.venceEn)}</dd>
                </dl>
                {operable && corrigiendo !== solicitud.id && (
                  <div className="mt-auto flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                    <button
                      type="button"
                      disabled={ocupado}
                      className={CLASES_BOTON_SECUNDARIO}
                      onClick={function () {
                        reiniciarMutaciones();
                        reintento.mutate(solicitud.id);
                      }}
                    >
                      <RotateCw size={TAMANO_ICONO.control} aria-hidden="true" />
                      Reintentar
                    </button>
                    <button
                      type="button"
                      disabled={ocupado}
                      className={CLASES_BOTON_SECUNDARIO}
                      onClick={function () {
                        reiniciarMutaciones();
                        asignarAnulando(null);
                        asignarCorrigiendo(solicitud.id);
                      }}
                    >
                      <Pencil size={TAMANO_ICONO.control} aria-hidden="true" />
                      Corregir
                    </button>
                    {anulando === solicitud.id ? (
                      <button
                        type="button"
                        disabled={ocupado}
                        className={CLASES_BOTON_PELIGRO}
                        onClick={function () {
                          anulacion.mutate(solicitud.id);
                        }}
                      >
                        <XCircle size={TAMANO_ICONO.control} aria-hidden="true" />
                        Confirmar anulación
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={ocupado}
                        className={CLASES_BOTON_SECUNDARIO}
                        onClick={function () {
                          reiniciarMutaciones();
                          asignarAnulando(solicitud.id);
                        }}
                      >
                        <XCircle size={TAMANO_ICONO.control} aria-hidden="true" />
                        Anular
                      </button>
                    )}
                  </div>
                )}
                {corrigiendo === solicitud.id && (
                  <FormularioCorreccion
                    solicitud={solicitud}
                    campoRol={campoRol}
                    pendiente={correccion.isPending}
                    error={correccion.error}
                    alEnviar={function (datos) {
                      correccion.mutate({ id: solicitud.id, solicitud: datos });
                    }}
                    alCancelar={function () {
                      correccion.reset();
                      asignarCorrigiendo(null);
                    }}
                  />
                )}
              </li>
            );
          })}
        </ul>
        {paginas > 1 && (
          <ControlesPaginacion
            etiqueta="Páginas de solicitudes de invitación"
            pagina={pagina}
            total={paginas}
            alCambiar={asignarPagina}
          />
        )}
      </>
    );
  }

  return (
    <section
      aria-labelledby={`titulo-solicitudes-${alcance}`}
      className="@container flex flex-col gap-4 rounded-lg border border-borde bg-superficie p-4 md:p-6"
    >
      <h2
        id={`titulo-solicitudes-${alcance}`}
        className="text-cuerpo-destacado font-semibold text-texto"
      >
        Solicitudes de invitación
      </h2>
      <p className="text-cuerpo text-texto-suave">
        Aquí ves lo que pediste, no si se envió: por seguridad no se indica si el correo ya tenía
        una cuenta. Cuando la persona activa su cuenta, aparece en la lista.
      </p>
      {aviso && <AvisoExito mensaje={aviso} />}
      <ErroresApi error={reintento.error ?? anulacion.error} />
      {contenido()}
    </section>
  );
}
