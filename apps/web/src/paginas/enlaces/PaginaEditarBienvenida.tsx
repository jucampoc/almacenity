import { Heading } from '@astryxdesign/core/Heading';
import type { PaginaBienvenidaEditable } from '@almacenity/tipos';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { clavesEnlaces, guardarBienvenida, obtenerBienvenida } from '../../api/enlaces';
import { AvisoExito } from '../../componentes/AvisoExito';
import { SeccionCuenta } from '../../componentes/cuentas/SeccionCuenta';
import {
  aSolicitud,
  aVistaPrevia,
  crearBorrador,
  type BorradorBienvenida,
} from '../../componentes/enlaces/borradorBienvenida';
import { EditorEnlacesBienvenida } from '../../componentes/enlaces/EditorEnlacesBienvenida';
import { LogoBienvenida } from '../../componentes/enlaces/LogoBienvenida';
import { VistaBienvenida } from '../../componentes/enlaces/VistaBienvenida';
import { Boton } from '../../componentes/formulario/Boton';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_CONTROL } from '../../componentes/formulario/estilos';
import { MensajeError } from '../../componentes/MensajeError';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

function EditorBienvenida({ pagina }: { pagina: PaginaBienvenidaEditable }) {
  const clienteConsultas = useQueryClient();
  const [borrador, asignarBorrador] = useState(function () {
    return crearBorrador(pagina);
  });
  const guardado = useMutation({
    mutationFn: guardarBienvenida,
    onSuccess: function (guardada) {
      clienteConsultas.setQueryData(clavesEnlaces.bienvenida, guardada);
      asignarBorrador(crearBorrador(guardada));
    },
  });

  function cambiar(cambios: Partial<BorradorBienvenida>) {
    guardado.reset();
    asignarBorrador({ ...borrador, ...cambios });
  }

  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-8 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
      <form
        className="@container flex min-w-0 flex-col gap-8"
        onSubmit={function (evento: FormEvent<HTMLFormElement>) {
          evento.preventDefault();
          guardado.mutate(aSolicitud(borrador));
        }}
      >
        <SeccionCuenta titulo="Logo" descripcion="Aparece en la parte de arriba de la página.">
          <LogoBienvenida nombre={pagina.nombre} logoUrl={pagina.logoUrl} />
        </SeccionCuenta>
        <fieldset disabled={guardado.isPending} className="flex min-w-0 flex-col gap-8">
          <SeccionCuenta
            titulo="Color"
            descripcion="Es el fondo de la página. El texto se ajusta solo para que siempre se lea."
          >
            <CampoTexto
              id="color-bienvenida"
              etiqueta="Color de la página"
              type="color"
              className={`${CLASES_CONTROL} w-24 cursor-pointer p-1`}
              value={borrador.color}
              onChange={function (evento) {
                cambiar({ color: evento.target.value });
              }}
            />
          </SeccionCuenta>
          <SeccionCuenta
            titulo="Enlaces"
            descripcion="Agrega las redes y los contactos que quieras mostrar."
          >
            <label className="flex min-h-control items-center gap-3 text-cuerpo text-texto">
              <input
                type="checkbox"
                checked={borrador.mostrarCatalogo}
                onChange={function (evento) {
                  cambiar({ mostrarCatalogo: evento.target.checked });
                }}
                className="size-5 shrink-0 accent-primario"
              />
              Mostrar el botón «Ver el catálogo»
            </label>
            <EditorEnlacesBienvenida
              enlaces={borrador.enlaces}
              alCambiar={function (enlaces) {
                cambiar({ enlaces });
              }}
            />
          </SeccionCuenta>
        </fieldset>
        <div className="flex flex-col items-start gap-4 border-t border-borde pt-6">
          <ErroresApi error={guardado.error} />
          {guardado.isSuccess && <AvisoExito mensaje="La página de bienvenida se guardó." />}
          <Boton type="submit" variante="principal" disabled={guardado.isPending}>
            {guardado.isPending ? 'Guardando…' : 'Guardar cambios'}
          </Boton>
        </div>
      </form>
      <section
        aria-labelledby="titulo-vista-previa"
        className="flex min-w-0 flex-col gap-3 @4xl:sticky @4xl:top-6"
      >
        <Heading level={2} id="titulo-vista-previa" className="text-subtitulo">
          Vista previa
        </Heading>
        <div
          inert
          aria-hidden="true"
          data-testid="vista-previa"
          className="overflow-hidden rounded-lg border border-borde"
        >
          <VistaBienvenida pagina={aVistaPrevia(pagina, borrador)} />
        </div>
      </section>
    </div>
  );
}

export function PaginaEditarBienvenida() {
  useTituloDocumento('Página de bienvenida');
  const consulta = useQuery({
    queryKey: clavesEnlaces.bienvenida,
    queryFn: obtenerBienvenida,
    refetchOnWindowFocus: false,
  });
  return (
    <div className="@container flex w-full max-w-6xl flex-col gap-8">
      <header className="flex flex-col items-start gap-3">
        <EnlaceBoton to="/enlaces" variante="texto" icono={ArrowLeft}>
          Volver a Enlaces y dominio
        </EnlaceBoton>
        <Heading level={1}>Página de bienvenida</Heading>
        <p className="text-cuerpo text-texto-suave">
          Una página pública con el logo de tu empresa, tu catálogo y tus redes.
        </p>
      </header>
      {consulta.isPending && (
        <p role="status" className="text-texto-suave">
          Cargando la página…
        </p>
      )}
      {consulta.isError && !consulta.data && (
        <MensajeError
          error={consulta.error}
          alReintentar={function () {
            void consulta.refetch();
          }}
        />
      )}
      {consulta.data && <EditorBienvenida pagina={consulta.data} />}
    </div>
  );
}
