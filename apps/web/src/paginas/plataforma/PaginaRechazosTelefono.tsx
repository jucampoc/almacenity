import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
} from '@astryxdesign/core/Table';
import { Heading } from '@astryxdesign/core/Heading';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { Boton } from '../../componentes/formulario/Boton';
import { clavesSoporte, listarRechazos } from '../../api/soporte';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { MensajeError } from '../../componentes/MensajeError';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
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
        <Table hasHover>
          <TableHeader>
            <TableRow isHeaderRow>
              <TableHeaderCell scope="col">Fecha</TableHeaderCell>
              <TableHeaderCell scope="col">Operación</TableHeaderCell>
              <TableHeaderCell scope="col">Huella</TableHeaderCell>
              <TableHeaderCell scope="col">Versión de clave</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {consulta.data.rechazos.map(function (rechazo) {
              return (
                <TableRow key={rechazo.id}>
                  <TableCell className="whitespace-nowrap">
                    {formatearFechaHora(rechazo.creadoEn)}
                  </TableCell>
                  <TableCell>{TEXTO_OPERACION[rechazo.operacion] ?? rechazo.operacion}</TableCell>
                  <TableCell className="font-mono">
                    <span translate="no">{rechazo.huella ?? 'Sin huella'}</span>
                  </TableCell>
                  <TableCell>{rechazo.versionClave ?? '—'}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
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
        <Heading level={1}>Rechazos por teléfono</Heading>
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
        <Boton type="submit" variante="principal" icono={Search}>
          Consultar
        </Boton>
      </form>
      {empresaId !== null && <TablaRechazos key={empresaId} empresaId={empresaId} />}
    </>
  );
}
