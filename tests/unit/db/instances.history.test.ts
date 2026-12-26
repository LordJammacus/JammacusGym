import { describe, it, expect, beforeEach } from 'vitest';
import { makeCompletedSet } from '../engines/progression/helpers';
import { db } from '@/db/database';
import { getHistoryWorkouts } from '@/db/repositories/instances';
import type { WorkoutInstance } from '@/types/entities';

function instance(
  id: string,
  status: WorkoutInstance['status'],
  startedAt: string,
): WorkoutInstance {
  return {
    id,
    workoutTemplateId: 'tmpl-1',
    programId: null,
    trainingBlockId: null,
    templateName: id,
    goal: 'hypertrophy',
    status,
    startedAt,
    completedAt: status === 'in_progress' || status === 'paused' ? null : startedAt,
    durationSeconds: 600,
    notes: '',
    createdAt: startedAt,
  };
}

async function log(id: string, reps: number, weight = 0) {
  await db.workoutExerciseInstances.put({
    id: 'ei-' + id, workoutInstanceId: id, exerciseId: 'ex-pullup', orderIndex: 0,
    templateExerciseId: null, originalExerciseId: null, supersetGroup: null, restSecondsTarget: 90, notes: '',
  });
  await db.completedSets.add(makeCompletedSet({
    workoutExerciseInstanceId: 'ei-' + id, actualReps: reps, actualWeight: weight,
  }));
}

describe('getHistoryWorkouts', () => {
  beforeEach(async () => {
    await db.workoutInstances.clear();
    await db.workoutExerciseInstances.clear();
    await db.completedSets.clear();
  });

  it('hides empty and zero-rep sessions regardless of status or load, without deleting them', async () => {
    for (const status of ['paused', 'abandoned', 'in_progress', 'completed'] as const) {
      await db.workoutInstances.add(instance(status, status, '2026-08-17T10:00:00.000Z'));
      expect(await getHistoryWorkouts()).toEqual([]);
      await log(status, 0, 80);
      expect(await getHistoryWorkouts()).toEqual([]);
    }
    await log('paused', 1);
    expect((await getHistoryWorkouts()).map(w => w.id)).toEqual(['paused']);
    expect(await db.workoutInstances.count()).toBe(4);
  });

  it('pins unfinished sessions above completed history', async () => {
    await db.workoutInstances.bulkPut([
      instance('done', 'completed', '2026-08-16T12:00:00.000Z'),
      instance('paused', 'paused', '2026-08-15T10:00:00.000Z'),
      instance('old', 'abandoned', '2026-08-14T10:00:00.000Z'),
    ]);

    await log('done', 6);
    await log('paused', 3);
    await log('old', 1);
    const history = await getHistoryWorkouts();
    expect(history.map(w => w.id)).toEqual(['paused', 'done', 'old']);
  });
});
