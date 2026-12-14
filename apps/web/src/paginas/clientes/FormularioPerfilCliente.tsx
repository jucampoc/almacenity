import { useState, type FormEvent } from 'react';
import { AvisoExito } from '../../componentes/AvisoExito';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';

export interface DatosPerfilCliente {
  nombre: string;
  telefono: string;
  direccion: string;
  correoContacto: string | null;
}

interface PropiedadesFormularioPerfilCliente {
  inicial: DatosPerfilCliente;
  correoVerificado?: boolean;
  titulo: string;
  textoBoton: string;
  pendiente: boolean;
  error: unknown;
  exito?: string | null;
  deshabilitarSinCambios?: boolean;
  alEnviar: (datos: DatosPerfilCliente) => void;
}

export function FormularioPerfilCliente({
  inicial,
  correoVerificado,
  titulo,
  textoBoton,
  pendiente,
  error,
  exito,
  deshabilitarSinCambios,
  alEnviar,
}: PropiedadesFormularioPerfilCliente) {
  const [nombre, asignarNombre] = useState(inicial.nombre);
  const [telefono, asignarTelefono] = useState(inicial.telefono);
  const [direccion, asignarDireccion] = useState(inicial.direccion);
  const [correoContacto, asignarCorreoContacto] = useState(inicial.correoContacto ?? '');
  const correo = correoContacto.trim() || null;
  const sinCambios =
    nombre === inicial.nombre &&
    telefono === inicial.telefono &&
    direccion === inicial.direccion &&
    correo === inicial.correoContacto;

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    alEnviar({ nombre, telefono, direccion, correoContacto: correo });
  }

  return (
    <form
      onSubmit={enviar}
      className="flex flex-col gap-4 rounded-lg border border-borde bg-superficie p-4 md:p-6"
    >
      <h2 className="text-cuerpo-destacado font-semibold text-texto">{titulo}</h2>
      <CampoTexto
        id="cliente-nombre"
        etiqueta="Nombre"
        autoComplete="off"
        required
        maxLength={100}
        value={nombre}
        onChange={function (evento) {
          asignarNombre(evento.target.value);
        }}
      />
      <CampoTexto
        id="cliente-telefono"
        etiqueta="Teléfono"
        inputMode="tel"
        autoComplete="off"
        required
        value={telefono}
        onChange={function (evento) {
          asignarTelefono(evento.target.value);
        }}
      />
      <CampoTexto
        id="cliente-direccion"
        etiqueta="Dirección"
        autoComplete="off"
        required
        maxLength={200}
        value={direccion}
        onChange={function (evento) {
          asignarDireccion(evento.target.value);
        }}
      />
      <CampoTexto
        id="cliente-correo-contacto"
        etiqueta="Correo de contacto (opcional)"
        type="email"
        autoComplete="off"
        maxLength={254}
        ayuda={
          inicial.correoContacto && correo === inicial.correoContacto
            ? correoVerificado
              ? 'Verificado por el cliente.'
              : 'Sin verificar: el cliente lo confirma con un código al reclamar su perfil.'
            : 'No es su correo de acceso. El cliente podrá confirmarlo para reclamar este perfil.'
        }
        value={correoContacto}
        onChange={function (evento) {
          asignarCorreoContacto(evento.target.value);
        }}
      />
      <ErroresApi error={error} />
      {exito && sinCambios && <AvisoExito mensaje={exito} />}
      <div>
        <button
          type="submit"
          disabled={pendiente || (deshabilitarSinCambios === true && sinCambios)}
          className={CLASES_BOTON_PRINCIPAL}
        >
          {pendiente ? 'Guardando…' : textoBoton}
        </button>
      </div>
    </form>
  );
}
