// Japanese: the text written into index.html.
import type { page as En } from '../en/page.js';

const button = (name: string): { title: string; label: string; text: string } =>
  ({ title: name, label: name, text: name });

export const page: typeof En = {
  history: { label: '操作履歴' },
  undo: { title: '元に戻す (Ctrl/Cmd+Z)', label: '元に戻す' },
  redo: { title: 'やり直し (Ctrl/Cmd+Shift+Z)', label: 'やり直し' },
  menu: { text: 'メニュー' },
  new: { title: '新規プロジェクト', label: '新規プロジェクト', text: '新規' },
  open: { title: 'ファイルを開く', label: 'ファイルを開く', text: '開く' },
  save: { title: 'ファイルに保存 (Ctrl/Cmd+S)', label: 'ファイルに保存', text: '保存' },
  ai: { label: 'AI' },
  aiPrompt: { title: 'WBSファイルを作成するAIツール向けの指示をコピー', label: 'AIプロンプトをコピー',
    text: 'AIプロンプト' },
  aiSchema: { title: 'WBSファイルのJSON Schemaをコピー', label: 'JSON Schemaをコピー', text: 'スキーマ' },
  zoom: { label: 'ズーム' },
  zoomOut: button('縮小'),
  zoomIn: button('拡大'),
  fit: { title: 'チャート全体をウィンドウに合わせる', label: 'チャート全体をウィンドウに合わせる', text: '全体表示' },
  levels: { label: '階層' },
  collapse: { title: '1階層たたむ', label: '1階層たたむ', text: 'たたむ' },
  expand: { title: '1階層ひらく', label: '1階層ひらく', text: 'ひらく' },
  view: { label: '表示' },
  chartView: { label: 'チャートの表示' },
  viewPlan: { title: '計画工数を表示', text: '計画' },
  viewProgress: { title: '実績と残りを表示', text: '進捗' },
  print: { title: 'PDFに印刷', label: 'PDFに印刷', text: '印刷' },
  risksToggle: { title: 'リスク一覧', label: 'リスク一覧', text: 'リスク' },
  teamToggle: { title: 'プロジェクトチーム', label: 'プロジェクトチーム', text: 'チーム' },
  settings: { title: 'プロジェクト設定', label: 'プロジェクト設定', text: '設定' },
  theme: { title: 'ライト／ダークの切り替え', label: 'ライト／ダークの切り替え', text: 'テーマ' },
  language: { title: 'Switch to English', label: 'EN: switch to English', text: 'EN' },
  otherTab: { text: '別のタブで開いています' },
  useTab: { text: 'このタブを使う' },
  main: { label: 'メイン' },
  settingsPanel: { label: 'プロジェクト設定' },
  risksPanel: { label: 'リスク一覧' },
  nodePanel: { label: 'ノード' },
  teamPanel: { label: 'プロジェクトチーム' },
};
