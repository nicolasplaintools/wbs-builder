// Brazilian Portuguese: the print dialog and what the PDF says around the chart.
import type * as En from '../en/print.js';
import { count } from './common.js';

export const print: typeof En.print = {
  title: 'Imprimir em PDF',
  drag: 'Arraste para mover',
  group: 'Imprimir',
  whole: 'Diagrama inteiro',
  branch: 'Este ramo',
  branchNamed: (name) => `Este ramo (${name})`,
  branchPick: 'Este ramo (selecione um pacote)',
  view: 'Visão',
  content: 'Conteúdo',
  contents: { full: 'EAP, atividades e esforço', effort: 'EAP com esforço', names: 'Só nomes e códigos' },
  paper: 'Papel',
  landscape: 'Paisagem',
  portrait: 'Retrato',
  scale: 'Escala',
  fitTo: 'Ajustar a',
  sheetsWideAfter: 'folhas de largura',
  sheetsWide: 'Folhas de largura',
  fixed: 'Fixa',
  percent: 'Percentual de escala',
  overlap: 'Sobreposição',
  includeRisks: 'Incluir riscos',
  includeRisksCount: (n) => `Incluir riscos (${n})`,
  includeRisksNone: 'Incluir riscos (nenhum)',
  create: 'Criar PDF',
  createMany: (n) => `Criar PDF (${n} folhas)`,
  sheets: (n, cols, rows) => `${count(n, 'folha', 'folhas')}, ${cols} × ${rows}`,
  summary: (sheets, pt) => `${sheets} · menor texto ${pt} pt`,
  preparing: 'Preparando…',
  progress: (i, n) => `Folha ${i} de ${n}…`,
  created: (name, sheets, riskPages) => {
    const pages = riskPages ? ' e ' + count(riskPages, 'página de riscos', 'páginas de riscos') : '';
    return `${name} criado (${count(sheets, 'folha', 'folhas')}${pages}).`;
  },
  cancelled: 'Cancelado. Nenhum arquivo foi criado.',
  failed: (why) => `Não foi possível criar o PDF: ${why}`,
  fontFailed: (file, status) => `Não foi possível carregar a fonte ${file} (${status}).`,
  tooSmall: (pt, min) => `O texto seria impresso a ${pt} pt, abaixo do mínimo de ${min} pt. `,
  fitSheets: (n) => `Ajustar a ${n} folhas de largura`,
  moreSheets: 'Com mais folhas continua legível: ',
  largerPaper: 'Use um papel maior ou imprima um só ramo.',
  manySheets: (n) => `Serão criadas ${n} folhas, o que demora e gera um arquivo grande. `
    + 'Use menos folhas de largura, uma escala menor ou um só ramo; você pode cancelar durante a criação.',
  missingGlyphs: (n, names, more) =>
    `${count(n, 'nome usa', 'nomes usam')} caracteres que as fontes do PDF não têm `
    + `(${names.join(', ')}${more ? ', …' : ''}); sairiam em branco.`,
};

export const sheet: typeof En.sheet = {
  branchHeading: (branch, path) => `${branch}, em ${path.join(' › ')}`,
  label: (label, date) => `Folha ${label} · ${date}`,
  progress: 'Progresso',
  branchProgress: 'Progresso deste ramo',
  docTitle: (title, progress) => `${title} (${progress ? 'progresso da EAP' : 'EAP'})`,
  inProgress: 'em andamento',
  done: 'concluída',
  needsEstimate: 'falta estimar o restante',
  barLegend: 'barra: parte concluída (real ÷ previsão)',
  riskDate: (date) => `Riscos · ${date}`,
  register: 'Registro dos riscos',
  registerMore: 'Registro dos riscos (continuação)',
  score: 'Pont.',
  rating: 'P × I',
  risk: 'Risco',
  node: 'Nó',
  status: 'Situação',
  owner: 'Responsável',
  response: 'Resposta',
};
