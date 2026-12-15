import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { clavesSoporte, listarRechazos } from '../../api/soporte';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { MensajeError } from '../../componentes/MensajeError';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { formatearFechaHora } from '../../utilidades/fechas';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { CargandoSoporte } from './CargandoSoporte';

const TEXTO_OPERACION: Record<string, string> = {
  alta: 'Alta de perfil',
  edicion: 'Edición de perfil',
  reactivacion: 'Reactivación de perfil',
  compra: 'Perfil de compra',
  registro_heredado: 'Registro de cliente',
};

function TablaRechazos({ empresaId }: { empresaId: number }) {
  const [pagina, asignarPagina] = useState(1);
  const consulta = useQuery({
    queryKey: clavesSoporte.rechazos(empresaId, pagina),
    queryFn: function () {
      return listarRechazos(empresaId, pagina);
    },
  });
  if (consulta.isPending) {
    return <CargandoSoporte />;
  }
  if (consulta.isError) {
    return (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  }
  if (consulta.data.rechazos.length === 0) {
    return <EstadoVacio mensaje="Esta empresa no tiene rechazos registrados." />;
  }
  const paginas = Math.ceil(consulta.data.total / consulta.data.porPagina);
  return (
    <>
      <div className="overflow-x-auto rounded-lg border border-borde bg-superficie">
        <table className="w-full text-left text-cuerpo text-texto">
          <thead className="border-b border-borde text-cuerpo-pequeno text-texto-suave">
            <tr>
              <th scope="col" className="px-4 py-3">
                Fecha
              </th>
              <th scope="col" className="px-4 py-3">
                Operación
              </th>
              <th scope="col" className="px-4 py-3">
                Huella
              </th>
              <th scope="col" className="px-4 py-3">
                Versión de clave
              </th>
            </tr>
          </thead>
          <tbody>
            {consulta.data.rechazos.map(function (rechazo) {
              return (
                <tr key={rechazo.id} className="border-b border-borde last:border-b-0">
                  <td className="px-4 py-3 whitespace-nowrap">
                    {formatearFechaHora(rechazo.creadoEn)}
                  </td>
                  <td className="px-4 py-3">
                    {TEXTO_OPERACION[rechazo.operacion] ?? rechazo.operacion}
                  </td>
                  <td className="px-4 py-3 font-mono" translate="no">
                    {rechazo.huella ?? 'Sin huella'}
                  </td>
                  <td className="px-4 py-3">{rechazo.versionClave ?? '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {paginas > 1 && (
        <ControlesPaginacion
          etiqueta="Páginas de rechazos"
          pagina={pagina}
          total={paginas}
          alCambiar={asignarPagina}
        />
      )}
    </>
  );
}

export function PaginaRechazosTelefono() {
  useTituloDocumento('Rechazos por teléfono');
  const [texto, asignarTexto] = useState('');
  const [empresaId, asignarEmpresaId] = useState<number | null>(null);
  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-titulo font-bold text-texto">Rechazos por teléfono</h1>
        <p className="max-w-3xl text-cuerpo text-texto-suave">
          Intentos de guardar un teléfono que ya estaba en uso. La misma huella en la misma empresa
          y versión de clave indica el mismo número; el número no se guarda.
        </p>
      </header>
      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={function (evento) {
          evento.preventDefault();
          asignarEmpresaId(Number(texto));
        }}
      >
        <CampoTexto
          id="empresa-rechazos"
          etiqueta="Identificador interno de la empresa"
          inputMode="numeric"
          pattern="[1-9][0-9]*"
          required
          maxLength={9}
          value={texto}
          onChange={function (evento) {
            asignarTexto(evento.target.value);
          }}
        />
        <button type="submit" className={CLASES_BOTON_PRINCIPAL}>
          <Search size={TAMANO_ICONO.control} aria-hidden="true" />
          Consultar
        </button>
      </form>
      {empresaId !== null && <TablaRechazos key={empresaId} empresaId={empresaId} />}
    </>
  );
}
