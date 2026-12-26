import { useRef, useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button, Card, Modal } from '@/components/ui';
import { isHomeWorkout } from '@/constants/homeProgram';
import { homeLimit, homeProgression } from '@/engines/progression/home';
import { plannedSetsDone, countRemainingPlannedSets } from '@/utils/workoutResume';
import { DemoButton } from '@/components/workout/ExerciseDemo';
import { RestTimer } from '@/components/workout/RestTimer';
import { ExercisePickerModal } from '@/components/workout/ExercisePickerModal';
import type { SetTarget, WorkoutInstance, WorkoutExerciseInstance, CompletedSet, ProgressionRule, Note } from '@/types/entities';
import type { PersonalRecord } from '@/types/analytics';
import type { ProgressionResult } from '@/engines/progression/types';
import type { WeightUnit } from '@/types/enums';
import * as workoutsRepo from '@/db/repositories/workouts';
import * as exercisesRepo from '@/db/repositories/exercises';
import * as instancesRepo from '@/db/repositories/instances';
import * as progressionRulesRepo from '@/db/repositories/progressionRules';
import * as notesRepo from '@/db/repositories/notes';
import { getSettings } from '@/db/database';
import { getProgramContextForTemplate } from '@/db/repositories/programs';
import { calculateProgression } from '@/engines/progression';
import { useWorkoutStore } from '@/stores/workoutStore';
import { generateId } from '@/utils/ids';
import { haptic } from '@/utils/haptics';
import { prepareRestAlerts } from '@/utils/restAlert';
import { formatVolume, formatWeight, roundToIncrement } from '@/utils/units';

export function StartWorkoutPage() {
  const { templateId } = useParams<{ templateId: string }>();
  const navigate = useNavigate();
  const startWorkout = useWorkoutStore(s => s.startWorkout);
  const setProgressionResults = useWorkoutStore(s => s.setProgressionResults);
  const [preNotes, setPreNotes] = useState<Note[]>([]);
  const [showNotes, setShowNotes] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!templateId) return;

    let cancelled = false;
    const init = async () => {
      if (useWorkoutStore.getState().instance) {
        navigate('/workout/active', { replace: true });
        return;
      }
      const template = await workoutsRepo.getTemplate(templateId);
      if (!template) { navigate('/workout'); return; }

      // Gather pre-workout notes (template notes + reminder notes)
      const templateNotes = await notesRepo.getNotesForTarget(templateId, 'workout_template');
      const reminderNotes = await notesRepo.getReminderNotes(templateId);
      const allPreNotes = [...templateNotes, ...reminderNotes.filter(n => !templateNotes.find(tn => tn.id === n.id))];

      const settings = await getSettings();
      const templateExercises = await workoutsRepo.getTemplateExercises(templateId);
      if (!templateExercises.length) {
        if (!cancelled) navigate('/workout/template/' + templateId, { replace: true });
        return;
      }
      const home = isHomeWorkout(templateId);
      const allSetTargets: SetTarget[][] = [];
      const exerciseInstances: WorkoutExerciseInstance[] = [];
      const results: (ProgressionResult | null)[] = [];

      for (const te of templateExercises) {
        const targets = await workoutsRepo.getSetTargets(te.id);
        let progressionResult: ProgressionResult | null = null;

        let rule: ProgressionRule | undefined;
        if (te.progressionRuleId) {
          rule = await progressionRulesRepo.getRule(te.progressionRuleId);
        }

        const effectiveRule: ProgressionRule = rule ?? {
          id: '',
          name: 'Default',
          strategy: settings.defaultProgressionStrategy,
          weightIncrement: settings.weightIncrement,
          repThreshold: null,
          requiredConsecutiveSuccess: 1,
          deloadPercentage: 10,
          deloadAfterFailures: 3,
          notes: '',
          createdAt: '',
        };

        if (effectiveRule.strategy !== 'manual') {
          const history = await instancesRepo.getExerciseHistory(te.exerciseId, 5,
            home ? session => isHomeWorkout(session.workoutTemplateId) : undefined);

          if (history.length > 0 && home && !rule) {
            const ex = await exercisesRepo.getExercise(te.exerciseId);
            progressionResult = homeProgression(targets, history[0]!, ex?.equipment === 'dumbbell', settings);
          } else if (history.length > 0) {
            progressionResult = calculateProgression({
              history,
              currentTargets: targets,
              rule: effectiveRule,
              settings,
            });
          }
        }

        allSetTargets.push(progressionResult?.nextTargets ?? targets);
        results.push(progressionResult);

        // Collect exercise-level reminder notes
        const exNotes = await notesRepo.getReminderNotes(te.exerciseId);
        for (const n of exNotes) {
          if (!allPreNotes.find(existing => existing.id === n.id)) {
            allPreNotes.push(n);
          }
        }

        exerciseInstances.push({
          id: generateId(),
          workoutInstanceId: '',
          exerciseId: te.exerciseId,
          templateExerciseId: te.id,
          originalExerciseId: null,
          orderIndex: te.orderIndex,
          supersetGroup: te.supersetGroup,
          restSecondsTarget: te.restSeconds,
          notes: te.notes,
        });
      }

      const instanceId = generateId();
      const programContext = await getProgramContextForTemplate(template.id);
      const instance: WorkoutInstance = {
        id: instanceId,
        workoutTemplateId: template.id,
        programId: programContext.programId,
        trainingBlockId: programContext.trainingBlockId,
        templateName: template.name,
        goal: template.goal,
        status: 'in_progress',
        startedAt: new Date().toISOString(),
        completedAt: null,
        durationSeconds: null,
        notes: '',
        createdAt: new Date().toISOString(),
      };

      const linked = exerciseInstances.map(ei => ({ ...ei, workoutInstanceId: instanceId }));

      if (cancelled) return;
      await startWorkout(instance, linked, allSetTargets);
      if (cancelled) return;
      setProgressionResults(results);

      if (allPreNotes.length > 0) {
        setPreNotes(allPreNotes);
        setShowNotes(true);
      } else {
        navigate('/workout/active', { replace: true });
      }

      setReady(true);
    };

    init();
    return () => { cancelled = true; };
  }, [templateId, navigate, startWorkout, setProgressionResults]);

  if (showNotes) {
    return (
      <div className="p-4 space-y-4">
        <h1 className="text-xl font-bold">Before you start</h1>
        <div className="space-y-3">
          {preNotes.map(n => (
            <Card key={n.id}>
              <p className="text-sm text-zinc-300">{n.content}</p>
              <p className="text-xs text-zinc-500 mt-1 capitalize">{n.type.replace('_', ' ')}</p>
            </Card>
          ))}
        </div>
        <Button className="w-full" onClick={() => {
          prepareRestAlerts();
          navigate('/workout/active', { replace: true });
        }}>
          Let's Go
        </Button>
      </div>
    );
  }

  if (!ready) {
    return <div className="p-4 text-zinc-400">Starting workout...</div>;
  }

  return null;
}

export function ActiveWorkoutPage() {
  const navigate = useNavigate();
  const {
    instance,
    exerciseInstances,
    completedSets,
    setTargets,
    progressionResults,
    currentExerciseIndex,
    completeSet,
    nextExercise,
    prevExercise,
    goToExercise,
    finishWorkout,
    abandonWorkout,
    pauseWorkout,
    workoutStartTime,
    lastSetCompletedAt,
    restTimerTarget,
    dismissRestTimer,
    adjustRestTimer,
    substituteExercise,
    addExercise,
    reorderExercises,
    removeExercise,
    newPRs,
    dismissPRs,
  } = useWorkoutStore();

  const [equipment, setEquipment] = useState(new Map<string, string>());
  const [exerciseNames, setExerciseNames] = useState<Map<string, string>>(new Map());
  const [weight, setWeight] = useState(0);
  const [reps, setReps] = useState(0);
  const [setType, setSetType] = useState<CompletedSet['setType']>('working');
  const [showFinish, setShowFinish] = useState(false);
  const [showAbandon, setShowAbandon] = useState(false);
  const closing = useRef(false);
  const [showSummary, setShowSummary] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [previousSets, setPreviousSets] = useState<Map<string, CompletedSet[]>>(new Map());
  const [exerciseNotes, setExerciseNotes] = useState<Map<string, Note[]>>(new Map());
  const [postNote, setPostNote] = useState('');
  const [showSubstitute, setShowSubstitute] = useState(false);
  const [showAddExercise, setShowAddExercise] = useState(false);
  const [setFlash, setSetFlash] = useState(false);
  const [units, setUnits] = useState<WeightUnit>('kg');
  const [weightIncrement, setWeightIncrement] = useState(2.5);
  const [restTimerAdjustSeconds, setRestTimerAdjustSeconds] = useState(15);
  const [summary, setSummary] = useState<{
    setCount: number;
    volume: number;
    reps: number;
    exerciseCount: number;
    duration: number;
  } | null>(null);

  useEffect(() => {
    getSettings().then(s => {
      setUnits(s.units);
      setWeightIncrement(s.weightIncrement);
      setRestTimerAdjustSeconds(s.restTimerAdjustSeconds);
    });
  }, []);

  useEffect(() => {
    if (!instance && !showSummary && !closing.current) { navigate('/workout', { replace: true }); return; }
    if (!instance) return;
    const loadNames = async () => {
      const names = new Map<string, string>();
      const gear = new Map<string, string>();
      for (const ei of exerciseInstances) {
        if (!names.has(ei.exerciseId)) {
          const ex = await exercisesRepo.getExercise(ei.exerciseId);
          if (ex) {
            names.set(ei.exerciseId, ex.name);
            gear.set(ei.exerciseId, ex.equipment);
          }
        }
      }
      setExerciseNames(names);
      setEquipment(gear);
    };
    loadNames();
  }, [instance, exerciseInstances, navigate, showSummary]);

  // Load previous workout data
  useEffect(() => {
    if (!instance?.workoutTemplateId) return;
    let cancelled = false;
    const loadPrevious = async () => {
      const map = new Map<string, CompletedSet[]>();
      const home = isHomeWorkout(instance.workoutTemplateId);
      await Promise.all(exerciseInstances.map(async ei => {
        const [sets] = await instancesRepo.getExerciseHistory(ei.exerciseId, 1,
          session => session.id !== instance.id && (home ? isHomeWorkout(session.workoutTemplateId)
            : session.workoutTemplateId === instance.workoutTemplateId));
        if (sets) map.set(ei.exerciseId, sets);
      }));
      if (!cancelled) setPreviousSets(map);
    };
    loadPrevious();
    return () => { cancelled = true; };
  }, [instance?.workoutTemplateId, instance?.id, exerciseInstances]);

  // Load exercise notes
  useEffect(() => {
    if (exerciseInstances.length === 0) return;
    const loadNotes = async () => {
      const map = new Map<string, Note[]>();
      for (const ei of exerciseInstances) {
        const notes = await notesRepo.getNotesForTarget(ei.exerciseId, 'exercise');
        if (notes.length > 0) map.set(ei.exerciseId, notes);
      }
      setExerciseNotes(map);
    };
    loadNotes();
  }, [exerciseInstances]);

  // Workout elapsed timer
  useEffect(() => {
    if (!workoutStartTime) return;
    const timer = setInterval(() => {
      setElapsed(Math.floor((Date.now() - workoutStartTime) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [workoutStartTime]);

  const currentExercise = exerciseInstances[currentExerciseIndex];
  const currentTargets = setTargets[currentExerciseIndex] ?? [];
  const currentSets = completedSets.filter(
    s => s.workoutExerciseInstanceId === currentExercise?.id,
  );
  const currentSetIdx = plannedSetsDone(currentSets, currentTargets);
  const home = isHomeWorkout(instance?.workoutTemplateId);
  const timed = currentExercise?.exerciseId === 'ex-plank' || currentExercise?.exerciseId === 'ex-side-plank';
  const gear = equipment.get(currentExercise?.exerciseId ?? '');
  const maxWeight = home && gear === 'dumbbell' ? homeLimit(units) : undefined;
  const validSet = Number.isInteger(reps) && reps > 0 && Number.isFinite(weight) && weight >= 0 &&
    (maxWeight == null || weight <= maxWeight);
  const saving = useRef(false);
  const content = useRef<HTMLDivElement>(null);
  const [showOptions, setShowOptions] = useState(false);
  const [showRemove, setShowRemove] = useState(false);
  const currentTarget = currentTargets[currentSetIdx];

  // Set defaults from targets when switching exercises / advancing sets
  useEffect(() => {
    if (currentTarget) {
      const last = [...currentSets].reverse().find(s => s.setType === currentTarget.setType);
      const suggested = currentExercise?.originalExerciseId ? last?.actualWeight : home ? last?.actualWeight ?? currentTarget.targetWeight : currentTarget.targetWeight ?? last?.actualWeight;
      setWeight(Math.min(suggested ?? 0, maxWeight ?? Infinity));
      setReps(home ? currentTarget.targetRepMin : currentTarget.targetRepMax);
      setSetType(currentTarget.setType);
    } else if (currentSets.length > 0) {
      const lastSet = currentSets[currentSets.length - 1]!;
      setWeight(lastSet.actualWeight);
      setReps(lastSet.actualReps);
      setSetType('working');
    } else {
      setWeight(0);
      setReps(10);
      setSetType('working');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentExercise?.id, currentExercise?.exerciseId, currentSets.length, maxWeight]);

  useEffect(() => {
    content.current?.scrollTo?.(0, 0);
    document.querySelector('[aria-current="step"]')?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  }, [currentExercise?.id]);

  const handleCompleteSet = useCallback(async () => {
    if (saving.current || !validSet) return;
    saving.current = true;
    prepareRestAlerts();
    haptic('success');
    setSetFlash(true);
    setTimeout(() => setSetFlash(false), 400);
    try {
      await completeSet({ weight, reps, rir: null, setType });
    } finally {
      saving.current = false;
    }
  }, [weight, reps, setType, validSet, completeSet]);

  const handleAbandon = useCallback(async () => {
    setShowAbandon(false);
    closing.current = true;
    await abandonWorkout();
    navigate('/workout', { replace: true });
  }, [abandonWorkout, navigate]);

  const handlePause = useCallback(async () => {
    closing.current = true;
    await pauseWorkout();
    navigate('/history', { replace: true });
  }, [pauseWorkout, navigate]);

  if ((!instance || !currentExercise) && !showSummary) return null;

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  const handleFinish = async () => {
    if (!instance) return;
    setShowFinish(false);
    haptic('heavy');
    const snapshot = {
      setCount: completedSets.length,
      reps: completedSets.reduce((sum, s) => sum + s.actualReps, 0),
      volume: completedSets.reduce((acc, s) => acc + s.actualWeight * s.actualReps, 0),
      exerciseCount: new Set(completedSets.map(s => s.workoutExerciseInstanceId)).size,
      duration: elapsed,
    };
    const instanceId = instance.id;
    closing.current = true;
    await finishWorkout();
    if (postNote.trim()) {
      await notesRepo.createNote({
        id: generateId(),
        type: 'workout_instance',
        targetId: instanceId,
        content: postNote.trim(),
        showNextTime: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        archivedAt: null,
      });
    }
    setSummary(snapshot);
    setShowSummary(true);
  };

  if (showSummary && summary) {
    return (
      <Modal
        open
        onClose={() => { setShowSummary(false); dismissPRs(); navigate('/history', { replace: true }); }}
        title="Workout Complete!"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div>
              <p className="text-2xl font-bold">{formatTime(summary.duration)}</p>
              <p className="text-xs text-zinc-400">Duration</p>
            </div>
            <div>
              <p className="text-2xl font-bold">{summary.setCount}</p>
              <p className="text-xs text-zinc-400">Sets</p>
            </div>
            <div>
              <p className="text-xl font-bold break-words">{summary.volume ? formatVolume(summary.volume, units) : summary.reps}</p>
              <p className="text-xs text-zinc-400">{summary.volume ? 'Volume' : 'Reps'}</p>
            </div>
          </div>
          <div className="text-sm text-zinc-400 text-center">
            {summary.exerciseCount} exercise{summary.exerciseCount !== 1 ? 's' : ''}
          </div>
          {deduplicatePRsForDisplay(newPRs).length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-amber-400 text-center">Personal Records!</h3>
              <div className="space-y-1">
                {deduplicatePRsForDisplay(newPRs).map(pr => (
                  <div key={pr.id} className="flex items-center gap-2 bg-amber-900/20 border border-amber-800/40 rounded-lg px-3 py-2">
                    <span className="text-amber-400 text-sm">PR</span>
                    <span className="text-sm text-zinc-200 flex-1">
                      {exerciseNames.get(pr.exerciseId) ?? 'Exercise'} — {formatPRType(pr.type)}: {formatPRValue(pr, units)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <Button className="w-full" onClick={() => { setShowSummary(false); dismissPRs(); navigate('/history', { replace: true }); }}>
            Done
          </Button>
        </div>
      </Modal>
    );
  }

  if (!instance || !currentExercise) return null;

  const remaining = countRemainingPlannedSets(exerciseInstances, completedSets, setTargets);
  const planned = setTargets.reduce((sum, targets) => sum + targets.length, 0);
  const allSetsComplete = remaining === 0;
  const hasReps = completedSets.some(s => s.actualReps > 0);
  const nextIndex = exerciseInstances.findIndex((ei, i) => i !== currentExerciseIndex &&
    plannedSetsDone(completedSets.filter(s => s.workoutExerciseInstanceId === ei.id), setTargets[i] ?? []) < (setTargets[i]?.length ?? 0));

  const prevExerciseSets = previousSets.get(currentExercise.exerciseId);
  const working = currentSets.filter(s => s.setType === 'working' && s.actualReps > 0);
  const repTotal = working.reduce((total, s) => total + s.actualReps, 0);
  const lastTotal = prevExerciseSets?.reduce((total, s) => total + s.actualReps, 0);
  const comparable = prevExerciseSets && prevExerciseSets.length === working.length &&
    working.every((s, i) => s.actualWeight === prevExerciseSets[i]?.actualWeight);
  const delta = comparable && lastTotal ? repTotal - lastTotal : null;
  const currentProgression = currentExercise.originalExerciseId ? null : progressionResults?.[currentExerciseIndex] ?? null;
  const currentExerciseNotes = exerciseNotes.get(currentExercise.exerciseId) ?? [];

  const progressionBadgeColor: Record<string, string> = {
    increase: 'bg-green-900/40 text-green-400 border-green-800/50',
    deload: 'bg-amber-900/40 text-amber-400 border-amber-800/50',
    maintain: 'bg-zinc-800/60 text-zinc-400 border-zinc-700/50',
    manual: 'bg-zinc-800/40 text-zinc-500 border-zinc-700/50',
  };

  const warmupSuggestion = currentTarget?.targetWeight
    ? roundToIncrement(currentTarget.targetWeight * 0.5, weightIncrement)
    : null;

  return (
    <div className="flex flex-col h-full relative">
      {/* Set completion flash overlay */}
      {setFlash && (
        <div className="absolute inset-0 z-40 pointer-events-none bg-green-500/10 animate-pulse" />
      )}
      <header className="shrink-0 px-4 pt-2 bg-surface">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="truncate font-semibold">{instance.templateName}</h1>
            <p className="text-xs text-zinc-400 tabular-nums">
              {formatTime(elapsed)} · {planned - remaining}/{planned} sets
            </p>
          </div>
          <div className="flex items-center shrink-0">
            <Button size="sm" variant="ghost" onClick={() => setShowOptions(true)}>Options</Button>
            <Button size="sm" onClick={() => setShowFinish(true)} disabled={!hasReps}>Finish</Button>
          </div>
        </div>
        <div className="flex gap-1 mt-3" aria-hidden="true">
          {exerciseInstances.map((ei, i) => {
            const targets = setTargets[i] ?? [];
            const done = plannedSetsDone(completedSets.filter(s => s.workoutExerciseInstanceId === ei.id), targets);
            return <div key={ei.id} className="flex-1 h-1 rounded bg-white/10 overflow-hidden">
              <div className="h-full bg-emerald-400 transition-all" style={{ width: Math.min(100, 100 * done / (targets.length || 1)) + '%' }} />
            </div>;
          })}
        </div>
      </header>

      {/* Exercise navigation pills */}
      <div className="flex shrink-0 gap-1 px-3 py-2 overflow-x-auto bg-surface border-b border-white/10">
        {exerciseInstances.map((ei, idx) => {
          const targets = setTargets[idx] ?? [];
          const done = completedSets.filter(s => s.workoutExerciseInstanceId === ei.id);
          const isComplete = plannedSetsDone(done, targets) >= targets.length && targets.length > 0;
          const prevEi = exerciseInstances[idx - 1];
          const isGroupStart = ei.supersetGroup && (!prevEi || prevEi.supersetGroup !== ei.supersetGroup);
          const nextEi = exerciseInstances[idx + 1];
          const isGroupEnd = ei.supersetGroup && (!nextEi || nextEi.supersetGroup !== ei.supersetGroup);
          return (
            <div key={ei.id} className="flex items-center">
              {isGroupStart && ei.supersetGroup && (
                <span className="text-[10px] text-purple-400 font-bold mr-1">{ei.supersetGroup}</span>
              )}
              <button
                aria-current={idx === currentExerciseIndex ? 'step' : undefined}
                onClick={() => goToExercise(idx)}
                className={`px-3 min-h-10 text-sm whitespace-nowrap transition-colors ${
                  ei.supersetGroup
                    ? `${isGroupStart ? 'rounded-l-full' : ''} ${isGroupEnd ? 'rounded-r-full' : ''} ${!isGroupStart && !isGroupEnd ? '' : ''}`
                    : 'rounded-full'
                } ${!ei.supersetGroup ? '' : 'border border-purple-800/40'} ${
                  idx === currentExerciseIndex
                    ? 'bg-brand text-white'
                    : isComplete
                    ? 'bg-green-900/30 text-green-400'
                    : 'bg-surface-overlay text-zinc-400'
                }`}
              >
                {isComplete ? '✓ ' : ''}{exerciseNames.get(ei.exerciseId) ?? '...'}
              </button>
            </div>
          );
        })}
        <button
          type="button"
          aria-label="Add exercise"
          onClick={() => setShowAddExercise(true)}
          className="px-3 py-1.5 text-xs whitespace-nowrap rounded-full bg-surface-overlay text-zinc-400"
        >
          + Add
        </button>
      </div>

      {/* Main content */}
      <div ref={content} className="flex-1 min-h-0 overflow-y-auto no-bounce px-4 py-3 space-y-3">
        <div className="text-center">
          <div className="flex items-center justify-between gap-2 text-left">
            <h2 className="text-xl font-bold">{exerciseNames.get(currentExercise.exerciseId) ?? '...'}</h2>
            <DemoButton exerciseId={currentExercise.exerciseId} />
          </div>
          {currentExercise.supersetGroup && (
            <span className="inline-block text-xs font-bold px-2 py-0.5 rounded bg-purple-900/40 text-purple-300 border border-purple-800/50 mt-1">
              Superset {currentExercise.supersetGroup}
            </span>
          )}
          {currentExercise.originalExerciseId && (
            <p className="text-xs text-amber-400 mt-1">Substituted</p>
          )}
          <p className="text-sm text-left text-zinc-300">
            {currentTarget ? `Set ${currentSetIdx + 1} of ${currentTargets.length} · ${currentTarget.targetRepMin}–${currentTarget.targetRepMax} ${timed ? 'seconds' : 'reps'}` :
              currentTargets.length ? '✓ Planned sets complete' : 'Extra set'}
            {currentTarget?.targetRir != null && ` · Leave ${currentTarget.targetRir} in reserve`}
          </p>
          {!currentExercise.originalExerciseId && currentExercise.notes && <p className="text-sm text-zinc-400 mt-1 text-left">{currentExercise.notes}</p>}
          {home && working.length > 0 && (
            <p role="status" className="mt-2 text-left text-sm font-medium text-emerald-300">
              {repTotal} working {repTotal === 1 ? 'rep' : 'reps'}
              {delta != null && delta > 0 && ` · +${delta} vs last time at the same load`}
              {delta === 0 && ' · Matched last time'}
            </p>
          )}
          {prevExerciseSets && (
            <p className="text-sm text-left mt-2 text-brand-light">
              Last time · {prevExerciseSets.map(s => s.actualWeight ? formatWeight(s.actualWeight, units) + ' × ' + s.actualReps : s.actualReps + ' reps').join(' / ')}
            </p>
          )}
        </div>

        {/* Progression reasoning */}
        {currentTarget && currentProgression && currentProgression.action !== 'manual' && (
          <div className={`rounded-lg border px-3 py-2 text-xs ${progressionBadgeColor[currentProgression.action] ?? ''}`}>
            <span className="font-semibold capitalize">{currentProgression.action}</span>
            <span className="mx-1.5 opacity-40">·</span>
            <span>{currentProgression.reasoning}</span>
          </div>
        )}

        {/* Exercise notes */}
        {currentExerciseNotes.length > 0 && (
          <div className="space-y-1">
            {currentExerciseNotes.map(n => (
              <div key={n.id} className="rounded-lg border border-blue-800/40 bg-blue-900/20 px-3 py-2 text-xs text-blue-300">
                {n.content}
              </div>
            ))}
          </div>
        )}

        <div className="space-y-2">
        {/* Weight control */}
        <div className="rounded-xl bg-surface-raised px-3 py-2">
          <div className="flex items-center justify-between gap-1">
            <span className="text-zinc-300 text-sm">{gear === 'bodyweight' ? 'Added' : gear === 'dumbbell' ? 'Per DB' : 'Weight'} ({units})</span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setWeight(Math.max(0, roundToIncrement(weight - weightIncrement, weightIncrement)))}
                aria-label="Decrease weight"
                className="w-11 h-11 rounded-full bg-surface-overlay flex items-center justify-center text-xl font-bold active:bg-surface"
              >−</button>
              <input
                type="number"
                inputMode="decimal"
                pattern="[0-9]*\.?[0-9]*"
                min={0}
                max={maxWeight}
                step="any"
                onFocus={e => e.target.select()}
                value={weight}
                onChange={e => setWeight(+e.target.value)}
                aria-label="Weight"
                className="w-20 text-center text-2xl font-bold bg-transparent text-white"
              />
              <button
                onClick={() => setWeight(Math.min(maxWeight ?? Infinity, roundToIncrement(weight + weightIncrement, weightIncrement)))}
                disabled={maxWeight != null && weight >= maxWeight}
                aria-label="Increase weight"
                className="w-11 h-11 rounded-full bg-surface-overlay flex items-center justify-center text-xl font-bold active:bg-surface"
              >+</button>
            </div>
          </div>
          {maxWeight != null && weight > maxWeight && <p role="alert" className="text-amber-300 text-sm">Maximum 70 lb (31.75 kg) per dumbbell.</p>}
        </div>

        <div className="rounded-xl bg-surface-raised px-3 py-2">
          <div className="flex items-center justify-between">
            <span className="text-zinc-300 text-sm">{timed ? 'Seconds' : 'Reps'}</span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setReps(Math.max(0, reps - 1))}
                aria-label="Decrease reps"
                className="w-11 h-11 rounded-full bg-surface-overlay flex items-center justify-center text-xl font-bold active:bg-surface"
              >−</button>
              <input
                type="number"
                inputMode="numeric"
                pattern="[0-9]*"
                min={1}
                onFocus={e => e.target.select()}
                value={reps}
                onChange={e => setReps(+e.target.value)}
                aria-label={timed ? 'Seconds' : 'Reps'}
                className="w-20 text-center text-2xl font-bold bg-transparent text-white"
              />
              <button
                onClick={() => setReps(reps + 1)}
                aria-label="Increase reps"
                className="w-11 h-11 rounded-full bg-surface-overlay flex items-center justify-center text-xl font-bold active:bg-surface"
              >+</button>
            </div>
          </div>
        </div>
        </div>

        {/* Set type selector */}
        <div className="flex flex-wrap gap-1 justify-center">
          {(['working', 'warmup', 'drop', 'failure'] as const).map(t => (
            <button
              key={t}
              aria-pressed={t === setType}
              onClick={() => setSetType(t)}
              className={`px-2 min-h-10 rounded-full text-xs font-medium transition-colors ${
                setType === t
                  ? t === 'warmup' ? 'bg-amber-900/50 text-amber-300 border border-amber-700/60'
                  : t === 'drop' ? 'bg-cyan-900/50 text-cyan-300 border border-cyan-700/60'
                  : t === 'failure' ? 'bg-red-900/50 text-red-300 border border-red-700/60'
                  : 'bg-brand/20 text-brand-light border border-brand/40'
                  : 'bg-surface-overlay text-zinc-500 border border-transparent'
              }`}
            >
              {t === 'warmup' ? 'Warm-up' : t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>

        {/* Auto warm-up suggestion */}
        {currentSets.length === 0 && !!currentTarget?.targetWeight && currentTarget.setType === 'working' && warmupSuggestion != null && currentTarget.targetWeight >= weightIncrement * 8 && (
          <button
            onClick={() => {
              setSetType('warmup');
              setWeight(warmupSuggestion);
              setReps(Math.min(10, currentTarget.targetRepMax));
            }}
            className="w-full text-center text-xs text-amber-400 py-2 rounded-lg border border-amber-800/30 bg-amber-900/10"
          >
            Suggest warm-up: {formatWeight(warmupSuggestion, units)} × {Math.min(10, currentTarget.targetRepMax)} reps
          </button>
        )}

        {!validSet && <p role="alert" className="text-amber-300 text-sm">Enter a positive whole rep count and a valid weight.</p>}

        {/* Completed sets for current exercise */}
        {currentSets.length > 0 && (
          <Card>
            <h3 className="text-sm text-zinc-400 mb-2">Completed</h3>
            <div className="space-y-1">
              {currentSets.map((s, i) => (
                <div key={s.id} className="flex justify-between text-sm">
                  <span className="text-zinc-400">
                    Set {i + 1}
                    {s.setType !== 'working' && (
                      <span className={`ml-1.5 text-xs ${
                        s.setType === 'warmup' ? 'text-amber-400' :
                        s.setType === 'drop' ? 'text-cyan-400' :
                        s.setType === 'failure' ? 'text-red-400' : 'text-zinc-500'
                      }`}>({s.setType})</span>
                    )}
                  </span>
                  <span>{s.actualWeight ? formatWeight(s.actualWeight, units) + ' × ' + s.actualReps : s.actualReps + ' reps'}</span>
                </div>
              ))}
            </div>
          </Card>
        )}

      </div>

      <footer className="shrink-0 bg-surface border-t border-white/10 px-3 pt-2 pb-[calc(.5rem+env(safe-area-inset-bottom))]">
        {!!restTimerTarget && lastSetCompletedAt && !allSetsComplete && (
          <RestTimer targetSeconds={restTimerTarget} startedAt={lastSetCompletedAt}
            adjustSeconds={restTimerAdjustSeconds} onAdjust={adjustRestTimer} onDismiss={dismissRestTimer} />
        )}
        {!currentTarget && currentTargets.length > 0 && (
          <Button className="w-full mb-2" onClick={() => nextIndex < 0 ? setShowFinish(true) : goToExercise(nextIndex)}>
            {nextIndex < 0 ? 'Finish workout' : 'Next · ' + exerciseNames.get(exerciseInstances[nextIndex]!.exerciseId)}
          </Button>
        )}
        <div className="flex gap-2">
          <Button size="sm" aria-label="Previous exercise" variant="secondary" onClick={prevExercise} disabled={currentExerciseIndex === 0}>←</Button>
          <Button className={`flex-1 ${setFlash ? 'brightness-125' : ''}`}
            variant={!currentTarget && currentTargets.length ? 'secondary' : 'primary'}
            onClick={handleCompleteSet} disabled={!validSet || setFlash}>
            {setFlash ? '✓ Logged' : !currentTarget && currentTargets.length ? 'Log extra set' :
              setType === 'working' ? 'Complete Set' : 'Log ' + (setType === 'warmup' ? 'warm-up' : setType) + ' set'}
          </Button>
          <Button size="sm" aria-label="Next exercise" variant="secondary" onClick={nextExercise} disabled={currentExerciseIndex === exerciseInstances.length - 1}>→</Button>
        </div>
      </footer>

      <Modal open={showOptions} onClose={() => setShowOptions(false)} title="Workout options">
        <div className="grid gap-2">
          <Button onClick={handlePause} disabled={!hasReps}>Finish later</Button>
          {!hasReps && <p className="text-xs text-zinc-400">Log a rep to save a paused workout in History.</p>}
          <Button variant="secondary" onClick={() => { setShowOptions(false); setShowAddExercise(true); }}>Add exercise</Button>
          <Button variant="secondary" disabled={currentSets.length > 0} onClick={() => { setShowOptions(false); setShowSubstitute(true); }}>Substitute exercise</Button>
          {currentSets.length > 0 && <p className="text-xs text-zinc-400">Add another exercise to keep your logged sets on this one.</p>}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" size="sm" disabled={currentExerciseIndex === 0}
              onClick={() => { setShowOptions(false); reorderExercises(currentExerciseIndex, currentExerciseIndex - 1); }}>Move earlier</Button>
            <Button variant="secondary" size="sm" disabled={currentExerciseIndex === exerciseInstances.length - 1}
              onClick={() => { setShowOptions(false); reorderExercises(currentExerciseIndex, currentExerciseIndex + 1); }}>Move later</Button>
          </div>
          <Button variant="ghost" disabled={exerciseInstances.length <= 1} onClick={() => { setShowOptions(false); setShowRemove(true); }}>Remove exercise</Button>
          <Button variant="ghost" className="text-red-400" onClick={() => { setShowOptions(false); setShowAbandon(true); }}>Abandon workout</Button>
          <Button variant="secondary" onClick={() => setShowOptions(false)}>Cancel</Button>
        </div>
      </Modal>

      <Modal open={showRemove} onClose={() => setShowRemove(false)} title="Remove exercise?">
        <p className="mb-4 text-zinc-300">This removes {exerciseNames.get(currentExercise.exerciseId)} and its {currentSets.length} logged sets from this session.</p>
        <div className="flex gap-2">
          <Button className="flex-1" variant="secondary" onClick={() => setShowRemove(false)}>Cancel</Button>
          <Button className="flex-1" variant="danger" onClick={() => { setShowRemove(false); removeExercise(currentExerciseIndex); }}>Remove</Button>
        </div>
      </Modal>

      {/* Finish modal */}
      <Modal open={showFinish} onClose={() => setShowFinish(false)} title="Finish Workout?">
        <div className="space-y-4">
          <p className="text-zinc-300">
            {allSetsComplete
              ? 'All planned sets complete. Great work!'
              : 'Some sets are incomplete. Finish anyway?'}
          </p>
          <div className="text-sm text-zinc-400">
            <p>{completedSets.length} sets logged · {formatTime(elapsed)}</p>
          </div>
          <textarea
            placeholder="Post-workout note (optional)..."
            value={postNote}
            onChange={e => setPostNote(e.target.value)}
            className="w-full bg-surface-overlay rounded-lg p-3 text-sm text-white placeholder-zinc-500 resize-none h-20"
          />
          <div className="flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setShowFinish(false)}>Cancel</Button>
            <Button className="flex-1" onClick={handleFinish}>Finish</Button>
          </div>
        </div>
      </Modal>

      {/* Abandon modal */}
      <Modal open={showAbandon} onClose={() => setShowAbandon(false)} title="Abandon Workout?">
        <div className="space-y-4">
          <p className="text-zinc-300">
            {hasReps ? 'Logged sets stay in History. You can resume later. Abandoned workouts are excluded from progress.' : 'No reps logged. This session will stay out of History.'}
          </p>
          <div className="flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setShowAbandon(false)}>Cancel</Button>
            <Button variant="danger" className="flex-1" onClick={handleAbandon}>Abandon</Button>
          </div>
        </div>
      </Modal>

      {/* Substitute exercise modal */}
      <ExercisePickerModal
        open={showSubstitute}
        onClose={() => setShowSubstitute(false)}
        title="Substitute Exercise"
        onSelect={async (newExerciseId) => {
          await substituteExercise(currentExerciseIndex, newExerciseId);
          const ex = await exercisesRepo.getExercise(newExerciseId);
          if (ex) {
            setExerciseNames(prev => new Map(prev).set(newExerciseId, ex.name));
          }
          setShowSubstitute(false);
        }}
      />

      <ExercisePickerModal
        open={showAddExercise}
        onClose={() => setShowAddExercise(false)}
        title="Add Exercise"
        onSelect={async (exerciseId) => {
          await addExercise(exerciseId);
          setShowAddExercise(false);
        }}
      />
    </div>
  );
}

function formatPRType(type: PersonalRecord['type']): string {
  switch (type) {
    case 'weight': return 'Weight';
    case 'reps': return 'Reps';
    case 'volume': return 'Volume';
    case 'estimated_1rm': return 'Est. 1RM';
    case 'reps_at_weight': return 'Reps@Weight';
  }
}

function formatPRValue(pr: PersonalRecord, units: WeightUnit): string {
  switch (pr.type) {
    case 'weight': return formatWeight(pr.value, units);
    case 'reps': return `${pr.value} reps`;
    case 'volume': return formatVolume(pr.value, units);
    case 'estimated_1rm': return formatWeight(pr.value, units);
    case 'reps_at_weight': return `${pr.reps} @ ${formatWeight(pr.weight ?? 0, units)}`;
  }
}

function deduplicatePRsForDisplay(prs: PersonalRecord[]): PersonalRecord[] {
  const seen = new Map<string, PersonalRecord>();
  for (const pr of prs) {
    if (pr.type === 'reps_at_weight') continue;
    const key = `${pr.exerciseId}_${pr.type}`;
    const existing = seen.get(key);
    if (!existing || pr.value > existing.value) {
      seen.set(key, pr);
    }
  }
  return Array.from(seen.values());
}

