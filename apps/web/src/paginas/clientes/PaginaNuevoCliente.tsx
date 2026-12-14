import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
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
        <h1 className="text-titulo font-bold text-texto">Nuevo cliente</h1>
        <Link to="/clientes" className="text-cuerpo-pequeno font-medium text-texto underline">
          Volver
        </Link>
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
