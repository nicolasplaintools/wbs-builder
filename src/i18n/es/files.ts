// Spanish: the sample project, and why a file, an outline or an edit is refused.
import type * as En from '../en/files.js';

export const SAMPLE = `Renovación del sitio web
  Descubrimiento
    Investigación de usuarios
      - Entrevistar a los interesados | 4 días-persona
      - Analizar el tráfico actual | 2 días-persona
    Requisitos
      - Redactar el documento de requisitos | 5 días-persona
      - Revisar con el cliente | 1 día-persona
  Diseño
    Diseño visual
      - Diseñar la página de inicio | 3 días-persona
      - Diseñar la plantilla de artículo | 4 días-persona
      - Diseñar la guía de estilo | 3 días-persona
    Prototipo
  Construcción
    Front end
      - Implementar las plantillas | 12 días-persona
      - Crear la biblioteca de componentes | 8 días-persona
      - Correcciones de accesibilidad
    Back end
      - Diseñar la API | 3 días-persona
      - Construir la API | 10 días-persona
    Migración de contenidos
      - Exportar los artículos antiguos | 2 días-persona
      - Importar en el sistema nuevo | 4 días-persona
  Lanzamiento
    Pruebas
      - Escribir el plan de pruebas | 2 días-persona
      - Ejecutar los ciclos de pruebas | 6 días-persona
    Puesta en producción
    Formación`;

export const effort: typeof En.effort = {
  notNumber: 'Escribe un número sencillo, como 3 o 2,5.',
  decimals: 'Usa como máximo dos decimales.',
  negative: 'Escribe 0 o más.',
  tooLarge: (max) => `Escribe como máximo ${max.toLocaleString('es')}.`,
};

export const edit: typeof En.edit = {
  workPackageTakesNoPackages: 'Un paquete de trabajo contiene actividades, así que no admite paquetes hijos.',
  activitiesOnlyOnPackages: 'Las actividades solo van en paquetes de trabajo o de planificación.',
  rootCannotMove: 'La raíz del proyecto no se puede mover.',
  ontoActivity: 'No se puede soltar nada sobre una actividad.',
  intoItself: 'Un nodo no puede moverse dentro de su propia rama.',
  rating: (field, min, max) =>
    `${field === 'probability' ? 'La probabilidad' : 'El impacto'} debe ser un número entero de ${min} a ${max}.`,
  riskTitle: 'Un riesgo necesita un título.',
  riskStatus: 'Estado de riesgo desconocido.',
  riskFields: 'Un riesgo necesita un título, una probabilidad y un impacto.',
  memberName: 'Un miembro del equipo necesita un nombre.',
  hours: 'Las horas por día deben ser un número mayor que 0 y de 24 como máximo.',
  unit: 'Unidad desconocida.',
  nameRequired: 'Hace falta un nombre.',
  noActivitiesHere: 'Este nodo no admite actividades.',
  badEffort: 'Esfuerzo no válido.',
  nothingToMark: 'No hay actividades que marcar como terminadas.',
  roughNotHere: 'Solo un paquete sin actividades ni paquetes hijos admite una estimación aproximada.',
  rootCannotGo: 'La raíz del proyecto no se puede eliminar.',
  noPackagesHere: 'Este nodo no admite paquetes hijos.',
  effortOnActivities: 'Solo las actividades llevan esfuerzo.',
  progressOnActivities: 'Solo las actividades llevan avance.',
};

export const outline: typeof En.outline = {
  mixedIndent: 'Mezcla tabuladores y espacios en la sangría.',
  oddIndent: 'La sangría debe ser un múltiplo de 2 espacios (o usa tabuladores).',
  effortFormat: 'El esfuerzo debe escribirse como «| 3 días-persona» o «| 12 horas-persona».',
  emptyName: 'El nombre está vacío.',
  empty: 'El esquema está vacío.',
  roughWithChildren: 'Solo un paquete sin nada debajo admite una estimación aproximada; este contiene '
    + 'otras líneas. Empieza la línea de una actividad con "- " para darle esfuerzo.',
  firstLine: 'La primera línea debe ser el nombre del proyecto, sin sangría.',
  rootEffort: 'El proyecto en sí no lleva esfuerzo.',
  oneRoot: 'Solo se permite una raíz de proyecto; añade sangría a esta línea.',
  tooDeep: 'Tiene más de un nivel de sangría por encima de la línea anterior.',
  activityChildren: 'Una actividad no puede tener hijos.',
  activityUnderRoot: 'Las actividades no pueden colgar directamente del proyecto.',
  holdsPackages: (name) => `"${name}" ya contiene paquetes hijos, así que no admite actividades.`,
  holdsActivities: (name) => `"${name}" ya contiene actividades, así que no admite paquetes hijos.`,
  line: (n, message) => `Línea ${n}: ${message}`,
  more: (n) => `…y ${n} más`,
};

export const file: typeof En.file = {
  neither: 'Esto no es un archivo EDT ni un esquema de texto.',
  neitherNamed: (name) => `«${name}» no es un archivo EDT ni un esquema de texto.`,
  pickerOutline: 'EDT o esquema',
  pickerFile: 'Archivo EDT',
  notJson: 'Esto no es un archivo EDT: no es JSON válido.',
  newer: (version, ours) =>
    `Este archivo se creó con una versión más nueva (${version}); esta aplicación lee la versión ${ours}.`,
  badVersion: (shown, ours) => `Versión de archivo ${shown} no válida; esta aplicación lee la versión ${ours}.`,
  missing: 'ausente',
  hours: 'Horas por día no válidas.',
  unit: 'Unidad de visualización no válida.',
  noChildren: (id) => `El paquete ${id} no tiene lista de hijos.`,
  badRough: (id) => `El paquete ${id} tiene una estimación aproximada no válida.`,
  mixed: (name) => `"${name}" mezcla paquetes hijos y actividades.`,
  rootActivities: 'La raíz del proyecto no puede contener actividades.',
  notPlanning: (name) => `"${name}" tiene una estimación aproximada pero no es un paquete de planificación.`,
  notWbs: 'Esto no es un archivo EDT.',
  noProject: 'Al archivo le faltan el proyecto o los nodos.',
  noRoot: 'Falta la raíz del proyecto.',
  ignoredProgress: (ids) => `Se ignoraron valores de avance no válidos en ${ids.join(', ')}.`,
  nodeNoId: 'Un nodo no tiene identificador.',
  nodeNoName: (id) => `El nodo ${id} no tiene nombre.`,
  unknownResponsible: (id) => `El nodo ${id} está asignado a alguien que no está en el equipo.`,
  badId: (id) => `El identificador de nodo ${id} no está permitido.`,
  duplicateNode: (id) => `Identificador de nodo repetido: ${id}.`,
  unknownType: (id) => `El nodo ${id} tiene un tipo desconocido.`,
  badEffort: (id) => `La actividad ${id} tiene un esfuerzo no válido.`,
  orphans: 'El archivo contiene nodos que no forman parte del árbol.',
  repeated: (id) => `El nodo ${id} aparece más de una vez en el árbol.`,
  missingChild: (id, child) => `El nodo ${id} incluye un hijo que no existe: ${child}.`,
  riskNoId: 'Un riesgo no tiene identificador.',
  duplicateRisk: (id) => `Identificador de riesgo repetido: ${id}.`,
  riskOwner: (id) => `El riesgo ${id} tiene un responsable que no está en el equipo.`,
  riskNode: (id) => `El riesgo ${id} pertenece a un nodo que no existe.`,
  riskRating: (id) => `El riesgo ${id} tiene una probabilidad o un impacto no válidos.`,
  riskStatus: (id) => `El riesgo ${id} tiene un estado desconocido.`,
  riskNoTitle: (id) => `El riesgo ${id} no tiene título.`,
  risksNotList: 'Los riesgos del archivo no son una lista.',
  memberNoId: 'Un miembro del equipo no tiene identificador.',
  duplicateMember: (id) => `Identificador de miembro repetido: ${id}.`,
  memberNoName: (id) => `El miembro ${id} no tiene nombre.`,
  teamNotList: 'El equipo del archivo no es una lista.',
};
