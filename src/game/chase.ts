import { TICK } from './sim/constants';
import type { RunnerState } from './sim/runner';

const warning = Math.round(6 / TICK);
const strike = warning + Math.round(1.5 / TICK);

/** Two sentries take turns diving at the lane occupied when the warning sounds. */
export class Patrol {
  attacker = 0;
  target = 0;
  dive = 0;
  private ticks = 0;

  get targeting() {
    return this.ticks >= warning && this.ticks < strike;
  }

  step(s: RunnerState): 'warning' | 'tag' | 'evade' | null {
    this.ticks++;
    if (this.ticks === warning) {
      this.target = s.x;
      return 'warning';
    }
    if (this.ticks > warning && this.ticks <= strike) {
      this.dive = ((this.ticks - warning) / (strike - warning)) ** 2;
      if (this.ticks === strike) {
        const safe = Math.abs(s.x - this.target) > 1 || s.y > 1 || s.invuln > 0 || s.slideT > 0 || s.dashT > 0;
        return safe ? 'evade' : 'tag';
      }
    } else if (this.ticks > strike) {
      this.dive = Math.max(0, this.dive - TICK * 2);
      if (this.dive === 0) {
        this.ticks = 0;
        this.attacker = 1 - this.attacker;
      }
    }
    return null;
  }
}
