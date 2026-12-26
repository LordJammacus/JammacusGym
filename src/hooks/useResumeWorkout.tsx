import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWorkoutStore } from '@/stores/workoutStore';

export function useResumeWorkout() {
  const navigate = useNavigate();
  const resumeWorkout = useWorkoutStore(s => s.resumeWorkout);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  const resume = async (instanceId: string) => {
    setBusyId(instanceId);
    try {
      const result = await resumeWorkout(instanceId);
      if (result === 'active_conflict') {
        setConflict(true);
        return;
      }
      if (result === 'ok' || result === 'already_active') {
        navigate('/workout/active');
      }
    } finally {
      setBusyId(null);
    }
  };

  return {
    resume,
    busyId,
    conflict,
    dismissConflict: () => setConflict(false),
  };
}
