// Brazilian Portuguese: words used in more than one place (units, statuses, kinds) and the figures made from them.
import type { common as En, defaults as EnDefaults, figures as EnFigures } from '../en/common.js';

type Unit = 'pd' | 'ph';

const UNIT_NAMES: Record<Unit, [string, string]> = {
  pd: ['pessoa-dia', 'pessoas-dia'], ph: ['pessoa-hora', 'pessoas-hora'],
};
const unitName = (unit: Unit, value: number): string => UNIT_NAMES[unit][value === 1 ? 0 : 1];
export const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export const common: typeof En = {
  decimal: ',',
  unitName,
  unitShort: { pd: 'pd', ph: 'ph' },
  amount: (shown, value, unit) => `${shown} ${unitName(unit, value)}`,
  list: (items) => items.join(', '),
  apply: 'Aplicar',
  save: 'Salvar',
  cancel: 'Cancelar',
  close: 'Fechar',
  delete: 'Excluir',
  edit: 'Editar',
  undo: 'Desfazer',
  dismiss: 'Dispensar',
  plan: 'Plano',
  progress: 'Progresso',
  name: 'Nome',
  nobody: 'Ninguém',
  responsible: 'Responsável',
  risks: 'Riscos',
  team: 'Equipe',
  riskStatus: { open: 'aberto', mitigated: 'mitigado', closed: 'encerrado' },
  riskLevel: { low: 'baixo', medium: 'médio', high: 'alto' },
  progressStatus: {
    notStarted: 'não iniciada', inProgress: 'em andamento', done: 'concluída',
    needsEstimate: 'falta estimar o restante',
  },
  kind: {
    project: 'projeto', summary: 'pacote resumo', workPackage: 'pacote de trabalho',
    planningPackage: 'pacote de planejamento', activity: 'atividade',
  },
};

export const figures: typeof EnFigures = {
  rough: (total) => `aprox. ${total}`,
  overPlan: (token) => `${token} acima do plano`,
  underPlan: (token) => `${token} abaixo do plano`,
  forecast: (figure, unit) => `Previsão ${figure} ${unit}`,
  noActivities: 'ainda sem atividades',
  noActivitiesTitle: 'Ainda sem atividades',
  project: (percent) => `Projeto ${percent}%`,
  spoken: (actual, forecast, percent) => `${actual} de ${forecast}, ${percent} por cento`,
  spokenOver: (amount) => `${amount} acima do plano`,
  spokenUnder: (amount) => `${amount} abaixo do plano`,
  someNeedEstimate: 'falta estimar o restante de parte do trabalho',
};

export const defaults: typeof EnDefaults = {
  element: 'Novo elemento',
  activity: 'Nova atividade',
  project: 'Projeto',
};
