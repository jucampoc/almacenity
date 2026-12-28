import { Heading } from '@astryxdesign/core/Heading';
import type { PedidoPorEmpacar } from '@almacenity/tipos';
import { PackageCheck } from 'lucide-react';
import { DeslizarParaConfirmar } from '../../componentes/DeslizarParaConfirmar';
import {
  contarEmpacadas,
  contarUnidades,
  describirFaltantes,
  describirLineas,
  nombreLinea,
} from './colaEmpaque';

interface PropiedadesRevisionFinal {
  pedido: PedidoPorEmpacar;
  revisado: boolean;
  guardandoLineas: boolean;
  enviando: boolean;
  intentos: number;
  alCambiarRevisado: (revisado: boolean) => void;
  alConfirmar: () => void;
}

export function RevisionFinal({
  pedido,
  revisado,
  guardandoLineas,
  enviando,
  intentos,
  alCambiarRevisado,
  alConfirmar,
}: PropiedadesRevisionFinal) {
  const idTitulo = `revision-empaque-${pedido.numero}`;
  const idCasilla = `revision-confirmada-${pedido.numero}`;
  const total = pedido.lineas.length;
  const faltan = total - contarEmpacadas(pedido);

  let cuerpo;
  if (faltan > 0) {
    cuerpo = (
      <p className="text-cuerpo text-texto-suave">
        {describirFaltantes(faltan)} por empacar. Marca todas las líneas para revisar el pedido y
        cerrarlo.
      </p>
    );
  } else {
    cuerpo = (
      <>
        <p className="text-cuerpo text-texto">
          Empacaste {describirLineas(total)} con {contarUnidades(pedido.lineas)} unidades en total.
        </p>
        <ul
          aria-label={`Resumen de productos empacados del pedido #${pedido.numero}`}
          className="grid gap-x-6 gap-y-1 @xl:grid-cols-2"
        >
          {pedido.lineas.map(function (linea) {
            return (
              <li key={linea.varianteId} className="flex gap-2 py-1 text-cuerpo text-texto">
                <span className="min-w-10 shrink-0 font-semibold tabular-nums">
                  {linea.cantidad} ×
                </span>
                <span className="min-w-0 break-words">{nombreLinea(linea)}</span>
              </li>
            );
          })}
        </ul>
        <label
          htmlFor={idCasilla}
          className="flex min-h-control cursor-pointer items-center gap-3 rounded-md border border-borde-interactivo p-3 text-cuerpo text-texto has-disabled:cursor-not-allowed"
        >
          <input
            id={idCasilla}
            type="checkbox"
            checked={revisado}
            disabled={enviando}
            onChange={function (evento) {
              alCambiarRevisado(evento.target.checked);
            }}
            className="h-6 w-6 shrink-0 rounded-sm border-borde-interactivo"
          />
          Revisé que todos los productos estén completos y empacados
        </label>
        {revisado && !guardandoLineas ? (
          <div className="w-full @xl:max-w-md">
            <DeslizarParaConfirmar
              key={intentos}
              etiqueta="Desliza para marcar empacado"
              nombre={`Marcar empacado pedido #${pedido.numero}`}
              textoEnviando="Registrando empaque…"
              enviando={enviando}
              icono={PackageCheck}
              alConfirmar={alConfirmar}
            />
          </div>
        ) : (
          <p className="text-cuerpo-pequeno text-texto-suave">
            {guardandoLineas
              ? 'Espera a que se guarde el avance para cerrar el pedido.'
              : 'Confirma la revisión para habilitar el cierre del pedido.'}
          </p>
        )}
      </>
    );
  }

  return (
    <section
      aria-labelledby={idTitulo}
      className="flex flex-col gap-3 rounded-lg border border-borde bg-fondo p-4"
    >
      <Heading level={3} id={idTitulo} className="text-cuerpo-destacado font-semibold">
        Revisión final
      </Heading>
      {cuerpo}
    </section>
  );
}
