// Brazilian Portuguese: the sample project, and why a file, an outline or an edit is refused.
import type * as En from '../en/files.js';

export const SAMPLE = `Reformulação do site
  Descoberta
    Pesquisa com usuários
      - Entrevistar as partes interessadas | 4 pessoas-dia
      - Analisar o tráfego atual | 2 pessoas-dia
    Requisitos
      - Redigir o documento de requisitos | 5 pessoas-dia
      - Revisar com o cliente | 1 pessoa-dia
  Design
    Design visual
      - Desenhar a página inicial | 3 pessoas-dia
      - Desenhar o modelo de artigo | 4 pessoas-dia
      - Criar o guia de estilo | 3 pessoas-dia
    Protótipo
  Construção
    Front-end
      - Implementar os modelos | 12 pessoas-dia
      - Criar a biblioteca de componentes | 8 pessoas-dia
      - Correções de acessibilidade
    Back-end
      - Projetar a API | 3 pessoas-dia
      - Construir a API | 10 pessoas-dia
    Migração de conteúdo
      - Exportar os artigos antigos | 2 pessoas-dia
      - Importar para o novo sistema | 4 pessoas-dia
  Lançamento
    Testes
      - Escrever o plano de testes | 2 pessoas-dia
      - Executar os ciclos de teste | 6 pessoas-dia
    Entrada em produção
    Treinamento`;

export const effort: typeof En.effort = {
  notNumber: 'Digite um número simples, como 3 ou 2,5.',
  decimals: 'Use no máximo duas casas decimais.',
  negative: 'Digite 0 ou mais.',
  tooLarge: (max) => `Digite no máximo ${max.toLocaleString('pt-BR')}.`,
};

export const edit: typeof En.edit = {
  workPackageTakesNoPackages: 'Um pacote de trabalho contém atividades, por isso não aceita pacotes filhos.',
  activitiesOnlyOnPackages: 'Atividades só vão em pacotes de trabalho ou de planejamento.',
  rootCannotMove: 'A raiz do projeto não pode ser movida.',
  ontoActivity: 'Nada pode ser solto sobre uma atividade.',
  intoItself: 'Um nó não pode ser movido para dentro do próprio ramo.',
  rating: (field, min, max) =>
    `${field === 'probability' ? 'A probabilidade' : 'O impacto'} deve ser um número inteiro de ${min} a ${max}.`,
  riskTitle: 'Um risco precisa de um título.',
  riskStatus: 'Situação de risco desconhecida.',
  riskFields: 'Um risco precisa de título, probabilidade e impacto.',
  memberName: 'Um membro da equipe precisa de um nome.',
  hours: 'As horas por dia devem ser um número maior que 0 e no máximo 24.',
  unit: 'Unidade desconhecida.',
  nameRequired: 'O nome é obrigatório.',
  noActivitiesHere: 'Este nó não aceita atividades.',
  badEffort: 'Esforço inválido.',
  nothingToMark: 'Não há atividades para marcar como concluídas.',
  roughNotHere: 'Só um pacote sem atividades nem pacotes filhos aceita uma estimativa aproximada.',
  rootCannotGo: 'A raiz do projeto não pode ser excluída.',
  noPackagesHere: 'Este nó não aceita pacotes filhos.',
  effortOnActivities: 'Só atividades têm esforço.',
  progressOnActivities: 'Só atividades têm progresso.',
};

export const outline: typeof En.outline = {
  mixedIndent: 'Mistura tabulações e espaços no recuo.',
  oddIndent: 'O recuo deve ser múltiplo de 2 espaços (ou use tabulações).',
  effortFormat: 'O esforço deve ser escrito como “| 3 pessoas-dia” ou “| 12 pessoas-hora”.',
  emptyName: 'O nome está vazio.',
  empty: 'O esquema está vazio.',
  roughWithChildren: 'Só um pacote sem nada abaixo aceita uma estimativa aproximada; este contém '
    + 'outras linhas. Comece a linha de uma atividade com "- " para dar esforço a ela.',
  firstLine: 'A primeira linha deve ser o nome do projeto, sem recuo.',
  rootEffort: 'O projeto em si não tem esforço.',
  oneRoot: 'Só é permitida uma raiz de projeto; recue esta linha.',
  tooDeep: 'Recuada mais de um nível além da linha acima.',
  activityChildren: 'Uma atividade não pode ter filhos.',
  activityUnderRoot: 'Atividades não podem ficar diretamente sob o projeto.',
  holdsPackages: (name) => `"${name}" já contém pacotes filhos, por isso não aceita atividades.`,
  holdsActivities: (name) => `"${name}" já contém atividades, por isso não aceita pacotes filhos.`,
  line: (n, message) => `Linha ${n}: ${message}`,
  more: (n) => `…e mais ${n}`,
};

export const file: typeof En.file = {
  neither: 'Isto não é um arquivo de EAP nem um esquema de texto.',
  neitherNamed: (name) => `“${name}” não é um arquivo de EAP nem um esquema de texto.`,
  pickerOutline: 'EAP ou esquema',
  pickerFile: 'Arquivo de EAP',
  notJson: 'Isto não é um arquivo de EAP: não é um JSON válido.',
  newer: (version, ours) =>
    `Este arquivo foi feito com uma versão mais nova (${version}); este aplicativo lê a versão ${ours}.`,
  badVersion: (shown, ours) => `Versão de arquivo ${shown} inválida; este aplicativo lê a versão ${ours}.`,
  missing: 'ausente',
  hours: 'Horas por dia inválidas.',
  unit: 'Unidade de exibição inválida.',
  noChildren: (id) => `O pacote ${id} não tem lista de filhos.`,
  badRough: (id) => `O pacote ${id} tem uma estimativa aproximada inválida.`,
  mixed: (name) => `"${name}" mistura pacotes filhos e atividades.`,
  rootActivities: 'A raiz do projeto não pode conter atividades.',
  notPlanning: (name) => `"${name}" tem uma estimativa aproximada, mas não é um pacote de planejamento.`,
  notWbs: 'Isto não é um arquivo de EAP.',
  noProject: 'Faltam o projeto ou os nós no arquivo.',
  noRoot: 'Falta a raiz do projeto.',
  ignoredProgress: (ids) => `Valores de progresso inválidos foram ignorados em ${ids.join(', ')}.`,
  nodeNoId: 'Um nó não tem identificador.',
  nodeNoName: (id) => `O nó ${id} não tem nome.`,
  unknownResponsible: (id) => `O nó ${id} está atribuído a alguém que não está na equipe.`,
  badId: (id) => `O identificador de nó ${id} não é permitido.`,
  duplicateNode: (id) => `Identificador de nó repetido: ${id}.`,
  unknownType: (id) => `O nó ${id} tem um tipo desconhecido.`,
  badEffort: (id) => `A atividade ${id} tem um esforço inválido.`,
  orphans: 'O arquivo contém nós que não fazem parte da árvore.',
  repeated: (id) => `O nó ${id} aparece mais de uma vez na árvore.`,
  missingChild: (id, child) => `O nó ${id} lista um filho que não existe: ${child}.`,
  riskNoId: 'Um risco não tem identificador.',
  duplicateRisk: (id) => `Identificador de risco repetido: ${id}.`,
  riskOwner: (id) => `O risco ${id} tem um responsável que não está na equipe.`,
  riskNode: (id) => `O risco ${id} pertence a um nó que não existe.`,
  riskRating: (id) => `O risco ${id} tem probabilidade ou impacto inválidos.`,
  riskStatus: (id) => `O risco ${id} tem uma situação desconhecida.`,
  riskNoTitle: (id) => `O risco ${id} não tem título.`,
  risksNotList: 'Os riscos do arquivo não são uma lista.',
  memberNoId: 'Um membro da equipe não tem identificador.',
  duplicateMember: (id) => `Identificador de membro repetido: ${id}.`,
  memberNoName: (id) => `O membro ${id} não tem nome.`,
  teamNotList: 'A equipe do arquivo não é uma lista.',
};
