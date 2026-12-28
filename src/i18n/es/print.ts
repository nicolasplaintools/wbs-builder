// Spanish: the print dialog and what the PDF says around the chart.
import type * as En from '../en/print.js';
import { count } from './common.js';

export const print: typeof En.print = {
  title: 'Imprimir en PDF',
  drag: 'Arrastra para mover',
  group: 'Imprimir',
  whole: 'Diagrama completo',
  branch: 'Esta rama',
  branchNamed: (name) => `Esta rama (${name})`,
  branchPick: 'Esta rama (selecciona un paquete)',
  view: 'Vista',
  content: 'Contenido',
  contents: { full: 'EDT, actividades y esfuerzo', effort: 'EDT con esfuerzo', names: 'Solo nombres y códigos' },
  paper: 'Papel',
  landscape: 'Horizontal',
  portrait: 'Vertical',
  scale: 'Escala',
  fitTo: 'Ajustar a',
  sheetsWideAfter: 'hojas de ancho',
  sheetsWide: 'Hojas de ancho',
  fixed: 'Fija',
  percent: 'Porcentaje de escala',
  overlap: 'Solape',
  includeRisks: 'Incluir riesgos',
  includeRisksCount: (n) => `Incluir riesgos (${n})`,
  includeRisksNone: 'Incluir riesgos (no hay)',
  create: 'Crear PDF',
  createMany: (n) => `Crear PDF (${n} hojas)`,
  sheets: (n, cols, rows) => `${count(n, 'hoja', 'hojas')}, ${cols} × ${rows}`,
  summary: (sheets, pt) => `${sheets} · texto más pequeño ${pt} pt`,
  preparing: 'Preparando…',
  progress: (i, n) => `Hoja ${i} de ${n}…`,
  created: (name, sheets, riskPages) => {
    const pages = riskPages ? ' y ' + count(riskPages, 'página de riesgos', 'páginas de riesgos') : '';
    return `Se creó ${name} (${count(sheets, 'hoja', 'hojas')}${pages}).`;
  },
  cancelled: 'Cancelado. No se creó ningún archivo.',
  failed: (why) => `No se pudo crear el PDF: ${why}`,
  fontFailed: (file, status) => `No se pudo cargar la fuente ${file} (${status}).`,
  tooSmall: (pt, min) => `El texto se imprimiría a ${pt} pt, por debajo del mínimo de ${min} pt. `,
  fitSheets: (n) => `Ajustar a ${n} hojas de ancho`,
  moreSheets: 'Con más hojas se sigue leyendo: ',
  largerPaper: 'Usa un papel más grande o imprime una sola rama.',
  manySheets: (n) => `Se crearán ${n} hojas, lo que tarda y genera un archivo grande. `
    + 'Usa menos hojas de ancho, una escala menor o una sola rama; puedes cancelar mientras se genera.',
  missingGlyphs: (n, names, more) =>
    `${count(n, 'nombre usa', 'nombres usan')} caracteres que las fuentes del PDF no tienen `
    + `(${names.join(', ')}${more ? ', …' : ''}); saldrían en blanco.`,
};

export const sheet: typeof En.sheet = {
  branchHeading: (branch, path) => `${branch}, en ${path.join(' › ')}`,
  label: (label, date) => `Hoja ${label} · ${date}`,
  progress: 'Avance',
  branchProgress: 'Avance de esta rama',
  docTitle: (title, progress) => `${title} (${progress ? 'avance de la EDT' : 'EDT'})`,
  inProgress: 'en curso',
  done: 'terminada',
  needsEstimate: 'falta estimar lo restante',
  barLegend: 'barra: parte completada (real ÷ previsión)',
  riskDate: (date) => `Riesgos · ${date}`,
  register: 'Registro de riesgos',
  registerMore: 'Registro de riesgos (continuación)',
  score: 'Punt.',
  rating: 'P × I',
  risk: 'Riesgo',
  node: 'Nodo',
  status: 'Estado',
  owner: 'Responsable',
  response: 'Respuesta',
};
