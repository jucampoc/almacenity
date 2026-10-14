import type { ClienteResumen } from '@almacenity/tipos';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { clavesVentas, clienteRepetido, crearCliente, listarClientes } from '../../../api/ventas';
import { CampoTexto } from '../../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../../componentes/iconos';
import { DatosCliente } from '../../../componentes/pedidos/DatosCliente';
import { useValorDiferido } from '../../../utilidades/useValorDiferido';
import { ESPERA_BUSQUEDA_MS } from '../../../pedidos/lineasPedido';

const CLASES_TARJETA =
  'flex min-h-12 w-full items-center gap-3 rounded-lg border border-borde bg-superficie p-4';

interface PropiedadesPasoCliente {
  cliente: ClienteResumen | null;
  alElegir: (cliente: ClienteResumen | null) => void;
}

function FormularioCliente({ alElegir }: { alElegir: (cliente: ClienteResumen) => void }) {
  const clienteConsultas = useQueryClient();
  const [nombre, asignarNombre] = useState('');
  const [telefono, asignarTelefono] = useState('');
  const [direccion, asignarDireccion] = useState('');
  const [guardando, asignarGuardando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);
  const [repetido, asignarRepetido] = useState<ClienteResumen | null>(null);

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarGuardando(true);
    asignarError(null);
    asignarRepetido(null);
    try {
      const creado = await crearCliente({ nombre, telefono, direccion });
      void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.clientes });
      alElegir(creado);
    } catch (motivo) {
      const existente = clienteRepetido(motivo);
      if (existente) {
        asignarRepetido(existente);
      } else {
        asignarError(motivo);
      }
      asignarGuardando(false);
    }
  }

  return (
    <form
      aria-label="Registrar cliente nuevo"
      onSubmit={guardar}
      className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
    >
      <CampoTexto
        id="cliente-nombre"
        etiqueta="Nombre"
        autoComplete="off"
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
        value={telefono}
        onChange={function (evento) {
          asignarTelefono(evento.target.value);
        }}
      />
      <CampoTexto
        id="cliente-direccion"
        etiqueta="Dirección"
        autoComplete="off"
        maxLength={200}
        value={direccion}
        onChange={function (evento) {
          asignarDireccion(evento.target.value);
        }}
      />
      <ErroresApi error={error} />
      {repetido && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-md bg-advertencia-suave p-4 text-advertencia-texto"
        >
          <p className="font-semibold">Ya existe un cliente con ese teléfono</p>
          <div className={CLASES_TARJETA}>
            <DatosCliente cliente={repetido} />
          </div>
          <button
            type="button"
            onClick={function () {
              alElegir(repetido);
            }}
            className={`${CLASES_BOTON_PRINCIPAL} self-start`}
          >
            Usar este cliente
          </button>
        </div>
      )}
      <button type="submit" disabled={guardando} className={`${CLASES_BOTON_PRINCIPAL} self-start`}>
        {guardando ? 'Guardando…' : 'Guardar cliente'}
      </button>
    </form>
  );
}

export function PasoCliente({ cliente, alElegir }: PropiedadesPasoCliente) {
  const [texto, asignarTexto] = useState('');
  const [registrando, asignarRegistrando] = useState(false);
  const busqueda = useValorDiferido(texto.trim(), ESPERA_BUSQUEDA_MS);

  const consulta = useQuery({
    queryKey: clavesVentas.listaClientes({ busqueda }),
    queryFn: function () {
      return listarClientes({ busqueda, porPagina: 10 });
    },
    enabled: busqueda !== '' && cliente === null,
  });

  function elegir(elegido: ClienteResumen) {
    asignarTexto('');
    asignarRegistrando(false);
    alElegir(elegido);
  }

  let resultados = null;
  if (busqueda !== '') {
    if (consulta.isPending) {
      resultados = (
        <p role="status" className="text-cuerpo-pequeno text-texto-suave">
          Buscando…
        </p>
      );
    } else if (consulta.isError) {
      resultados = <ErroresApi error={consulta.error} />;
    } else if (consulta.data.clientes.length === 0) {
      resultados = (
        <p className="text-cuerpo-pequeno text-texto-suave">
          No encontramos clientes con esa búsqueda
        </p>
      );
    } else {
      resultados = (
        <ul aria-label="Clientes encontrados" className="flex flex-col gap-2">
          {consulta.data.clientes.map(function (encontrado) {
            return (
              <li key={encontrado.id}>
                <button
                  type="button"
                  aria-label={`Elegir ${encontrado.nombre}`}
                  onClick={function () {
                    elegir(encontrado);
                  }}
                  className={`${CLASES_TARJETA} hover:border-borde-interactivo`}
                >
                  <DatosCliente cliente={encontrado} />
                </button>
              </li>
            );
          })}
        </ul>
      );
    }
  }

  return (
    <section aria-labelledby="paso-cliente" className="flex flex-col gap-3">
      <h2 id="paso-cliente" className="text-subtitulo font-semibold text-texto">
        1. Cliente
      </h2>
      {cliente ? (
        <div aria-label="Cliente elegido" role="group" className={CLASES_TARJETA}>
          <DatosCliente cliente={cliente} />
          <button
            type="button"
            onClick={function () {
              alElegir(null);
            }}
            className={CLASES_BOTON_SECUNDARIO}
          >
            Cambiar
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <label htmlFor="buscar-cliente" className={CLASES_ETIQUETA}>
              Buscar cliente
            </label>
            <input
              id="buscar-cliente"
              type="search"
              placeholder="Nombre o teléfono"
              autoComplete="off"
              value={texto}
              onChange={function (evento) {
                asignarTexto(evento.target.value);
              }}
              className={CLASES_CONTROL}
            />
          </div>
          {resultados}
          {registrando ? (
            <FormularioCliente alElegir={elegir} />
          ) : (
            <button
              type="button"
              onClick={function () {
                asignarRegistrando(true);
              }}
              className={`${CLASES_BOTON_SECUNDARIO} self-start`}
            >
              <Plus size={TAMANO_ICONO.control} aria-hidden="true" />
              Registrar cliente nuevo
            </button>
          )}
        </>
      )}
    </section>
  );
}
