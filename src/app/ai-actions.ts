// The two buttons that copy what an AI tool needs to write a WBS file: the prompt fragment and the JSON Schema.
import { aiPrompt, schemaText } from '../files/ai/ai-prompt.js';
import type { Bar } from '../ui/bar.js';
import { byId as $, type DomId } from '../ui/dom.js';

async function copy(bar: Bar, text: string, what: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    bar.flash(`${what} copied to the clipboard.`);
  }
  catch {
    bar.message(`Could not copy ${what.toLowerCase()}: the browser refused clipboard access.`, true);
  }
}

export function installAiActions(bar: Bar): void {
  const buttons: [DomId, () => string, string][] = [
    ['ai-prompt', aiPrompt, 'AI prompt'],
    ['ai-schema', schemaText, 'JSON Schema'],
  ];
  for (const [id, text, what] of buttons) {
    $(id).addEventListener('click', () => void copy(bar, text(), what));
  }
}
