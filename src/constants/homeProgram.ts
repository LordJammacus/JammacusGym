import type { Program, TrainingBlock, BlockWorkout, WorkoutTemplate, TemplateExercise, SetTarget } from '@/types/entities';

export const HOME_PROGRAM_ID = 'program-home-strength-pump';
export const HOME_NAME = 'Home Strength & Pump';

type Move = [exerciseId: string, sets: number, min: number, max: number, rest: number, cue: string];

const pull: Move = ['ex-pullup', 3, 4, 8, 90, 'Count strict reps. Singles are fine. Finish each set before you need to swing.'];
const bench: Move = ['ex-db-bench', 3, 6, 10, 90, 'Log one dumbbell. Lower slowly, pause near your chest and press up evenly.'];
const raise: Move = ['ex-lateral-raise', 2, 12, 20, 60, 'Keep it light and controlled. Lead with your elbows.'];

const sessions: { id: string; name: string; moves: Move[] }[] = [
  {
    id: 'tmpl-home-pull', name: 'A · Pull-ups & bench',
    moves: [
      pull,
      ['ex-weighted-db-crunch', 2, 10, 15, 60, 'Start unweighted or hold one dumbbell against your chest. Curl your ribs toward your hips.'],
      bench,
      ['ex-goblet-squat', 2, 8, 12, 75, 'One dumbbell held at chest height. Keep your whole foot planted.'],
      raise,
    ],
  },
  {
    id: 'tmpl-home-incline', name: 'B · Incline & arms',
    moves: [
      ['ex-db-incline-bench', 3, 8, 12, 90, 'Use a low incline. Keep your feet planted and wrists over elbows.'],
      ['ex-ab-wheel', 2, 5, 10, 75, 'Kneel and brace. Start with a short rollout. Stop before your lower back arches.'],
      ['ex-chinup', 3, 5, 10, 90, 'Palms toward you. Pull your elbows down and lower under control.'],
      ['ex-db-rdl', 2, 8, 12, 75, 'Soft knees. Push your hips back and keep the weights close to your legs.'],
      ['ex-hammer-curl', 2, 10, 15, 60, 'Thumbs up. Keep your elbows still and lower slowly.'],
    ],
  },
  {
    id: 'tmpl-home-press', name: 'C · Bench & dips',
    moves: [
      bench,
      ['ex-reverse-crunch', 2, 10, 15, 60, 'Curl your hips off the floor without swinging your legs. Lower slowly.'],
      pull,
      ['ex-dips', 2, 6, 12, 90, 'Use stable parallel bars. Stay in a comfortable range. Swap for push-ups if needed.'],
      raise,
    ],
  },
];

export function isHomeWorkout(id?: string | null) {
  return sessions.some(session => session.id === id);
}

export function buildHomeProgram(now = new Date().toISOString()) {
  const program: Program = {
    id: HOME_PROGRAM_ID, name: HOME_NAME, isActive: false, archivedAt: null, createdAt: now, updatedAt: now,
    description: 'Train three nonconsecutive days a week, e.g. Mon, Wed, Fri. Rotate A, B, C. Warm up with easy reps, then leave 1–2 good reps in reserve. Add one clean rep at a time. Once every set hits the top of its range, increase the dumbbells by the smallest available step. At 70 lb per hand or on bodyweight moves, add a pause or slow the lowering phase.',
  };
  const block: TrainingBlock = {
    id: 'block-home-strength-pump', programId: program.id, name: '3 days a week', orderIndex: 0,
    weekCount: 8, goal: 'hypertrophy', notes: 'Leave at least a day between sessions. If you miss one, pick up where you left off.', createdAt: now,
  };
  const templates: WorkoutTemplate[] = [];
  const templateExercises: TemplateExercise[] = [];
  const setTargets: SetTarget[] = [];
  const blockWorkouts: BlockWorkout[] = [];
  sessions.forEach(({ id, name, moves }, day) => {
    templates.push({
      id, name, goal: 'hypertrophy', estimatedDurationMinutes: 30, archivedAt: null, createdAt: now, updatedAt: now,
      notes: 'Short on time? Do the first three exercises. Take extra rest if you need it to keep good form.',
    });
    blockWorkouts.push({ id: 'bw-' + id, trainingBlockId: block.id, workoutTemplateId: id, orderIndex: day, dayOfWeek: null });
    moves.forEach(([exerciseId, sets, min, max, restSeconds, notes], orderIndex) => {
      const templateExerciseId = id + '-' + exerciseId;
      templateExercises.push({
        id: templateExerciseId, workoutTemplateId: id, exerciseId, orderIndex, restSeconds, notes,
        supersetGroup: null, progressionRuleId: null,
      });
      for (let i = 0; i < sets; i++) {
        setTargets.push({
          id: templateExerciseId + '-s' + i, templateExerciseId, orderIndex: i, setType: 'working',
          targetWeight: null, targetRepMin: min, targetRepMax: max, targetRir: i === sets - 1 ? 1 : 2,
        });
      }
    });
  });
  return { program, block, templates, templateExercises, setTargets, blockWorkouts };
}
