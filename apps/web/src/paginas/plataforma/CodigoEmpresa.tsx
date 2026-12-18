import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { asignarCodigoEmpresa, clavesEmpresas } from '../../api/empresasPlataforma';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';
import { CLASES_TARJETA } from './textos';

export function CodigoEmpresa({ empresaId }: { empresaId: number }) {
  const clienteConsultas = useQueryClient();
  const [codigo, asignarCodigo] = useState('');
  const asignacion = useMutation({
    mutationFn: function () {
      return asignarCodigoEmpresa(empresaId, codigo.trim());
    },
    onSuccess: function () {
      return clienteConsultas.invalidateQueries({ queryKey: clavesEmpresas.todas });
    },
  });

  return (
    <section aria-labelledby="titulo-codigo" className={CLASES_TARJETA}>
      <h2 id="titulo-codigo" className="text-subtitulo font-semibold text-texto">
        Asignar el código de empresa
      </h2>
      <p className="text-cuerpo text-texto">
        El personal lo escribe para entrar. Una vez asignado no se puede cambiar.
      </p>
      <form
        className="flex flex-col gap-4"
        onSubmit={function (evento: FormEvent<HTMLFormElement>) {
          evento.preventDefault();
          asignacion.mutate();
        }}
      >
        <CampoTexto
          id="codigo-empresa"
          etiqueta="Código de empresa"
          ayuda="De 3 a 40 caracteres: minúsculas, números y guiones."
          required
          minLength={3}
          maxLength={40}
          autoCapitalize="none"
          spellCheck={false}
          value={codigo}
          onChange={function (evento) {
            asignarCodigo(evento.target.value);
          }}
        />
        <ErroresApi error={asignacion.error} />
        <button
          type="submit"
          disabled={codigo.trim() === '' || asignacion.isPending}
          className={CLASES_BOTON_PRINCIPAL}
        >
          {asignacion.isPending ? 'Asignando…' : 'Asignar código'}
        </button>
      </form>
    </section>
  );
}
