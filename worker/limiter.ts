import { DurableObject } from 'cloudflare:workers';
import type { Env } from './types';

const DAY = 86_400_000;

/**
 * Counts one visitor's submissions for one day. A Durable Object handles its calls one at a time,
 * so parallel requests cannot all read the same old number, as they could with KV.
 */
export class SubmitLimiter extends DurableObject<Env> {
  async take(limit: number): Promise<boolean> {
    const used = (await this.ctx.storage.get<number>('used')) ?? 0;
    if (used >= limit) return false;
    await this.ctx.storage.put('used', used + 1);
    if (used === 0) await this.ctx.storage.setAlarm(Date.now() + DAY);
    return true;
  }

  /** For a submission that did not reach GitHub. */
  async giveBack(): Promise<void> {
    const used = (await this.ctx.storage.get<number>('used')) ?? 0;
    if (used > 0) await this.ctx.storage.put('used', used - 1);
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
