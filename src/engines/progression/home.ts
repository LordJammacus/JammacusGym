import type { CompletedSet, SetTarget, UserSettings } from '@/types/entities';
import type { ProgressionResult } from './types';
import { roundToIncrement, formatWeight } from '@/utils/units';

export function homeLimit(units: UserSettings['units']) {
  return units === 'lb' ? 70 : 31.75;
}

/** Only advance after the full prescription at a consistent weight. */
export function homeProgression(
  targets: SetTarget[], previous: CompletedSet[], dumbbell: boolean, settings: UserSettings,
): ProgressionResult | null {
  const planned = targets.filter(t => t.setType === 'working');
  const last = previous.slice(0, planned.length);
  const first = last[0];
  if (!first) return null;
  const limit = homeLimit(settings.units);
  const weight = dumbbell ? Math.min(first.actualWeight, limit) : 0;
  const consistent = last.every(set => set.actualWeight === weight);
  const topped = consistent && planned.every((target, i) => (last[i]?.actualReps ?? 0) >= target.targetRepMax);
  const increase = topped && dumbbell && weight > 0 && weight < limit;
  const next = increase
    ? Math.min(limit, roundToIncrement(weight + settings.weightIncrement, settings.weightIncrement))
    : weight;
  const total = last.reduce((sum, s) => sum + s.actualReps, 0);
  let reasoning = 'Build up to all ' + planned.length + ' sets with clean reps.';
  if (increase) {
    reasoning = 'Top of the range. Try ' + formatWeight(next, settings.units) + ' or the next available weight and start at the lower end.';
  } else if (topped) {
    reasoning = dumbbell && weight === 0
      ? 'Try the lightest dumbbell and build back up.'
      : 'Range complete. Add a pause or lower more slowly.';
  } else if (consistent && last.length === planned.length) {
    reasoning = 'Last time ' + total + ' reps. Aim for ' + (total + 1) + ' across ' + planned.length + ' sets with the same load.';
  }
  return {
    nextTargets: targets.map(t => t.setType === 'working' ? { ...t, targetWeight: next } : t),
    reasoning, action: increase ? 'increase' : 'maintain', confidence: 'medium',
  };
}
