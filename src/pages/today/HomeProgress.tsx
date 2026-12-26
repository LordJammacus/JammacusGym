import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getExerciseHistory } from '@/db/repositories/instances';
import { getSettings } from '@/db/database';
import { formatWeight } from '@/utils/units';
import { isHomeWorkout } from '@/constants/homeProgram';

const lifts = [
  { id: 'ex-pullup', label: 'Pull-ups' },
  { id: 'ex-db-bench', label: 'Flat bench' },
];

export function HomeProgress() {
  const [stats, setStats] = useState<{ value: string; detail: string }[]>([]);
  useEffect(() => {
    async function load() {
      const { units } = await getSettings();
      setStats(await Promise.all(lifts.map(async lift => {
        const [last, prior] = await getExerciseHistory(lift.id, 2, i => isHomeWorkout(i.workoutTemplateId));
        if (!last) return { value: '—', detail: 'Log your first set' };
        const weight = Math.max(...last.map(s => s.actualWeight));
        const best = Math.max(...last.filter(s => s.actualWeight === weight).map(s => s.actualReps));
        const value = weight ? formatWeight(weight, units) + ' × ' + best : best + (best === 1 ? ' rep' : ' reps');
        const sameWeight = prior?.filter(s => s.actualWeight === weight);
        const diff = sameWeight?.length ? best - Math.max(...sameWeight.map(s => s.actualReps)) : null;
        const detail = diff === null ? (weight && lift.id === 'ex-db-bench' ? 'Per dumbbell' : 'Best set last time')
          : diff === 0 ? 'Matched previous set' : (diff > 0 ? '+' : '') + diff + (Math.abs(diff) === 1 ? ' rep' : ' reps') + ' vs prior';
        return { value, detail };
      })));
    }
    load();
  }, []);
  return (
    <section>
      <h2 className="font-semibold mb-2">Last home lifts</h2>
      <div className="grid grid-cols-2 gap-3">
        {lifts.map(({ id, label }, i) => (
          <Link key={id} to={'/analytics/exercise/' + id} className="rounded-xl bg-surface-raised p-3 border border-white/5">
            <p className="text-sm text-brand-light">{label} ↗</p>
            <p className="my-1 text-xl font-bold tabular-nums">{stats[i]?.value}</p>
            <p className="text-xs text-zinc-400">{stats[i]?.detail}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
