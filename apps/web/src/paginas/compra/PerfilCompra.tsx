import type { PerfilCompra } from '@almacenity/tipos';
import { TriangleAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { guardarPerfilCompra, reclamarPerfil } from '../../api/compra';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL, CLASES_BOTON_TEXTO } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';

interface PropiedadesFormularioPerfil {
  perfil: PerfilCompra | null;
  alGuardar: (perfil: PerfilCompra) => void;
  alCancelar?: () => void;
}

export function FormularioPerfilCompra({
  perfil,
  alGuardar,
  alCancelar,
}: PropiedadesFormularioPerfil) {
  const [nombre, asignarNombre] = useState(perfil?.nombre ?? '');
  const [direccion, asignarDireccion] = useState(perfil?.direccion ?? '');
  const [telefono, asignarTelefono] = useState(perfil?.telefono ?? '');
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);
  const [reclamando, asignarReclamando] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarError(null);
    asignarEnviando(true);
    try {
      const texto = telefono.trim();
      const respuesta = await guardarPerfilCompra({
        nombre: nombre.trim(),
        direccion: direccion.trim(),
        ...(texto ? { telefono: texto } : {}),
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

function ReclamoPerfil({ alCerrar }: { alCerrar: () => void }) {
  const [telefono, asignarTelefono] = useState('');
  const [confirmo, asignarConfirmo] = useState(false);
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);
  const [mensaje, asignarMensaje] = useState<string | null>(null);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarError(null);
    asignarEnviando(true);
    try {
      const respuesta = await reclamarPerfil(telefono.trim());
      asignarMensaje(respuesta.mensaje);
    } catch (motivo) {
      asignarError(motivo);
    } finally {
      asignarEnviando(false);
    }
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

  return (
    <form
      aria-labelledby="titulo-reclamo"
      className="flex flex-col gap-4 rounded-md border border-borde p-4"
      onSubmit={function (evento) {
        void enviar(evento);
      }}
    >
      <h3 id="titulo-reclamo" className="text-cuerpo-destacado font-semibold text-texto">
        Reclamar un perfil de la tienda
      </h3>
      <p className="text-cuerpo-pequeno text-texto-suave">
        No vinculamos perfiles automáticamente. La tienda revisará tu solicitud; mientras tanto, tu
        cuenta y ese perfil siguen separados.
      </p>
      <CampoTexto
        id="telefono-reclamo"
        etiqueta="Teléfono con el que la tienda te registró"
        name="telefono"
        type="tel"
        autoComplete="tel"
        required
        maxLength={20}
        value={telefono}
        onChange={function (evento) {
          asignarTelefono(evento.target.value);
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
          {enviando ? 'Enviando…' : 'Enviar solicitud'}
        </button>
        <button type="button" onClick={alCerrar} className={CLASES_BOTON_TEXTO}>
          Cancelar
        </button>
      </div>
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
