import type { DecisionAprobacion, DecisionRevision, DetalleCasoReclamo } from '@almacenity/tipos';
import { aprobarCaso, revisarCaso } from '../../api/soporte';
import { FormularioDecision, type OpcionDecision } from './FormularioDecision';

type Decision = DecisionRevision | DecisionAprobacion;

interface PropiedadesDecisionCaso {
  caso: DetalleCasoReclamo;
  tipo: 'revision' | 'aprobacion';
}

function opcionesDe({ caso, tipo }: PropiedadesDecisionCaso): OpcionDecision<Decision>[] {
  const impedida = caso.impedimento !== null;
  if (tipo === 'aprobacion') {
    return [
      {
        valor: 'aprobada',
        texto: 'Aprobar la vinculación',
        ayuda: 'El perfil y sus pedidos pasan a la cuenta que reclama.',
        deshabilitada: impedida,
      },
      {
        valor: 'rechazada',
        texto: 'Rechazar',
        ayuda: 'No cambia ningún vínculo y el caso vuelve a revisión.',
      },
    ];
  }
  return [
    {
      valor: 'vincular',
      texto: 'Vincular el perfil',
      ayuda: caso.historialesDistintos
        ? 'Hay historiales distintos: otra persona debe aprobarlo antes de que cambie algo.'
        : 'No junta historiales distintos: se vincula al registrar la decisión.',
      deshabilitada: impedida,
    },
    {
      valor: 'no_resuelto',
      texto: 'Cerrar sin resolver',
      ayuda: 'Los perfiles siguen separados.',
    },
  ];
}

export function DecisionCaso({ caso, tipo }: PropiedadesDecisionCaso) {
  return (
    <FormularioDecision<Decision>
      titulo={tipo === 'revision' ? 'Registrar la revisión' : 'Segunda aprobación'}
      opciones={opcionesDe({ caso, tipo })}
      registrar={function (decision, motivo) {
        if (tipo === 'revision') {
          return revisarCaso(caso.id, {
            decision: decision === 'vincular' ? 'vincular' : 'no_resuelto',
            motivo,
            evidenciaId: caso.evidencia?.id ?? null,
          });
        }
        return aprobarCaso(caso.id, {
          revisionId: caso.revisionPorAprobar?.id ?? 0,
          decision: decision === 'aprobada' ? 'aprobada' : 'rechazada',
          motivo,
        });
      }}
    />
  );
}
