import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { LONGITUD_NOMBRE_EMPRESA } from '@almacenity/tipos';
import { clavesEmpresas, crearEmpresa } from '../../api/empresasPlataforma';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL, CLASES_BOTON_TEXTO } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { SinPermisoEmpresas } from './SinPermisoEmpresas';
import { CLASES_TARJETA, PERMISO_EMPRESAS_CREAR, RUTA_EMPRESAS } from './textos';
import { useOperador } from './useOperador';

export function PaginaNuevaEmpresa() {
  useTituloDocumento('Nueva empresa');
  const { permisos } = useOperador();
  const navegar = useNavigate();
  const clienteConsultas = useQueryClient();
  const [nombre, asignarNombre] = useState('');
  const [identificador, asignarIdentificador] = useState('');
  const [subdominio, asignarSubdominio] = useState('');
  const creacion = useMutation({
    mutationFn: function () {
      return crearEmpresa({
        nombre: nombre.trim(),
        identificador: identificador.trim(),
        ...(subdominio.trim() ? { subdominio: subdominio.trim() } : {}),
      });
    },
    onSuccess: async function (empresa) {
      await clienteConsultas.invalidateQueries({ queryKey: clavesEmpresas.todas });
      await navegar(`${RUTA_EMPRESAS}/${empresa.id}`);
    },
  });

  if (!permisos.includes(PERMISO_EMPRESAS_CREAR)) {
    return <SinPermisoEmpresas />;
  }

  return (
    <>
      <Link to={RUTA_EMPRESAS} className={`${CLASES_BOTON_TEXTO} min-h-12 self-start`}>
        <ArrowLeft size={TAMANO_ICONO.control} aria-hidden="true" />
        Volver a las empresas
      </Link>
      <h1 className="text-titulo font-bold text-texto">Nueva empresa</h1>
      <form
        className={`${CLASES_TARJETA} max-w-2xl`}
        onSubmit={function (evento: FormEvent<HTMLFormElement>) {
          evento.preventDefault();
          creacion.mutate();
        }}
      >
        <CampoTexto
          id="nombre-empresa"
          etiqueta="Nombre"
          required
          maxLength={LONGITUD_NOMBRE_EMPRESA}
          value={nombre}
          onChange={function (evento) {
            asignarNombre(evento.target.value);
          }}
        />
        <CampoTexto
          id="identificador-empresa"
          etiqueta="Identificador"
          ayuda="Uso interno. Minúsculas, números y guiones. No se puede cambiar después."
          required
          maxLength={63}
          autoCapitalize="none"
          spellCheck={false}
          value={identificador}
          onChange={function (evento) {
            asignarIdentificador(evento.target.value);
          }}
        />
        <CampoTexto
          id="subdominio-empresa"
          etiqueta="Subdominio (opcional)"
          ayuda="Dirección de la tienda. Si lo dejas vacío, se usa el identificador. Si sirve como código de empresa, también queda como su código, que no se puede cambiar."
          maxLength={63}
          autoCapitalize="none"
          spellCheck={false}
          value={subdominio}
          onChange={function (evento) {
            asignarSubdominio(evento.target.value);
          }}
        />
        <ErroresApi error={creacion.error} />
        <button type="submit" disabled={creacion.isPending} className={CLASES_BOTON_PRINCIPAL}>
          {creacion.isPending ? 'Creando…' : 'Crear empresa'}
        </button>
      </form>
    </>
  );
}
