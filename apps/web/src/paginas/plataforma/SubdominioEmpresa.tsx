import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { EmpresaPlataforma } from '@almacenity/tipos';
import { cambiarSubdominioEmpresa, clavesEmpresas } from '../../api/empresasPlataforma';
import { AvisoExito } from '../../componentes/AvisoExito';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_SECUNDARIO } from '../../componentes/formulario/estilos';
import { CLASES_TARJETA } from './textos';

export function SubdominioEmpresa({ empresa }: { empresa: EmpresaPlataforma }) {
  const clienteConsultas = useQueryClient();
  const [subdominio, asignarSubdominio] = useState('');
  const cambio = useMutation({
    mutationFn: function () {
      return cambiarSubdominioEmpresa(empresa.id, subdominio.trim());
    },
    onSuccess: function () {
      asignarSubdominio('');
      return clienteConsultas.invalidateQueries({ queryKey: clavesEmpresas.todas });
    },
  });

  return (
    <section aria-labelledby="titulo-subdominio" className={CLASES_TARJETA}>
      <h2 id="titulo-subdominio" className="text-subtitulo font-semibold text-texto">
        Cambiar el subdominio
      </h2>
      <p className="text-cuerpo text-texto">
        Los enlaces de la tienda con «{empresa.subdominio}» dejan de funcionar al guardar el cambio.
      </p>
      {cambio.isSuccess && subdominio === '' && (
        <AvisoExito
          mensaje={
            cambio.data.cambiado
              ? `El subdominio ahora es ${cambio.data.subdominio}.`
              : 'La empresa ya usaba ese subdominio.'
          }
        />
      )}
      <form
        className="flex flex-col gap-4"
        onSubmit={function (evento: FormEvent<HTMLFormElement>) {
          evento.preventDefault();
          cambio.mutate();
        }}
      >
        <CampoTexto
          id="nuevo-subdominio"
          etiqueta="Subdominio nuevo"
          ayuda="Minúsculas, números y guiones."
          required
          maxLength={63}
          autoCapitalize="none"
          spellCheck={false}
          value={subdominio}
          onChange={function (evento) {
            asignarSubdominio(evento.target.value);
          }}
        />
        <ErroresApi error={cambio.error} />
        <button
          type="submit"
          disabled={subdominio.trim() === '' || cambio.isPending}
          className={CLASES_BOTON_SECUNDARIO}
        >
          {cambio.isPending ? 'Guardando…' : 'Cambiar subdominio'}
        </button>
      </form>
    </section>
  );
}
