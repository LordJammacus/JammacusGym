import { useEffect, useState } from 'react';
import { getExercise } from '@/db/repositories/exercises';
import { getTemplateExercises, getSetTargets } from '@/db/repositories/workouts';
import { DemoButton } from './ExerciseDemo';

interface Move {
  id: string;
  name: string;
  prescription: string;
  exerciseId: string;
}

export function WorkoutPreview({ templateId }: { templateId: string }) {
  const [moves, setMoves] = useState<Move[]>([]);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      const exercises = await getTemplateExercises(templateId);
      const rows = await Promise.all(exercises.map(async te => {
        const [exercise, targets] = await Promise.all([getExercise(te.exerciseId), getSetTargets(te.id)]);
        const working = targets.filter(t => t.setType !== 'warmup');
        const first = working[0];
        const uniform = first && working.every(t => t.targetRepMin === first.targetRepMin && t.targetRepMax === first.targetRepMax);
        const unit = ['ex-plank', 'ex-side-plank'].includes(te.exerciseId) ? ' sec' : ' reps';
        const prescription = uniform ? working.length + ' × ' + first.targetRepMin + '–' + first.targetRepMax + unit : targets.length + ' sets';
        return { id: te.id, name: exercise?.name ?? 'Exercise', exerciseId: te.exerciseId,
          prescription: prescription + ' · ' + te.restSeconds + 's rest' };
      }));
      if (!cancelled) setMoves(rows);
    }
    load();
    return () => { cancelled = true; };
  }, [templateId]);
  return (
    <ol className="divide-y divide-white/10">
      {moves.map((move, i) => (
        <li className="flex items-center gap-3 py-2" key={move.id}>
          <span className="text-xs font-semibold tabular-nums text-zinc-400">{String(i + 1).padStart(2, '0')}</span>
          <div className="flex-1">
            <p className="font-medium text-sm">{move.name}</p>
            <p className="text-xs text-zinc-400 mt-0.5">{move.prescription}</p>
          </div>
          <DemoButton exerciseId={move.exerciseId} />
        </li>
      ))}
    </ol>
  );
}
