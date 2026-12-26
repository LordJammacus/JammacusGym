import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { WorkoutInstance, WorkoutExerciseInstance, CompletedSet, SetTarget } from '@/types/entities';
import type { PersonalRecord } from '@/types/analytics';
import type { ProgressionResult } from '@/engines/progression/types';
import * as instancesRepo from '@/db/repositories/instances';
import * as workoutsRepo from '@/db/repositories/workouts';
import * as prRepo from '@/db/repositories/personalRecords';
import { detectPersonalRecords } from '@/engines/analytics/records';
import { db } from '@/db/database';
import { findResumeCursor, plannedSetsDone } from '@/utils/workoutResume';

export type ResumeWorkoutResult = 'ok' | 'already_active' | 'active_conflict' | 'not_found';

interface SetInput {
  weight: number;
  reps: number;
  rir: number | null;
  setType: CompletedSet['setType'];
}

interface WorkoutState {
  instance: WorkoutInstance | null;
  exerciseInstances: WorkoutExerciseInstance[];
  completedSets: CompletedSet[];
  setTargets: SetTarget[][];
  progressionResults: (ProgressionResult | null)[];
  currentExerciseIndex: number;
  currentSetIndex: number;
  workoutStartTime: number | null;
  lastSetCompletedAt: number | null;
  restTimerTarget: number | null;
  exerciseStartTime: number | null;

  startWorkout: (
    instance: WorkoutInstance,
    exerciseInstances: WorkoutExerciseInstance[],
    setTargets: SetTarget[][],
  ) => Promise<void>;
  setProgressionResults: (results: (ProgressionResult | null)[]) => void;
  completeSet: (input: SetInput) => Promise<void>;
  nextExercise: () => void;
  prevExercise: () => void;
  goToExercise: (index: number) => void;
  addSet: () => void;
  finishWorkout: () => Promise<void>;
  abandonWorkout: () => Promise<void>;
  pauseWorkout: () => Promise<void>;
  resumeWorkout: (instanceId: string) => Promise<ResumeWorkoutResult>;
  restoreWorkout: () => Promise<boolean>;
  dismissRestTimer: () => void;
  adjustRestTimer: (deltaSeconds: number) => void;
  substituteExercise: (exerciseIndex: number, newExerciseId: string) => Promise<void>;
  addExercise: (exerciseId: string) => Promise<void>;
  reorderExercises: (fromIndex: number, toIndex: number) => Promise<void>;
  removeExercise: (exerciseIndex: number) => Promise<void>;
  newPRs: PersonalRecord[];
  dismissPRs: () => void;
  reset: () => void;
}

const initialState = {
  instance: null,
  exerciseInstances: [],
  completedSets: [],
  setTargets: [],
  progressionResults: [],
  currentExerciseIndex: 0,
  currentSetIndex: 0,
  workoutStartTime: null,
  lastSetCompletedAt: null,
  restTimerTarget: null,
  exerciseStartTime: null,
  newPRs: [] as PersonalRecord[],
};

export const useWorkoutStore = create<WorkoutState>()(
  persist(
    (set, get) => ({
      ...initialState,

      startWorkout: async (instance, exerciseInstances, setTargets) => {
        const stored = { ...instance, sessionSetTargets: setTargets };
        await db.transaction('rw', [db.workoutInstances, db.workoutExerciseInstances], async () => {
          await instancesRepo.createWorkoutInstance(stored);
          await instancesRepo.createExerciseInstances(exerciseInstances);
        });

        const now = Date.now();
        set({
          instance: stored,
          exerciseInstances,
          setTargets,
          progressionResults: [],
          completedSets: [],
          currentExerciseIndex: 0,
          currentSetIndex: 0,
          workoutStartTime: now,
          lastSetCompletedAt: null,
          restTimerTarget: null,
          exerciseStartTime: now,
        });
      },

      setProgressionResults: (results) => {
        set({ progressionResults: results });
      },

      completeSet: async (input) => {
        const state = get();
        if (!state.instance || !Number.isInteger(input.reps) || input.reps <= 0 ||
            !Number.isFinite(input.weight) || input.weight < 0) return;

        const exerciseInstance = state.exerciseInstances[state.currentExerciseIndex];
        if (!exerciseInstance) return;

        const exerciseSets = state.completedSets.filter(
          s => s.workoutExerciseInstanceId === exerciseInstance.id,
        );
        const targets = state.setTargets[state.currentExerciseIndex];
        const index = plannedSetsDone(exerciseSets, targets ?? []);
        const extraWarmup = input.setType === 'warmup' && targets?.[index]?.setType !== 'warmup';
        const currentTarget = extraWarmup ? undefined : targets?.[index];

        const now = Date.now();
        const actualRestSeconds = state.lastSetCompletedAt
          ? Math.round((now - state.lastSetCompletedAt) / 1000)
          : null;

        const completedSet: CompletedSet = {
          id: crypto.randomUUID(),
          workoutExerciseInstanceId: exerciseInstance.id,
          orderIndex: exerciseSets.length,
          setType: input.setType,
          targetWeight: currentTarget?.targetWeight ?? null,
          targetRepMin: currentTarget?.targetRepMin ?? null,
          targetRepMax: currentTarget?.targetRepMax ?? null,
          targetRir: currentTarget?.targetRir ?? null,
          actualWeight: input.weight,
          actualReps: input.reps,
          actualRir: input.rir,
          actualRestSeconds,
          isAdditional: !currentTarget,
          completedAt: new Date().toISOString(),
          notes: '',
        };

        await instancesRepo.addCompletedSet(completedSet);

        const newSets = [...state.completedSets, completedSet];
        const nextSetIndex = exerciseSets.length + 1;

        // For supersets: only show rest timer after last exercise in group
        const supersetGroup = exerciseInstance.supersetGroup;
        let shouldShowRest = true;
        if (supersetGroup) {
          const groupMembers = state.exerciseInstances.filter(ei => ei.supersetGroup === supersetGroup);
          const currentGroupIdx = groupMembers.findIndex(ei => ei.id === exerciseInstance.id);
          if (currentGroupIdx < groupMembers.length - 1) {
            shouldShowRest = false;
          }
        }

        set({
          completedSets: newSets,
          currentSetIndex: nextSetIndex,
          lastSetCompletedAt: now,
          restTimerTarget: shouldShowRest ? exerciseInstance.restSecondsTarget : null,
        });
      },

      nextExercise: () => {
        const state = get();
        if (state.currentExerciseIndex < state.exerciseInstances.length - 1) {
          const nextIdx = state.currentExerciseIndex + 1;
          const exerciseInstance = state.exerciseInstances[nextIdx];
          const setsForNext = state.completedSets.filter(
            s => s.workoutExerciseInstanceId === exerciseInstance?.id,
          );
          set({ currentExerciseIndex: nextIdx, currentSetIndex: setsForNext.length, exerciseStartTime: Date.now() });
        }
      },

      prevExercise: () => {
        const state = get();
        if (state.currentExerciseIndex > 0) {
          const prevIdx = state.currentExerciseIndex - 1;
          const exerciseInstance = state.exerciseInstances[prevIdx];
          const setsForPrev = state.completedSets.filter(
            s => s.workoutExerciseInstanceId === exerciseInstance?.id,
          );
          set({ currentExerciseIndex: prevIdx, currentSetIndex: setsForPrev.length, exerciseStartTime: Date.now() });
        }
      },

      goToExercise: (index) => {
        const state = get();
        const exerciseInstance = state.exerciseInstances[index];
        if (exerciseInstance) {
          const setsForEx = state.completedSets.filter(
            s => s.workoutExerciseInstanceId === exerciseInstance.id,
          );
          set({ currentExerciseIndex: index, currentSetIndex: setsForEx.length, exerciseStartTime: Date.now() });
        }
      },

      addSet: () => {
        // Adding a set just means we allow logging beyond the target count
        // The actual set is created when completeSet is called
      },

      finishWorkout: async () => {
        const state = get();
        if (!state.instance) return;

        const now = new Date().toISOString();
        const durationSeconds = state.workoutStartTime
          ? Math.round((Date.now() - state.workoutStartTime) / 1000)
          : null;

        await instancesRepo.updateWorkoutInstance(state.instance.id, {
          status: 'completed',
          completedAt: now,
          durationSeconds,
        });

        // Persist progression-adjusted targets back to the template
        for (let i = 0; i < state.exerciseInstances.length; i++) {
          const ei = state.exerciseInstances[i]!;
          const targets = state.setTargets[i];
          if (ei.templateExerciseId && !ei.originalExerciseId && targets && targets.length > 0 &&
              state.completedSets.some(s => s.workoutExerciseInstanceId === ei.id && s.setType !== 'warmup' && s.actualReps > 0)) {
            const updated = targets.map(t => ({
              ...t,
              templateExerciseId: ei.templateExerciseId!,
            }));
            await workoutsRepo.replaceSetTargets(ei.templateExerciseId, updated);
          }
        }

        // PR detection
        const existingRecords = await prRepo.getAllRecords();
        const detectedPRs = detectPersonalRecords(
          state.completedSets,
          state.exerciseInstances,
          existingRecords,
          state.instance.id,
        );
        if (detectedPRs.length > 0) {
          await prRepo.saveRecords(detectedPRs);
        }

        set({ ...initialState, newPRs: detectedPRs });
      },

      dismissPRs: () => {
        set({ newPRs: [] });
      },

      abandonWorkout: async () => {
        const state = get();
        if (!state.instance) return;

        const durationSeconds = state.workoutStartTime
          ? Math.round((Date.now() - state.workoutStartTime) / 1000)
          : null;

        await instancesRepo.updateWorkoutInstance(state.instance.id, {
          status: 'abandoned',
          completedAt: new Date().toISOString(),
          durationSeconds,
          sessionSetTargets: state.setTargets,
        });

        set(initialState);
      },

      pauseWorkout: async () => {
        const state = get();
        if (!state.instance) return;

        const durationSeconds = state.workoutStartTime
          ? Math.round((Date.now() - state.workoutStartTime) / 1000)
          : null;

        await instancesRepo.updateWorkoutInstance(state.instance.id, {
          status: 'paused',
          completedAt: null,
          durationSeconds,
          sessionSetTargets: state.setTargets,
        });

        set(initialState);
      },

      resumeWorkout: async (instanceId) => {
        const current = get().instance;
        if (current?.id === instanceId) return 'already_active';
        if (current) return 'active_conflict';

        const instance = await instancesRepo.getWorkoutInstance(instanceId);
        if (!instance) return 'not_found';

        const exerciseInstances = await instancesRepo.getExerciseInstances(instanceId);
        const completedSets = await instancesRepo.getAllCompletedSetsForWorkout(instanceId);
        const setTargets = await instancesRepo.resolveSessionSetTargets(instance, exerciseInstances);
        const { exerciseIndex, setIndex } = findResumeCursor(exerciseInstances, completedSets, setTargets);

        const resumed = {
          ...instance,
          status: 'in_progress' as const,
          completedAt: null,
          sessionSetTargets: setTargets,
        };
        await instancesRepo.updateWorkoutInstance(instanceId, {
          status: 'in_progress',
          completedAt: null,
          sessionSetTargets: setTargets,
        });

        const now = Date.now();
        const priorMs = (instance.durationSeconds ?? 0) * 1000;
        set({
          instance: resumed,
          exerciseInstances,
          completedSets,
          setTargets,
          progressionResults: [],
          currentExerciseIndex: exerciseIndex,
          currentSetIndex: setIndex,
          workoutStartTime: now - priorMs,
          lastSetCompletedAt: null,
          restTimerTarget: null,
          exerciseStartTime: now,
          newPRs: [],
        });
        return 'ok';
      },

      restoreWorkout: async () => {
        const state = get();
        if (!state.instance) return false;

        const existing = await instancesRepo.getWorkoutInstance(state.instance.id);
        if (!existing || existing.status !== 'in_progress') {
          set(initialState);
          return false;
        }
        return true;
      },

      dismissRestTimer: () => {
        set({ restTimerTarget: null });
      },

      adjustRestTimer: (deltaSeconds) => {
        const state = get();
        if (state.restTimerTarget == null) return;
        set({ restTimerTarget: Math.max(0, state.restTimerTarget + deltaSeconds) });
      },

      substituteExercise: async (exerciseIndex, newExerciseId) => {
        const state = get();
        const original = state.exerciseInstances[exerciseIndex];
        if (!original) return;

        const updated = state.exerciseInstances.map((ei, idx) => {
          if (idx !== exerciseIndex) return ei;
          return {
            ...ei,
            originalExerciseId: ei.originalExerciseId ?? ei.exerciseId,
            exerciseId: newExerciseId,
          };
        });

        // Persist the substitution
        const updatedEi = updated[exerciseIndex]!;
        await instancesRepo.updateExerciseInstance(updatedEi.id, {
          exerciseId: newExerciseId,
          originalExerciseId: updatedEi.originalExerciseId,
        });

        set({ exerciseInstances: updated });
      },

      addExercise: async (exerciseId) => {
        const state = get();
        if (!state.instance) return;

        const { exerciseInstance, setTargets } = await instancesRepo.addExerciseToWorkout(
          state.instance.id,
          exerciseId,
          { sessionSetTargets: state.setTargets },
        );

        const setsForNew = state.completedSets.filter(
          s => s.workoutExerciseInstanceId === exerciseInstance.id,
        );

        set({
          instance: { ...state.instance, sessionSetTargets: setTargets },
          exerciseInstances: [...state.exerciseInstances, exerciseInstance],
          setTargets,
          progressionResults: [...state.progressionResults, null],
          currentExerciseIndex: state.exerciseInstances.length,
          currentSetIndex: setsForNew.length,
          exerciseStartTime: Date.now(),
        });
      },

      reorderExercises: async (fromIndex, toIndex) => {
        const state = get();
        if (!state.instance) return;
        if (fromIndex === toIndex) return;
        if (fromIndex < 0 || fromIndex >= state.exerciseInstances.length) return;
        if (toIndex < 0 || toIndex >= state.exerciseInstances.length) return;

        const ordered = [...state.exerciseInstances];
        const [moved] = ordered.splice(fromIndex, 1);
        if (!moved) return;
        ordered.splice(toIndex, 0, moved);

        const currentId = state.exerciseInstances[state.currentExerciseIndex]?.id;
        const { exerciseInstances, setTargets } = await instancesRepo.reorderExerciseInstances(
          state.instance.id,
          ordered.map(ei => ei.id),
          { sessionSetTargets: state.setTargets },
        );

        const progressionResults = exerciseInstances.map(ei => {
          const oldIdx = state.exerciseInstances.findIndex(prev => prev.id === ei.id);
          return oldIdx >= 0 ? (state.progressionResults[oldIdx] ?? null) : null;
        });

        const currentExerciseIndex = currentId
          ? Math.max(0, exerciseInstances.findIndex(ei => ei.id === currentId))
          : 0;
        const currentEi = exerciseInstances[currentExerciseIndex];
        const currentSetIndex = currentEi
          ? state.completedSets.filter(s => s.workoutExerciseInstanceId === currentEi.id).length
          : 0;

        set({
          instance: { ...state.instance, sessionSetTargets: setTargets },
          exerciseInstances,
          setTargets,
          progressionResults,
          currentExerciseIndex,
          currentSetIndex,
        });
      },

      removeExercise: async (exerciseIndex) => {
        const state = get();
        if (!state.instance) return;
        if (state.exerciseInstances.length <= 1) return;
        const target = state.exerciseInstances[exerciseIndex];
        if (!target) return;

        const { exerciseInstances, setTargets } = await instancesRepo.removeExerciseFromWorkout(
          state.instance.id,
          target.id,
          { sessionSetTargets: state.setTargets },
        );

        const completedSets = state.completedSets.filter(
          s => s.workoutExerciseInstanceId !== target.id,
        );
        const progressionResults = exerciseInstances.map(ei => {
          const oldIdx = state.exerciseInstances.findIndex(prev => prev.id === ei.id);
          return oldIdx >= 0 ? (state.progressionResults[oldIdx] ?? null) : null;
        });

        let currentExerciseIndex = state.currentExerciseIndex;
        if (exerciseIndex < currentExerciseIndex) {
          currentExerciseIndex -= 1;
        } else if (exerciseIndex === currentExerciseIndex) {
          currentExerciseIndex = Math.min(exerciseIndex, exerciseInstances.length - 1);
        }
        currentExerciseIndex = Math.max(0, currentExerciseIndex);

        const currentEi = exerciseInstances[currentExerciseIndex];
        const currentSetIndex = currentEi
          ? completedSets.filter(s => s.workoutExerciseInstanceId === currentEi.id).length
          : 0;

        set({
          instance: { ...state.instance, sessionSetTargets: setTargets },
          exerciseInstances,
          setTargets,
          completedSets,
          progressionResults,
          currentExerciseIndex,
          currentSetIndex,
          restTimerTarget: exerciseIndex === state.currentExerciseIndex ? null : state.restTimerTarget,
          exerciseStartTime: Date.now(),
        });
      },

      reset: () => set(initialState),
    }),
    {
      name: 'jammacus-workout-in-progress',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        instance: state.instance,
        exerciseInstances: state.exerciseInstances,
        completedSets: state.completedSets,
        setTargets: state.setTargets,
        progressionResults: state.progressionResults,
        currentExerciseIndex: state.currentExerciseIndex,
        currentSetIndex: state.currentSetIndex,
        workoutStartTime: state.workoutStartTime,
        lastSetCompletedAt: state.lastSetCompletedAt,
        restTimerTarget: state.restTimerTarget,
        exerciseStartTime: state.exerciseStartTime,
        newPRs: state.newPRs,
      }),
    },
  ),
);
