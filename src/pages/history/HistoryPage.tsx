import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card } from '@/components/ui';
import * as instancesRepo from '@/db/repositories/instances';
import { countRemainingPlannedSets, getResumeCta, historyStatusLabel } from '@/utils/workoutResume';
import { ResumeConflictModal } from '@/components/workout/ResumeConflictModal';
import { useResumeWorkout } from '@/hooks/useResumeWorkout';
import type { WorkoutInstance } from '@/types/entities';

interface WorkoutSummary {
  instance: WorkoutInstance;
  exerciseCount: number;
  setCount: number;
  repCount: number;
  remainingSets: number;
}

export function HistoryPage() {
  const navigate = useNavigate();
  const [workouts, setWorkouts] = useState<WorkoutSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const { resume, busyId, conflict, dismissConflict } = useResumeWorkout();

  useEffect(() => {
    const load = async () => {
      const sessions = await instancesRepo.getHistorySessions();
      const summaries: WorkoutSummary[] = [];

      for (const { instance: inst, exercises, sets } of sessions) {
        const targets = await instancesRepo.resolveSessionSetTargets(inst, exercises);
        summaries.push({
          instance: inst,
          exerciseCount: new Set(sets.map(s => s.workoutExerciseInstanceId)).size,
          repCount: sets.reduce((total, s) => total + s.actualReps, 0),
          setCount: sets.length,
          remainingSets: countRemainingPlannedSets(exercises, sets, targets),
        });
      }

      setWorkouts(summaries);
      setLoading(false);
    };
    load();
  }, []);

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const formatDuration = (seconds: number | null) => {
    if (!seconds) return '—';
    const m = Math.floor(seconds / 60);
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    return `${h}h ${m % 60}m`;
  };

  if (loading) return <div className="p-4 text-zinc-400">Loading...</div>;

  return (
    <div className="p-4 space-y-4">
      <h1 className="text-2xl font-bold">History</h1>

      {workouts.length === 0 ? (
        <Card>
          <p className="text-zinc-400">Log your first rep to see a workout here.</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {workouts.map(({ instance, exerciseCount, setCount, repCount, remainingSets }) => {
            const status = historyStatusLabel(instance.status, remainingSets);
            const cta = getResumeCta(instance.status, remainingSets);
            return (
              <Card key={instance.id}>
                <button
                  onClick={() => navigate(`/history/${instance.id}`)}
                  className="w-full text-left"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-semibold break-words min-w-0">{instance.templateName}</h3>
                    <span className="text-sm text-zinc-300 shrink-0">{formatDuration(instance.durationSeconds)}</span>
                  </div>
                  <p className="text-sm text-zinc-400">{formatDate(instance.startedAt)}</p>
                  <p className="text-sm text-zinc-300 mt-2">
                    {exerciseCount} exercise{exerciseCount !== 1 ? 's' : ''} · {setCount} set{setCount !== 1 ? 's' : ''} · {repCount} rep{repCount !== 1 ? 's' : ''}
                  </p>
                  {status && (
                    <span className={`text-xs mt-1 inline-block ${status.className}`}>{status.text}</span>
                  )}
                </button>
                {cta && (
                  <Button
                    size="sm"
                    className="w-full mt-3"
                    disabled={busyId === instance.id}
                    onClick={() => resume(instance.id)}
                  >
                    {busyId === instance.id ? 'Opening…' : cta.label}
                  </Button>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <ResumeConflictModal open={conflict} onClose={dismissConflict} />
    </div>
  );
}
