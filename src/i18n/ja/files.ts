// Japanese: the sample project, and why a file, an outline or an edit is refused.
import type * as En from '../en/files.js';

export const SAMPLE = `ウェブサイト刷新
  調査
    ユーザー調査
      - 関係者にヒアリングする | 4人日
      - 現在のアクセスを分析する | 2人日
    要件定義
      - 要件定義書を作成する | 5人日
      - 顧客とレビューする | 1人日
  設計
    ビジュアルデザイン
      - トップページをデザインする | 3人日
      - 記事テンプレートをデザインする | 4人日
      - スタイルガイドを作成する | 3人日
    プロトタイプ
  構築
    フロントエンド
      - テンプレートを実装する | 12人日
      - コンポーネント集を構築する | 8人日
      - アクセシビリティを改善する
    バックエンド
      - APIを設計する | 3人日
      - APIを構築する | 10人日
    コンテンツ移行
      - 過去の記事をエクスポートする | 2人日
      - 新システムに取り込む | 4人日
  公開
    テスト
      - テスト計画書を作成する | 2人日
      - テストを実施する | 6人日
    本番公開
    研修`;

export const effort: typeof En.effort = {
  notNumber: '3 や 2.5 のような数値を入力してください。',
  decimals: '小数点以下は2桁までです。',
  negative: '0以上の値を入力してください。',
  tooLarge: (max) => `${max.toLocaleString('ja')}以下の値を入力してください。`,
};

export const edit: typeof En.edit = {
  workPackageTakesNoPackages: 'ワークパッケージにはアクティビティがあるため、子パッケージを追加できません。',
  activitiesOnlyOnPackages: 'アクティビティはワークパッケージか計画パッケージにのみ追加できます。',
  rootCannotMove: 'プロジェクト（最上位）は移動できません。',
  ontoActivity: 'アクティビティの上にはドロップできません。',
  intoItself: 'ノードを自身の下位には移動できません。',
  rating: (field, min, max) =>
    `${field === 'probability' ? '発生確率' : '影響度'}は${min}〜${max}の整数にしてください。`,
  riskTitle: 'リスクのタイトルを入力してください。',
  riskStatus: '不明なリスクの状況です。',
  riskFields: 'リスクにはタイトル、発生確率、影響度が必要です。',
  memberName: 'メンバーの名前を入力してください。',
  hours: '1日あたりの時間は0より大きく24以下にしてください。',
  unit: '不明な単位です。',
  nameRequired: '名前を入力してください。',
  noActivitiesHere: 'このノードにはアクティビティを追加できません。',
  badEffort: '工数が正しくありません。',
  nothingToMark: '完了にするアクティビティがありません。',
  roughNotHere: '概算見積もりを入力できるのは、アクティビティも子パッケージもないパッケージだけです。',
  rootCannotGo: 'プロジェクト（最上位）は削除できません。',
  noPackagesHere: 'このノードには子パッケージを追加できません。',
  effortOnActivities: '工数を持てるのはアクティビティだけです。',
  progressOnActivities: '進捗を持てるのはアクティビティだけです。',
};

export const outline: typeof En.outline = {
  mixedIndent: 'インデントにタブとスペースが混在しています。',
  oddIndent: 'インデントはスペース2個単位（またはタブ）にしてください。',
  effortFormat: '工数は「| 3人日」や「| 12人時」のように書いてください。',
  emptyName: '名前がありません。',
  empty: 'アウトラインが空です。',
  roughWithChildren: '概算見積もりを持てるのは下位に何もないパッケージだけですが、この行には下位の行があります。'
    + '工数を付けるには、行の先頭を「- 」にしてアクティビティにしてください。',
  firstLine: '1行目はインデントなしのプロジェクト名にしてください。',
  rootEffort: 'プロジェクト自体には工数を付けられません。',
  oneRoot: '最上位の行は1つだけです。この行をインデントしてください。',
  tooDeep: '前の行より2段階以上深くインデントされています。',
  activityChildren: 'アクティビティには下位の項目を付けられません。',
  activityUnderRoot: 'アクティビティはプロジェクトの直下に置けません。',
  holdsPackages: (name) => `「${name}」には子パッケージがあるため、アクティビティを追加できません。`,
  holdsActivities: (name) => `「${name}」にはアクティビティがあるため、子パッケージを追加できません。`,
  line: (n, message) => `${n}行目：${message}`,
  more: (n) => `…ほか${n}件`,
};

export const file: typeof En.file = {
  neither: 'WBSファイルでもテキストのアウトラインでもありません。',
  neitherNamed: (name) => `「${name}」はWBSファイルでもテキストのアウトラインでもありません。`,
  pickerOutline: 'WBSまたはアウトライン',
  pickerFile: 'WBSファイル',
  notJson: 'WBSファイルではありません（正しいJSONではありません）。',
  newer: (version, ours) => `このファイルは新しい形式（${version}）です。このアプリが読めるのは${ours}です。`,
  badVersion: (shown, ours) => `ファイルの形式番号（${shown}）が正しくありません。このアプリが読めるのは${ours}です。`,
  missing: 'なし',
  hours: '1日あたりの時間が正しくありません。',
  unit: '表示単位が正しくありません。',
  noChildren: (id) => `パッケージ ${id} に子の一覧がありません。`,
  badRough: (id) => `パッケージ ${id} の概算見積もりが正しくありません。`,
  mixed: (name) => `「${name}」に子パッケージとアクティビティが混在しています。`,
  rootActivities: 'プロジェクトの直下にアクティビティは置けません。',
  notPlanning: (name) => `「${name}」は計画パッケージではないのに概算見積もりがあります。`,
  notWbs: 'WBSファイルではありません。',
  noProject: 'ファイルにプロジェクトかノードがありません。',
  noRoot: 'プロジェクトの最上位がありません。',
  ignoredProgress: (ids) => `次の項目の正しくない進捗値は無視しました：${ids.join('、')}`,
  nodeNoId: 'IDのないノードがあります。',
  nodeNoName: (id) => `ノード ${id} に名前がありません。`,
  unknownResponsible: (id) => `ノード ${id} の担当者がチームにいません。`,
  badId: (id) => `ノードID ${id} は使えません。`,
  duplicateNode: (id) => `ノードID ${id} が重複しています。`,
  unknownType: (id) => `ノード ${id} の種類が不明です。`,
  badEffort: (id) => `アクティビティ ${id} の工数が正しくありません。`,
  orphans: 'ツリーに含まれないノードがあります。',
  repeated: (id) => `ノード ${id} がツリーに2回以上現れます。`,
  missingChild: (id, child) => `ノード ${id} の子 ${child} が存在しません。`,
  riskNoId: 'IDのないリスクがあります。',
  duplicateRisk: (id) => `リスクID ${id} が重複しています。`,
  riskOwner: (id) => `リスク ${id} の担当がチームにいません。`,
  riskNode: (id) => `リスク ${id} のノードが存在しません。`,
  riskRating: (id) => `リスク ${id} の発生確率か影響度が正しくありません。`,
  riskStatus: (id) => `リスク ${id} の状況が不明です。`,
  riskNoTitle: (id) => `リスク ${id} にタイトルがありません。`,
  risksNotList: 'ファイルのリスクが一覧形式ではありません。',
  memberNoId: 'IDのないメンバーがいます。',
  duplicateMember: (id) => `メンバーID ${id} が重複しています。`,
  memberNoName: (id) => `メンバー ${id} に名前がありません。`,
  teamNotList: 'ファイルのチームが一覧形式ではありません。',
};
