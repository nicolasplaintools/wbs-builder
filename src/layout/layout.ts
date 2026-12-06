// layout(tree, options) -> positions. Pure: no DOM, no state; run after every change.
// WBS elements are laid out top-down by level (tidy tree); activities stack under their work package.
import { hierarchy, tree as d3tree } from 'd3-hierarchy';
import type { HierarchyPointNode } from 'd3-hierarchy';
import { element, kind, node, type ActivityNode, type ElementNode, type Kind, type Tree } from '../model/tree.js';
import { wrapText } from '../present/text.js';
import { ACT, ELEM } from '../model/vocab.js';

export interface LayoutOptions {
  elementWidth: number;
  activityWidth: number;
  hGap: number;
  vGap: number;
  activityGap: number;
  packageGap: number;
  lineHeight: number;
  charWidth: number;
  maxLines: number;
  showActivities: boolean;
  rootId: string | null;
  measureText?: ((s: string) => number) | undefined;
}

export interface Placed {
  id: string;
  kind: Kind;
  x: number;
  y: number;
  w: number;
  h: number;
  level: number | null;
  hidden: number;
  collapsible?: boolean;
  side?: 'before' | 'after'; // set by drop.ts for the gap beside a package
}
export interface Edge { from: string; to: string; points: [number, number][] }
export interface LayoutResult { nodes: Map<string, Placed>; edges: Edge[]; width: number; height: number }

export const DEFAULTS: LayoutOptions = {
  elementWidth: 180,
  activityWidth: 160,
  hGap: 24,         // horizontal gap between sibling slots
  vGap: 48,         // vertical gap between levels
  activityGap: 10,  // gap between activities
  packageGap: 20,   // gap between a work package and its first activity: room for the collapse button below it
  lineHeight: 17,
  charWidth: 6,     // average glyph width of 13 px Plex Sans Condensed, for the default measurer
  maxLines: 3,
  showActivities: true,
  rootId: null,     // lay out only this branch (used by "Print this branch")
};

// character-count estimate used when no real text measurer is given (tests, Node)
export const estimateLines = (text: string, maxChars: number, maxLines: number): number =>
  wrapText(text, maxChars, (str) => str.length, maxLines).length;

// geometry shared with the renderers
export const ELEMENT_PAD = 10;
export const ACTIVITY_BAR = 4;
export const ACTIVITY_INSET = 2 * ELEMENT_PAD + ACTIVITY_BAR; // text width = node width - inset
export const CHEVRON_HEIGHT = 14; // the collapse button hangs just below its box, clear of the progress bar
export const HEADER_HEIGHT = 15; // code + total row
// a node with a responsible has a strip under the rest: a thin line and the member's name
export const RESPONSIBLE_HEIGHT = 18;
export const nodeHeight = (lines: number, lineHeight: number, responsible = false): number =>
  8 + HEADER_HEIGHT + 2 + lines * lineHeight + 8 + (responsible ? RESPONSIBLE_HEIGHT : 0);

class Layouter {
  private readonly measureText: (s: string) => number;
  private readonly nodes = new Map<string, Placed>();
  private readonly edges: Edge[] = [];
  private pt!: HierarchyPointNode<string>;
  private shift = 0;
  private rowTop: number[] = [];

  constructor(private readonly tree: Tree, private readonly o: LayoutOptions) {
    // options.measureText(str) -> px lets the view use the real font; the default is a per-character estimate
    this.measureText = o.measureText ?? ((str: string) => str.length * o.charWidth);
  }

  run(): LayoutResult {
    this.placeSlots();
    this.rowTop = this.rowTops();
    this.pt.each((d) => this.placeElement(d));
    return { nodes: this.nodes, edges: this.edges, ...this.extent() };
  }

  // how far the placed boxes reach
  private extent(): { width: number; height: number } {
    let width = 0;
    let height = 0;
    for (const p of this.nodes.values()) {
      width = Math.max(width, p.x + p.w);
      height = Math.max(height, p.y + p.h);
    }
    return { width, height };
  }

  private count(text: string, widthPx: number): number {
    return wrapText(text, widthPx, this.measureText, this.o.maxLines).length;
  }

  private elementHeight(n: ElementNode): number {
    return nodeHeight(this.count(n.name, this.o.elementWidth - 2 * ELEMENT_PAD), this.o.lineHeight, !!n.responsible);
  }

  private activityHeight(n: ActivityNode): number {
    return nodeHeight(this.count(n.name, this.o.activityWidth - ACTIVITY_INSET), this.o.lineHeight, !!n.responsible);
  }

  private elementKids(n: ElementNode): string[] {
    return n.collapsed ? [] : n.children.filter((c) => node(this.tree, c).type === ELEM);
  }

  // x: tidy tree over visible elements, every slot as wide as an element plus the gap
  private placeSlots(): void {
    const { o, tree } = this;
    const h = hierarchy(o.rootId ?? tree.rootId, (id) => this.elementKids(element(tree, id)));
    this.pt = d3tree<string>().nodeSize([o.elementWidth + o.hGap, 1]).separation(() => 1)(h);
    let minX = Infinity;
    this.pt.each((d) => {
      minX = Math.min(minX, d.x);
    });
    this.shift = o.elementWidth / 2 - minX;
  }

  private hasActs(n: ElementNode): boolean {
    return this.o.showActivities && !n.collapsed && n.children.length > 0
      && node(this.tree, n.children[0]).type === ACT;
  }

  private stackHeight(n: ElementNode): number {
    const { o, tree } = this;
    return n.children.reduce((sum, a) => sum + this.activityHeight(node(tree, a) as ActivityNode) + o.activityGap,
      o.packageGap - o.activityGap);
  }

  // y: one row per level, as tall as its tallest element
  private rowHeights(): number[] {
    const rowHeight: number[] = [];
    this.pt.each((d) => {
      rowHeight[d.depth] = Math.max(rowHeight[d.depth] ?? 0, this.elementHeight(element(this.tree, d.data)));
    });
    return rowHeight;
  }

  // A work package's activities hang below it, in the rows of other branches. A row that has a node
  // in the activities' column must start below them, so nothing ever overlaps.
  private rowTops(): number[] {
    const rowHeight = this.rowHeights();
    const byDepth: HierarchyPointNode<string>[][] = [];
    this.pt.each((d) => {
      byDepth[d.depth] ??= [];
      byDepth[d.depth].push(d);
    });
    const rowTop: number[] = [];
    byDepth.forEach((row, r) => {
      let top = r === 0 ? 0 : rowTop[r - 1] + rowHeight[r - 1] + this.o.vGap;
      for (let dd = 0; dd < r; dd++) {
        for (const wp of byDepth[dd]) {
          top = Math.max(top, this.clearOfStack(wp, row, rowTop[dd]));
        }
      }
      rowTop[r] = top;
    });
    return rowTop;
  }

  // the lowest a row may start so it clears the activities hanging from `wp`, when one of its nodes is in their column
  private clearOfStack(wp: HierarchyPointNode<string>, row: HierarchyPointNode<string>[], wpTop: number): number {
    const { o } = this;
    const wn = element(this.tree, wp.data);
    if (!this.hasActs(wn)) {
      return 0;
    }
    const left = wp.x + this.shift - o.elementWidth / 2;
    const clash = row.some((q) => {
      const qx = q.x + this.shift - o.elementWidth / 2;
      return qx < left + o.activityWidth + o.hGap && left < qx + o.elementWidth + o.hGap;
    });
    return clash ? wpTop + this.elementHeight(wn) + o.activityGap + this.stackHeight(wn) + o.vGap : 0;
  }

  private placeActivities(n: ElementNode, left: number, bottom: number): void {
    const { o, tree } = this;
    let y = bottom + o.packageGap;
    for (const a of n.children) {
      const ah = this.activityHeight(node(tree, a) as ActivityNode);
      this.nodes.set(a, { id: a, kind: ACT, x: left, y, w: o.activityWidth, h: ah, level: null, hidden: 0 });
      y += ah + o.activityGap;
    }
  }

  private hiddenBelow(n: ElementNode): number {
    let c = 0;
    const walk = (id: string): void => {
      const m = node(this.tree, id);
      if (m.type === ACT) {
        if (this.o.showActivities) {
          c++;
        }
        return;
      }
      c++;
      m.children.forEach(walk);
    };
    n.children.forEach(walk);
    return c;
  }

  // an element, the activities hanging from it, and the edge from its parent
  private placeElement(d: HierarchyPointNode<string>): void {
    const { o, tree } = this;
    const n = element(tree, d.data);
    const left = d.x + this.shift - o.elementWidth / 2;
    const hgt = this.elementHeight(n);
    const y = this.rowTop[d.depth];
    this.nodes.set(d.data, {
      id: d.data, kind: kind(tree, d.data), x: left, y, w: o.elementWidth, h: hgt,
      level: d.depth + 1, hidden: n.collapsed ? this.hiddenBelow(n) : 0, collapsible: n.children.length > 0,
    });
    if (this.hasActs(n)) {
      this.placeActivities(n, left, y + hgt); // flush with the parent's left edge
    }
    if (d.parent) {
      this.addEdge(d.parent, d, y);
    }
  }

  private addEdge(parent: HierarchyPointNode<string>, child: HierarchyPointNode<string>, childTop: number): void {
    const { o, shift } = this;
    const px = parent.x + shift;
    const cx = child.x + shift;
    const pBottom = this.rowTop[parent.depth] + this.elementHeight(element(this.tree, parent.data));
    const mid = childTop - o.vGap / 2; // the bus runs just above the child row, below any activities hanging in between
    this.edges.push({ from: parent.data, to: child.data,
      points: [[px, pBottom], [px, mid], [cx, mid], [cx, childTop]] });
  }
}

export function layout(tree: Tree, options: Partial<LayoutOptions> = {}): LayoutResult {
  return new Layouter(tree, { ...DEFAULTS, ...options }).run();
}
