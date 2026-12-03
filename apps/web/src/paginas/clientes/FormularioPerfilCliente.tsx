import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { clienteRepetido } from '../../api/ventas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';
import { DatosCliente } from '../../componentes/pedidos/DatosCliente';

export interface DatosPerfilCliente {
  nombre: string;
  telefono: string;
  direccion: string;
}

interface PropiedadesFormularioPerfilCliente {
  inicial: DatosPerfilCliente;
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
  const repetido = clienteRepetido(error);
  const sinCambios =
    nombre === inicial.nombre && telefono === inicial.telefono && direccion === inicial.direccion;

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    alEnviar({ nombre, telefono, direccion });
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
      {repetido ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-md bg-advertencia-suave p-4 text-advertencia-texto"
        >
          <p className="font-semibold">Ya existe un cliente con ese teléfono</p>
          <div className="flex rounded-lg border border-borde bg-superficie p-4">
            <DatosCliente cliente={repetido} />
          </div>
          <Link to={`/clientes/${repetido.id}`} className="font-semibold underline">
            Ver este cliente
          </Link>
        </div>
      ) : (
        <ErroresApi error={error} />
      )}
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
