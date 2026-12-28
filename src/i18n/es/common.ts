// Spanish: words used in more than one place (units, statuses, kinds) and the figures made from them.
import type { common as En, defaults as EnDefaults, figures as EnFigures } from '../en/common.js';

type Unit = 'pd' | 'ph';

const UNIT_NAMES: Record<Unit, [string, string]> = {
  pd: ['día-persona', 'días-persona'], ph: ['hora-persona', 'horas-persona'],
};
const unitName = (unit: Unit, value: number): string => UNIT_NAMES[unit][value === 1 ? 0 : 1];
export const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export const common: typeof En = {
  decimal: ',',
  unitName,
  unitShort: { pd: 'dp', ph: 'hp' },
  amount: (shown, value, unit) => `${shown} ${unitName(unit, value)}`,
  list: (items) => items.join(', '),
  apply: 'Aplicar',
  save: 'Guardar',
  cancel: 'Cancelar',
  close: 'Cerrar',
  delete: 'Eliminar',
  edit: 'Editar',
  undo: 'Deshacer',
  dismiss: 'Descartar',
  plan: 'Plan',
  progress: 'Avance',
  name: 'Nombre',
  nobody: 'Nadie',
  responsible: 'Responsable',
  risks: 'Riesgos',
  team: 'Equipo',
  riskStatus: { open: 'abierto', mitigated: 'mitigado', closed: 'cerrado' },
  riskLevel: { low: 'bajo', medium: 'medio', high: 'alto' },
  progressStatus: {
    notStarted: 'sin empezar', inProgress: 'en curso', done: 'terminada',
    needsEstimate: 'falta estimar lo restante',
  },
  kind: {
    project: 'proyecto', summary: 'paquete resumen', workPackage: 'paquete de trabajo',
    planningPackage: 'paquete de planificación', activity: 'actividad',
  },
};

export const figures: typeof EnFigures = {
  rough: (total) => `aprox. ${total}`,
  overPlan: (token) => `${token} sobre el plan`,
  underPlan: (token) => `${token} bajo el plan`,
  forecast: (figure, unit) => `Previsión ${figure} ${unit}`,
  noActivities: 'sin actividades todavía',
  noActivitiesTitle: 'Sin actividades todavía',
  project: (percent) => `Proyecto ${percent}%`,
  spoken: (actual, forecast, percent) => `${actual} de ${forecast}, ${percent} por ciento`,
  spokenOver: (amount) => `${amount} sobre el plan`,
  spokenUnder: (amount) => `${amount} bajo el plan`,
  someNeedEstimate: 'falta estimar lo restante de parte del trabajo',
};

export const defaults: typeof EnDefaults = {
  element: 'Nuevo elemento',
  activity: 'Nueva actividad',
  project: 'Proyecto',
};
