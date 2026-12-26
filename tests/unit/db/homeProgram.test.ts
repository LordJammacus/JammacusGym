import { describe, expect, it } from 'vitest';
import { db } from '@/db/database';
import { seedDatabase } from '@/db/seed';
import { buildHomeProgram, HOME_PROGRAM_ID } from '@/constants/homeProgram';
import { EXERCISES } from '@/constants/exercises';
import cues from '@/constants/formCues.json';
import { homeProgression } from '@/engines/progression/home';
import { makeCompletedSet, makeSettings, makeTargets } from '../engines/progression/helpers';
import { getActiveProgram, determineNextWorkout, setActiveProgram } from '@/db/repositories/programs';

describe('home plan', () => {
  it('keeps three short sessions, early abs and no unwanted equipment or movements', () => {
    const { templates, templateExercises, setTargets } = buildHomeProgram();
    expect(templates).toHaveLength(3);
    for (const template of templates) {
      const moves = templateExercises.filter(te => te.workoutTemplateId === template.id);
      expect(moves).toHaveLength(5);
      expect(moves[1]?.exerciseId).toMatch(/^ex-(ab-wheel|weighted-db-crunch|reverse-crunch)$/);
      expect(setTargets.filter(t => moves.some(m => m.id === t.templateExerciseId))).toHaveLength(12);
      for (const move of moves) {
        expect(move.restSeconds).toBeLessThanOrEqual(90);
        expect(['bodyweight', 'dumbbell']).toContain(EXERCISES.find(e => e.id === move.exerciseId)?.equipment);
        expect(move.exerciseId).not.toMatch(/row|reverse-fly/);
      }
    }
  });

  it('seeds existing installations once without overriding user choices or edits', async () => {
    await seedDatabase();
    expect((await getActiveProgram())?.id).not.toBe(HOME_PROGRAM_ID);
    const first = await determineNextWorkout(HOME_PROGRAM_ID);
    expect(first?.templateId).toBe('tmpl-home-pull');
    await setActiveProgram(HOME_PROGRAM_ID);
    await db.workoutTemplates.update(first!.templateId, { name: 'My pull day' });
    await seedDatabase();
    expect((await getActiveProgram())?.id).toBe(HOME_PROGRAM_ID);
    expect((await db.workoutTemplates.get(first!.templateId))?.name).toBe('My pull day');
    expect(await db.trainingBlocks.where('programId').equals(HOME_PROGRAM_ID).count()).toBe(1);
  });

  it('covers every built-in exercise with a demonstration', () => {
    expect(Object.keys(cues).sort()).toEqual(EXERCISES.map(e => e.id.slice(3)).sort());
  });

  it('requires full sets, caps suggestions and never adds load to a bodyweight move', () => {
    const targets = makeTargets(3, { targetRepMax: 10 });
    const settings = makeSettings({ units: 'lb', weightIncrement: 5 });
    const last = (weight: number) => Array.from({ length: 3 }, () => makeCompletedSet({ actualWeight: weight, actualReps: 10 }));
    expect(homeProgression(targets, last(60).slice(0, 1), true, settings)?.action).toBe('maintain');
    expect(homeProgression(targets, last(67.5), true, settings)?.nextTargets[0]?.targetWeight).toBe(70);
    expect(homeProgression(targets, last(70), true, settings)?.action).toBe('maintain');
    expect(homeProgression(targets, last(31), true, makeSettings())?.nextTargets[0]?.targetWeight).toBe(31.75);
    expect(homeProgression(targets, last(0), false, settings)?.nextTargets[0]?.targetWeight).toBe(0);
  });
});
