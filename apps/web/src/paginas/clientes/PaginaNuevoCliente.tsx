import { ArrowLeft } from 'lucide-react';
import { Heading } from '@astryxdesign/core/Heading';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { clavesVentas, crearCliente } from '../../api/ventas';
import type { EstadoConAviso } from '../../utilidades/navegacion';
import { FormularioPerfilCliente, type DatosPerfilCliente } from './FormularioPerfilCliente';

const VACIO: DatosPerfilCliente = {
  nombre: '',
  telefono: '',
  direccion: '',
  correoContacto: null,
};

export function PaginaNuevoCliente() {
  const clienteConsultas = useQueryClient();
  const navegar = useNavigate();
  const mutacion = useMutation({
    mutationFn: crearCliente,
    onSuccess: async function (creado) {
      await clienteConsultas.invalidateQueries({ queryKey: clavesVentas.clientes });
      const estado: EstadoConAviso = { aviso: `Cliente «${creado.nombre}» registrado` };
      navegar('/clientes', { state: estado });
    },
  });

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <Heading level={1}>Nuevo cliente</Heading>
        <EnlaceBoton to="/clientes" variante="texto" icono={ArrowLeft}>
          Volver
        </EnlaceBoton>
      </div>
      <FormularioPerfilCliente
        inicial={VACIO}
        titulo="Perfil del cliente"
        textoBoton="Registrar cliente"
        pendiente={mutacion.isPending}
        error={mutacion.error}
        alEnviar={function (datos) {
          const { correoContacto, ...perfil } = datos;
          mutacion.mutate(correoContacto ? { ...perfil, correoContacto } : perfil);
        }}
      />
      <p className="text-cuerpo-pequeno text-texto-suave">
        Registrar un perfil no crea una cuenta de acceso para el cliente.
      </p>
    </div>
  );
}
