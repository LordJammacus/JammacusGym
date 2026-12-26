import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { useWorkoutStore } from './stores/workoutStore';
import { seedDatabase } from './db/seed';
import './index.css';

seedDatabase().then(() => useWorkoutStore.getState().restoreWorkout()).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
