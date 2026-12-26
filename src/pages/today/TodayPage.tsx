import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card } from '@/components/ui';
import { RecommendationCard } from '@/components/recommendations/RecommendationCard';
import { useRecommendations } from '@/hooks/useRecommendations';
import type { Program, WorkoutTemplate } from '@/types/entities';
import { useWorkoutStore } from '@/stores/workoutStore';
import { HOME_PROGRAM_ID } from '@/constants/homeProgram';
import { WorkoutPreview } from '@/components/workout/WorkoutPreview';
import { HomeProgress } from './HomeProgress';
import { getActiveProgram, getProgram, setActiveProgram as activate, determineNextWorkout } from '@/db/repositories/programs';
import { getTemplate } from '@/db/repositories/workouts';

export function TodayPage() {
  const navigate = useNavigate();
  const live = useWorkoutStore(s => s.instance);
  const [home, setHome] = useState<Program>();
  const [refresh, setRefresh] = useState(0);
  const [activeProgram, setActiveProgram] = useState<Program | null>(null);
  const [nextWorkout, setNextWorkout] = useState<{
    template: WorkoutTemplate;
    blockName: string;
    workoutIndex: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const { recommendations, respond } = useRecommendations();

  useEffect(() => {
    (async () => {
      const [program, homeProgram] = await Promise.all([getActiveProgram(), getProgram(HOME_PROGRAM_ID)]);
      setHome(homeProgram);
      setNextWorkout(null);
      setActiveProgram(program || null);

      if (program) {
        const next = await determineNextWorkout(program.id);
        if (next) {
          const template = await getTemplate(next.templateId);
          if (template) {
            setNextWorkout({
              template,
              blockName: next.blockName,
              workoutIndex: next.workoutIndex,
            });
          }
        }
      }
      setLoading(false);
    })();
  }, [refresh]);

  if (loading) return null;

  const onHomePlan = activeProgram?.id === HOME_PROGRAM_ID;
  const topRecs = recommendations.slice(0, 2);

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Today</h1>
        <button
          onClick={() => navigate('/more')}
          className="text-brand-light text-sm font-medium min-h-[44px] px-2"
        >
          More
        </button>
      </div>

      {live ? (
        <Card className="space-y-3">
          <p className="text-emerald-400 text-sm">In progress</p>
          <h2 className="text-xl font-bold">{live.templateName}</h2>
          <Button className="w-full" onClick={() => navigate('/workout/active')}>Resume workout</Button>
        </Card>
      ) : activeProgram && nextWorkout ? (
        <section className="rounded-2xl p-4 space-y-4 bg-gradient-to-br from-blue-950 via-slate-900 to-surface border border-blue-300/20">
          <div className="flex justify-between gap-2 items-center text-sm">
            <span className="font-semibold text-blue-300">{activeProgram.name}</span>
            {!!nextWorkout.template.estimatedDurationMinutes && <span className="shrink-0 text-zinc-300">~{nextWorkout.template.estimatedDurationMinutes} min</span>}
          </div>
          <h2 className="text-2xl font-bold tracking-tight">{nextWorkout.template.name}</h2>
          {onHomePlan ? <p className="text-sm text-slate-300">Three days a week with a rest day between. Warm up, then leave 1–2 reps in reserve.</p>
            : <p className="text-sm text-slate-300">{nextWorkout.blockName}</p>}
          <Button className="w-full" onClick={() => navigate('/workout/start/' + nextWorkout.template.id)}>
            Start Workout
          </Button>
          <details open={onHomePlan}>
            <summary className="cursor-pointer text-sm font-semibold py-2">Exercise preview</summary>
            <WorkoutPreview templateId={nextWorkout.template.id} />
            {onHomePlan && <p className="text-xs mt-2 text-slate-300">{nextWorkout.template.notes}</p>}
          </details>
        </section>
      ) : activeProgram ? (
        <Card className="space-y-3">
          <div className="text-xs text-zinc-500 uppercase tracking-wide">Active Program</div>
          <h3 className="font-semibold text-white">{activeProgram.name}</h3>
          <p className="text-sm text-zinc-400">
            No workouts configured in this program yet.
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => navigate(`/programs/${activeProgram.id}`)}
          >
            Configure Program
          </Button>
        </Card>
      ) : (
        <Card className="space-y-3">
          <p className="text-zinc-400">
            No active program. Set one up to get workout recommendations.
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => navigate('/programs')}>
              Programs
            </Button>
            <Button variant="secondary" size="sm" onClick={() => navigate('/workout')}>
              Quick Workout
            </Button>
          </div>
        </Card>
      )}

      {onHomePlan && <HomeProgress />}
      {home && !home.archivedAt && !onHomePlan && !live && (
        <Card className="space-y-3 border border-white/10">
          <p className="text-xs font-semibold text-emerald-300 uppercase tracking-widest">3 days · 30 min · Home</p>
          <h2 className="text-xl font-bold">{home.name}</h2>
          <p className="text-sm text-zinc-300">Pull-ups, dumbbell bench and early abs. Five exercises a day with 60–90s rests.</p>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={async () => {
              await activate(home.id);
              setRefresh(n => n + 1);
            }}>Use home plan</Button>
            <Button variant="secondary" onClick={() => navigate('/programs/' + home.id)}>Details</Button>
          </div>
        </Card>
      )}
      {onHomePlan && <details className="rounded-xl bg-surface-raised p-4">
        <summary className="cursor-pointer font-medium">How to progress</summary>
        <p className="mt-3 text-sm text-zinc-300 leading-relaxed">{activeProgram.description}</p>
      </details>}
      {topRecs.length > 0 && (
        <div className="space-y-3">
          <div className="text-xs text-zinc-500 uppercase tracking-wide">Recommendations</div>
          {topRecs.map(rec => (
            <RecommendationCard
              key={rec.id}
              recommendation={rec}
              onRespond={respond}
              compact
            />
          ))}
          {recommendations.length > 2 && (
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => navigate('/training')}
            >
              View all {recommendations.length} recommendations →
            </Button>
          )}
        </div>
      )}

      {!live && !activeProgram && (
        <Card>
          <Button
            variant="ghost"
            className="w-full"
            onClick={() => navigate('/workout')}
          >
            Start a workout →
          </Button>
        </Card>
      )}
    </div>
  );
}
