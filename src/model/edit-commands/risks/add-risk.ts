import { ModelError, node, type Risk, type Tree } from '../../tree.js';
import { OPEN } from '../../vocab.js';
import { checkedFields, newRiskId } from '../../risks.js';
import { requireMember } from '../../team.js';
import type { Command } from '../command.js';
import { msg } from '../../../i18n/index.js';

export type NewRisk = Pick<Risk, 'title' | 'probability' | 'impact'>
  & Partial<Pick<Risk, 'status' | 'response' | 'owner'>>;

export class AddRisk implements Command {
  readonly label = 'Add risk';
  private made: Risk | undefined;

  constructor(private readonly nodeId: string, private readonly fields: NewRisk) {}

  get id(): string | undefined {
    return this.made?.id;
  }

  do(t: Tree): void {
    node(t, this.nodeId);
    const f = checkedFields(this.fields);
    if (f.title === undefined || f.probability === undefined || f.impact === undefined) {
      throw new ModelError(msg.edit.riskFields);
    }
    if (f.owner) {
      requireMember(t, f.owner);
    }
    this.made ??= {
      id: newRiskId(t), nodeId: this.nodeId, title: f.title, probability: f.probability, impact: f.impact,
      status: f.status ?? OPEN, response: f.response ?? '', owner: f.owner ?? '',
    };
    t.risks.push(this.made);
  }

  undo(t: Tree): void {
    t.risks = t.risks.filter((r) => r !== this.made);
  }
}
