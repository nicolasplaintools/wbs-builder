// Japanese: words used in more than one place (units, statuses, kinds) and the figures made from them.
import type { common as En, defaults as EnDefaults, figures as EnFigures } from '../en/common.js';

const UNIT = { pd: '人日', ph: '人時' };

export const common: typeof En = {
  decimal: '.',
  unitName: (unit) => UNIT[unit],
  unitShort: UNIT,
  amount: (shown, _value, unit) => `${shown}${UNIT[unit]}`,
  list: (items) => items.join('、'),
  apply: '適用',
  save: '保存',
  cancel: 'キャンセル',
  close: '閉じる',
  delete: '削除',
  edit: '編集',
  undo: '元に戻す',
  dismiss: '閉じる',
  plan: '計画',
  progress: '進捗',
  name: '名前',
  nobody: '未割り当て',
  responsible: '担当者',
  risks: 'リスク',
  team: 'チーム',
  riskStatus: { open: '未対応', mitigated: '軽減済み', closed: '終了' },
  riskLevel: { low: '低', medium: '中', high: '高' },
  progressStatus: {
    notStarted: '未着手', inProgress: '進行中', done: '完了', needsEstimate: '残りの見積もりが必要',
  },
  kind: {
    project: 'プロジェクト', summary: 'サマリーパッケージ', workPackage: 'ワークパッケージ',
    planningPackage: '計画パッケージ', activity: 'アクティビティ',
  },
};

export const figures: typeof EnFigures = {
  rough: (total) => `概算 ${total}`,
  overPlan: (token) => `計画より ${token} 超過`,
  underPlan: (token) => `計画より ${token} 削減`,
  forecast: (figure, unit) => `見込み ${figure} ${unit}`,
  noActivities: 'アクティビティはまだありません',
  noActivitiesTitle: 'アクティビティはまだありません',
  project: (percent) => `全体 ${percent}%`,
  spoken: (actual, forecast, percent) => `${forecast}中 ${actual}、${percent}パーセント`,
  spokenOver: (amount) => `計画より${amount}超過`,
  spokenUnder: (amount) => `計画より${amount}削減`,
  someNeedEstimate: '一部の作業は残りの見積もりが必要',
};

export const defaults: typeof EnDefaults = {
  element: '新しいパッケージ',
  activity: '新しいアクティビティ',
  project: 'プロジェクト',
};
