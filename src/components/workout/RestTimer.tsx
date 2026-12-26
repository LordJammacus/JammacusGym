import { useState, useEffect } from 'react';
import { cancelRestAlert, prepareRestAlerts, scheduleRestAlert } from '@/utils/restAlert';

interface RestTimerProps {
  targetSeconds: number;
  startedAt: number;
  adjustSeconds?: number;
  onAdjust?: (deltaSeconds: number) => void;
  onDismiss: () => void;
}

export function RestTimer({
  targetSeconds,
  startedAt,
  adjustSeconds = 15,
  onAdjust,
  onDismiss,
}: RestTimerProps) {
  const [remaining, setRemaining] = useState(() => {
    const elapsed = Math.floor((Date.now() - startedAt) / 1000);
    return targetSeconds - elapsed;
  });

  useEffect(() => {
    scheduleRestAlert(startedAt + targetSeconds * 1000);
    return () => cancelRestAlert();
  }, [startedAt, targetSeconds]);

  useEffect(() => {
    const tick = () => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      setRemaining(targetSeconds - elapsed);
    };

    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [startedAt, targetSeconds]);

  const isOvertime = remaining <= 0;
  const displaySeconds = Math.abs(remaining);
  const minutes = Math.floor(displaySeconds / 60);
  const secs = displaySeconds % 60;

  const progress = targetSeconds > 0
    ? Math.min(1, (targetSeconds - remaining) / targetSeconds)
    : 1;

  return (
    <div className="mb-2">
      <div className="flex items-center justify-between gap-1">
        <div className={isOvertime ? 'text-emerald-400' : 'text-white'}>
          <p className="text-xs">{isOvertime ? 'Ready' : 'Rest'}</p>
          <p className="text-xl font-bold tabular-nums">{isOvertime && '+'}{minutes}:{secs.toString().padStart(2, '0')}</p>
        </div>
        {onAdjust && [-adjustSeconds, adjustSeconds].map(delta => (
          <button key={delta} aria-label={`${delta > 0 ? 'Add' : 'Subtract'} ${adjustSeconds} seconds`}
            onClick={() => { prepareRestAlerts(); onAdjust(delta); }}
            className="min-w-11 h-11 px-2 rounded-lg bg-surface-overlay text-sm">
            {delta > 0 ? '+' : ''}{delta}s
          </button>
        ))}
        <button className="min-h-11 px-2 text-sm text-brand-light" onClick={onDismiss}>
          {isOvertime ? 'Dismiss' : 'Skip rest'}
        </button>
      </div>
      <div className="mt-1 h-1 bg-white/10 rounded-full overflow-hidden">
        <div className={`h-full transition-all ${isOvertime ? 'bg-emerald-400' : 'bg-brand'}`} style={{ width: progress * 100 + '%' }} />
      </div>
    </div>
  );
}
