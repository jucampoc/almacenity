import type { PerfilCompra, TextoPromociones } from '@almacenity/tipos';
import { TriangleAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  confirmarReclamo,
  guardarPerfilCompra,
  pedirCodigoReclamo,
  reclamarPerfil,
} from '../../api/compra';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL, CLASES_BOTON_TEXTO } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { CasillaPromociones } from './textosLegales';

interface PropiedadesFormularioPerfil {
  perfil: PerfilCompra | null;
  promociones: TextoPromociones | null;
  alGuardar: (perfil: PerfilCompra) => void;
  alVincular: () => void;
  alCancelar?: () => void;
}

export function FormularioPerfilCompra({
  perfil,
  promociones,
  alGuardar,
  alVincular,
  alCancelar,
}: PropiedadesFormularioPerfil) {
  const [nombre, asignarNombre] = useState(perfil?.nombre ?? '');
  const [direccion, asignarDireccion] = useState(perfil?.direccion ?? '');
  const [telefono, asignarTelefono] = useState(perfil?.telefono ?? '');
  const [correoContacto, asignarCorreoContacto] = useState(perfil?.correoContacto ?? '');
  const [autoriza, asignarAutoriza] = useState(false);
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);
  const [reclamando, asignarReclamando] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarError(null);
    asignarEnviando(true);
    try {
      const texto = telefono.trim();
      const correo = correoContacto.trim();
      const respuesta = await guardarPerfilCompra({
        nombre: nombre.trim(),
        direccion: direccion.trim(),
        ...(texto ? { telefono: texto } : {}),
        ...(correo !== (perfil?.correoContacto ?? '') ? { correoContacto: correo || null } : {}),
        ...(!perfil && autoriza && promociones ? { promociones: promociones.version } : {}),
      });
      if (respuesta.perfil) {
        alGuardar(respuesta.perfil);
      }
    } catch (motivo) {
      asignarError(motivo);
      asignarEnviando(false);
    }
  }

  return (
    <section aria-labelledby="titulo-perfil" className="flex flex-col gap-4">
      <h2 id="titulo-perfil" className="text-subtitulo font-semibold text-texto">
        Datos de entrega
      </h2>
      <p className="text-cuerpo-pequeno text-texto-suave">
        Necesitamos tu nombre y la dirección de entrega antes de confirmar el pedido.
      </p>
      <form
        className="flex flex-col gap-4"
        onSubmit={function (evento) {
          void enviar(evento);
        }}
      >
        <CampoTexto
          id="nombre-perfil"
          etiqueta="Nombre"
          name="nombre"
          autoComplete="name"
          required
          maxLength={100}
          value={nombre}
          onChange={function (evento) {
            asignarNombre(evento.target.value);
          }}
        />
        <CampoTexto
          id="direccion-perfil"
          etiqueta="Dirección de entrega"
          name="direccion"
          autoComplete="street-address"
          required
          maxLength={200}
          value={direccion}
          onChange={function (evento) {
            asignarDireccion(evento.target.value);
          }}
        />
        <CampoTexto
          id="telefono-perfil"
          etiqueta="Teléfono de contacto (opcional)"
          name="telefono"
          type="tel"
          autoComplete="tel"
          ayuda="Solo para coordinar la entrega. No sirve para iniciar sesión."
          maxLength={20}
          value={telefono}
          onChange={function (evento) {
            asignarTelefono(evento.target.value);
          }}
        />
        <CampoTexto
          id="correo-contacto-perfil"
          etiqueta="Correo de contacto (opcional)"
          name="correoContacto"
          type="email"
          autoComplete="off"
          ayuda="Solo para avisos de tus pedidos. No cambia el correo con el que entras."
          maxLength={254}
          value={correoContacto}
          onChange={function (evento) {
            asignarCorreoContacto(evento.target.value);
          }}
        />
        {!perfil && promociones && (
          <CasillaPromociones
            texto={promociones}
            autorizada={autoriza}
            alCambiar={asignarAutoriza}
          />
        )}
        <ErroresApi error={error} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="submit" disabled={enviando} className={CLASES_BOTON_PRINCIPAL}>
            {enviando ? 'Guardando…' : 'Guardar y continuar'}
          </button>
          {alCancelar && (
            <button type="button" onClick={alCancelar} className={CLASES_BOTON_TEXTO}>
              Cancelar
            </button>
          )}
        </div>
      </form>
      {!perfil &&
        (reclamando ? (
          <ReclamoPerfil
            alVincular={alVincular}
            alCerrar={function () {
              asignarReclamando(false);
            }}
          />
        ) : (
          <button
            type="button"
            onClick={function () {
              asignarReclamando(true);
            }}
            className={`${CLASES_BOTON_TEXTO} self-start`}
          >
            ¿La tienda ya te tenía registrado? Reclamar ese perfil
          </button>
        ))}
    </section>
  );
}

type MedioReclamo = 'correo' | 'telefono';

interface PropiedadesReclamo {
  alVincular: () => void;
  alCerrar: () => void;
}

function ReclamoPerfil({ alVincular, alCerrar }: PropiedadesReclamo) {
  const [medio, asignarMedio] = useState<MedioReclamo>('correo');
  const [contacto, asignarContacto] = useState('');
  const [confirmo, asignarConfirmo] = useState(false);
  const [codigoPedido, asignarCodigoPedido] = useState<string | null>(null);
  const [codigo, asignarCodigo] = useState('');
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);
  const [mensaje, asignarMensaje] = useState<string | null>(null);

  async function ejecutar(tarea: () => Promise<void>) {
    asignarError(null);
    asignarEnviando(true);
    try {
      await tarea();
    } catch (motivo) {
      asignarError(motivo);
    } finally {
      asignarEnviando(false);
    }
  }

  function solicitar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    void ejecutar(async function () {
      if (medio === 'telefono') {
        asignarMensaje((await reclamarPerfil(contacto.trim())).mensaje);
        return;
      }
      asignarCodigoPedido((await pedirCodigoReclamo(contacto.trim())).mensaje);
    });
  }

  function confirmar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    void ejecutar(async function () {
      try {
        const resultado = await confirmarReclamo(contacto.trim(), codigo);
        if (resultado.vinculado) {
          alVincular();
          return;
        }
        asignarMensaje(resultado.mensaje);
      } finally {
        asignarCodigo('');
      }
    });
  }

  if (mensaje) {
    return (
      <div className="flex flex-col gap-3 rounded-md bg-informacion-suave px-4 py-3 text-cuerpo text-informacion-texto">
        <p role="status">{mensaje}</p>
        <p className="text-cuerpo-pequeno">
          Para comprar ahora, completa tus datos de entrega arriba.
        </p>
        <button type="button" onClick={alCerrar} className={`${CLASES_BOTON_TEXTO} self-start`}>
          Entendido
        </button>
      </div>
    );
  }

  if (codigoPedido) {
    return (
      <form
        aria-labelledby="titulo-reclamo"
        className="flex flex-col gap-4 rounded-md border border-borde p-4"
        onSubmit={confirmar}
      >
        <h3 id="titulo-reclamo" className="text-cuerpo-destacado font-semibold text-texto">
          Confirma que el perfil es tuyo
        </h3>
        <p role="status" className="text-cuerpo text-texto">
          {codigoPedido}
        </p>
        <CampoTexto
          id="codigo-reclamo"
          etiqueta="Código del correo de contacto"
          name="codigo"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          required
          maxLength={6}
          value={codigo}
          onChange={function (evento) {
            asignarCodigo(evento.target.value.replace(/\D/g, ''));
          }}
        />
        <ErroresApi error={error} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="submit"
            disabled={enviando || codigo.length !== 6}
            className={CLASES_BOTON_PRINCIPAL}
          >
            {enviando ? 'Confirmando…' : 'Vincular el perfil a mi cuenta'}
          </button>
          <button
            type="button"
            onClick={function () {
              asignarCodigoPedido(null);
              asignarError(null);
            }}
            className={CLASES_BOTON_TEXTO}
          >
            Volver
          </button>
        </div>
      </form>
    );
  }

  const porCorreo = medio === 'correo';
  return (
    <form
      aria-labelledby="titulo-reclamo"
      className="flex flex-col gap-4 rounded-md border border-borde p-4"
      onSubmit={solicitar}
    >
      <h3 id="titulo-reclamo" className="text-cuerpo-destacado font-semibold text-texto">
        Reclamar un perfil de la tienda
      </h3>
      <p className="text-cuerpo-pequeno text-texto-suave">
        {porCorreo
          ? 'Si la tienda guardó un correo de contacto en tu perfil, te enviaremos allí un código para comprobar que es tuyo.'
          : 'Un teléfono no permite comprobar que el perfil es tuyo: registraremos tu solicitud y el perfil seguirá separado de tu cuenta.'}
      </p>
      <CampoTexto
        key={medio}
        id="contacto-reclamo"
        etiqueta={
          porCorreo
            ? 'Correo con el que la tienda te registró'
            : 'Teléfono con el que la tienda te registró'
        }
        name={medio}
        type={porCorreo ? 'email' : 'tel'}
        autoComplete={porCorreo ? 'email' : 'tel'}
        required
        maxLength={porCorreo ? 254 : 20}
        value={contacto}
        onChange={function (evento) {
          asignarContacto(evento.target.value);
        }}
      />
      <label className="flex min-h-12 items-center gap-2 text-cuerpo text-texto">
        <input
          type="checkbox"
          name="confirmo"
          required
          checked={confirmo}
          onChange={function (evento) {
            asignarConfirmo(evento.target.checked);
          }}
          className="h-5 w-5 rounded-sm border-borde-interactivo"
        />
        Confirmo que ese perfil es mío y pido vincularlo a esta cuenta
      </label>
      <ErroresApi error={error} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={enviando || !confirmo} className={CLASES_BOTON_PRINCIPAL}>
          {enviando ? 'Enviando…' : porCorreo ? 'Enviar código' : 'Enviar solicitud'}
        </button>
        <button type="button" onClick={alCerrar} className={CLASES_BOTON_TEXTO}>
          Cancelar
        </button>
      </div>
      <button
        type="button"
        onClick={function () {
          asignarMedio(porCorreo ? 'telefono' : 'correo');
          asignarContacto('');
          asignarError(null);
        }}
        className={`${CLASES_BOTON_TEXTO} self-start`}
      >
        {porCorreo ? 'La tienda solo tiene mi teléfono' : 'La tienda tiene mi correo'}
      </button>
    </form>
  );
}

export function AvisoPerfilInactivo() {
  return (
    <div
      role="alert"
      className="flex gap-2 rounded-md bg-advertencia-suave px-4 py-3 text-cuerpo text-advertencia-texto"
    >
      <TriangleAlert size={TAMANO_ICONO.control} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="flex flex-col gap-2">
        <p className="font-semibold">Tu perfil de cliente en esta tienda está inactivo</p>
        <p>No puede hacer pedidos nuevos. Tus pedidos anteriores siguen disponibles.</p>
        <Link to="/mis-pedidos" className="font-semibold underline">
          Ver mis pedidos
        </Link>
      </div>
    </div>
  );
}
