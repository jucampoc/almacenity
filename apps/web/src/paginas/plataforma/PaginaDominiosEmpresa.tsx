import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, TriangleAlert } from 'lucide-react';
import { Link, useParams } from 'react-router';
import {
  LONGITUD_DOMINIO_EMPRESA,
  type DominioEmpresa,
  type DominiosDeEmpresa,
} from '@almacenity/tipos';
import {
  clavesSoporte,
  iniciarDominio,
  obtenerDominiosEmpresa,
  retirarDominio,
  verificarDominio,
} from '../../api/soporte';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_AYUDA,
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_BOTON_TEXTO,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { formatearFechaHora } from '../../utilidades/fechas';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { CargandoSoporte } from './CargandoSoporte';
import { Dato } from './Dato';
import { FormularioDecision } from './FormularioDecision';
import {
  CLASES_TARJETA,
  PERMISO_DOMINIOS,
  RUTA_DOMINIOS,
  TEXTO_ESTADO_DOMINIO,
  VARIANTE_ESTADO_DOMINIO,
} from './textos';
import { useOperador } from './useOperador';

function NuevoDominio({ empresaId }: { empresaId: number }) {
  const clienteConsultas = useQueryClient();
  const [dominio, asignarDominio] = useState('');
  const inicio = useMutation({
    mutationFn: function () {
      return iniciarDominio(empresaId, dominio.trim());
    },
    onSuccess: function () {
      asignarDominio('');
      return clienteConsultas.invalidateQueries({ queryKey: clavesSoporte.dominios });
    },
  });
  return (
    <section aria-labelledby="titulo-nuevo-dominio" className={CLASES_TARJETA}>
      <h2 id="titulo-nuevo-dominio" className="text-subtitulo font-semibold text-texto">
        Registrar un dominio
      </h2>
      <form
        className="flex flex-col gap-4"
        onSubmit={function (evento: FormEvent<HTMLFormElement>) {
          evento.preventDefault();
          inicio.mutate();
        }}
      >
        <CampoTexto
          id="dominio-nuevo"
          etiqueta="Dominio de la empresa"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={LONGITUD_DOMINIO_EMPRESA}
          required
          value={dominio}
          onChange={function (evento) {
            asignarDominio(evento.target.value);
            inicio.reset();
          }}
        />
        <p className={CLASES_AYUDA}>
          Registra el dominio principal, por ejemplo empresa.com: sus subdominios quedan incluidos.
          Si ya tenía una verificación sin terminar, la nueva la reemplaza.
        </p>
        <ErroresApi error={inicio.error} />
        <button
          type="submit"
          disabled={inicio.isPending || dominio.trim() === ''}
          className={CLASES_BOTON_PRINCIPAL}
        >
          {inicio.isPending ? 'Registrando…' : 'Iniciar verificación'}
        </button>
      </form>
    </section>
  );
}

function Verificacion({
  dominio,
  consultaDisponible,
}: {
  dominio: DominioEmpresa;
  consultaDisponible: boolean;
}) {
  const clienteConsultas = useQueryClient();
  const verificacion = useMutation({
    mutationFn: function () {
      return verificarDominio(dominio.id);
    },
    onSettled: function () {
      return clienteConsultas.invalidateQueries({ queryKey: clavesSoporte.dominios });
    },
  });
  if (!dominio.registroDns) {
    return null;
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-cuerpo text-texto">
        Pide a la empresa que publique este registro en el DNS de {dominio.dominio} antes del{' '}
        {formatearFechaHora(dominio.venceEn)}:
      </p>
      <dl className="flex flex-col gap-3 rounded-md bg-fondo p-3">
        <Dato etiqueta="Tipo">TXT</Dato>
        <Dato etiqueta="Nombre">
          <span className="break-all select-all">{dominio.registroDns.nombre}</span>
        </Dato>
        <Dato etiqueta="Valor">
          <span className="break-all select-all">{dominio.registroDns.valor}</span>
        </Dato>
      </dl>
      <ErroresApi error={verificacion.error} />
      <button
        type="button"
        disabled={!consultaDisponible || verificacion.isPending}
        onClick={function () {
          verificacion.mutate();
        }}
        className={`${CLASES_BOTON_SECUNDARIO} self-start`}
      >
        {verificacion.isPending ? 'Consultando el DNS…' : 'Comprobar en el DNS'}
      </button>
    </div>
  );
}

interface PropiedadesTarjeta {
  dominio: DominioEmpresa;
  consultaDisponible: boolean;
  alRetirar: () => void;
}

function TarjetaDominio({ dominio, consultaDisponible, alRetirar }: PropiedadesTarjeta) {
  return (
    <li className={CLASES_TARJETA}>
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="min-w-0 text-cuerpo-destacado font-semibold break-all text-texto">
          {dominio.dominio}
        </h3>
        <Etiqueta variante={VARIANTE_ESTADO_DOMINIO[dominio.estado]}>
          {TEXTO_ESTADO_DOMINIO[dominio.estado]}
        </Etiqueta>
      </div>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Dato etiqueta="Registrado">
          {dominio.iniciadoPor}, {formatearFechaHora(dominio.iniciadoEn)}
        </Dato>
        {dominio.estado === 'vencido' && (
          <Dato etiqueta="Venció">{formatearFechaHora(dominio.venceEn)}</Dato>
        )}
        {dominio.verificadoEn && (
          <Dato etiqueta="Verificado">
            {dominio.verificadoPor}, {formatearFechaHora(dominio.verificadoEn)}
          </Dato>
        )}
        {dominio.retiradoEn && (
          <Dato etiqueta="Retirado">
            {dominio.retiradoPor}, {formatearFechaHora(dominio.retiradoEn)}
          </Dato>
        )}
        {dominio.motivoRetiro && <Dato etiqueta="Motivo del retiro">{dominio.motivoRetiro}</Dato>}
      </dl>
      {dominio.estado === 'pendiente' && (
        <Verificacion dominio={dominio} consultaDisponible={consultaDisponible} />
      )}
      {dominio.estado !== 'retirado' && (
        <button
          type="button"
          aria-label={`Retirar ${dominio.dominio}`}
          onClick={alRetirar}
          className={`${CLASES_BOTON_TEXTO} mt-auto self-start`}
        >
          Retirar
        </button>
      )}
    </li>
  );
}

function ContenidoDominios({ empresa }: { empresa: DominiosDeEmpresa }) {
  const [retirandoId, asignarRetirandoId] = useState<number | null>(null);
  const retirando = empresa.dominios.find(function (dominio) {
    return dominio.id === retirandoId && dominio.estado !== 'retirado';
  });
  const verificados = empresa.dominios.filter(function (dominio) {
    return dominio.estado === 'verificado';
  }).length;

  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-titulo font-bold break-words text-texto">
          Dominios de {empresa.nombre}
        </h1>
        <p className="max-w-3xl text-cuerpo text-texto-suave">
          Un dominio verificado demuestra que alguien controla su DNS. No demuestra quién usa un
          buzón ni que un correo de otro dominio sea independiente de la empresa.
        </p>
      </header>
      {!empresa.consultaDisponible && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-md bg-advertencia-suave px-4 py-3 text-cuerpo text-advertencia-texto"
        >
          <TriangleAlert
            size={TAMANO_ICONO.control}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />
          La consulta al DNS no está configurada: puedes registrar dominios, pero no verificarlos.
        </p>
      )}
      <div className="grid grid-cols-1 items-start gap-4 @4xl:grid-cols-3">
        <div className="flex flex-col gap-4">
          {retirando ? (
            <>
              <FormularioDecision<'retirar'>
                key={retirando.id}
                titulo={`Retirar ${retirando.dominio}`}
                opciones={[
                  {
                    valor: 'retirar',
                    texto: 'Retirar el dominio',
                    ayuda:
                      retirando.estado === 'verificado' && verificados === 1
                        ? 'Es el único verificado: la recuperación del Administrador único quedará bloqueada.'
                        : 'Deja de contar como dominio de la empresa. Queda en el historial.',
                  },
                ]}
                registrar={async function (_decision, motivo) {
                  await retirarDominio(retirando.id, motivo);
                  asignarRetirandoId(null);
                }}
              />
              <button
                type="button"
                onClick={function () {
                  asignarRetirandoId(null);
                }}
                className={`${CLASES_BOTON_TEXTO} self-start`}
              >
                Cancelar
              </button>
            </>
          ) : (
            <NuevoDominio empresaId={empresa.id} />
          )}
        </div>
        <section
          aria-labelledby="titulo-dominios"
          className="flex min-w-0 flex-col gap-4 @4xl:col-span-2"
        >
          <h2 id="titulo-dominios" className="text-subtitulo font-semibold text-texto">
            Dominios e historial
          </h2>
          {verificados === 0 && (
            <p className="text-cuerpo text-texto">
              Sin un dominio verificado, la recuperación central del Administrador único está
              bloqueada.
            </p>
          )}
          {empresa.dominios.length === 0 ? (
            <EstadoVacio mensaje="Esta empresa no tiene dominios registrados." />
          ) : (
            <ul className="flex flex-col gap-4">
              {empresa.dominios.map(function (dominio) {
                return (
                  <TarjetaDominio
                    key={dominio.id}
                    dominio={dominio}
                    consultaDisponible={empresa.consultaDisponible}
                    alRetirar={function () {
                      asignarRetirandoId(dominio.id);
                    }}
                  />
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

function ConsultaDominios({ empresaId }: { empresaId: number }) {
  const consulta = useQuery({
    queryKey: clavesSoporte.dominiosEmpresa(empresaId),
    queryFn: function () {
      return obtenerDominiosEmpresa(empresaId);
    },
  });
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
  return <ContenidoDominios empresa={consulta.data} />;
}

export function PaginaDominiosEmpresa() {
  const { id } = useParams();
  const { permisos } = useOperador();
  useTituloDocumento('Dominios de la empresa');
  if (!permisos.includes(PERMISO_DOMINIOS)) {
    return <EstadoVacio mensaje="Tu cuenta de operador no tiene permiso para esta sección." />;
  }
  return (
    <>
      <Link
        to={RUTA_DOMINIOS}
        className="flex min-h-12 items-center gap-2 self-start text-boton text-texto-primario hover:underline"
      >
        <ArrowLeft size={TAMANO_ICONO.control} aria-hidden="true" />
        Volver a los dominios
      </Link>
      <ConsultaDominios key={id} empresaId={Number(id)} />
    </>
  );
}
