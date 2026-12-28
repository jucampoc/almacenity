import { useQuery } from '@tanstack/react-query';
import { clavesEnlaces, obtenerBienvenidaPublica } from '../../api/enlaces';
import { VistaBienvenida } from '../../componentes/enlaces/VistaBienvenida';
import { IndicadorCarga } from '../../componentes/IndicadorCarga';
import { MensajeError } from '../../componentes/MensajeError';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

export function PaginaBienvenida() {
  const consulta = useQuery({
    queryKey: clavesEnlaces.bienvenidaPublica,
    queryFn: obtenerBienvenidaPublica,
  });
  useTituloDocumento(consulta.data?.nombre ?? null);

  if (consulta.isPending) {
    return <IndicadorCarga />;
  }
  if (consulta.isError) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-fondo p-4">
        <div className="w-full max-w-md">
          <MensajeError
            error={consulta.error}
            alReintentar={function () {
              void consulta.refetch();
            }}
          />
        </div>
      </main>
    );
  }
  return (
    <main>
      <VistaBienvenida pagina={consulta.data} className="min-h-dvh" />
    </main>
  );
}
