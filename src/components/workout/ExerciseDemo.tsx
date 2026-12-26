import { useRef, useState } from 'react';
import { EXERCISES } from '@/constants/exercises';
import cues from '@/constants/formCues.json';
import { Button, Modal } from '@/components/ui';

function getGuide(exerciseId: string) {
  const name = EXERCISES.find(ex => ex.id === exerciseId)?.name;
  const key = exerciseId.slice(3);
  const cue = cues[key as keyof typeof cues];
  return name && cue ? { key, name, cue } : undefined;
}

export function DemoButton({ exerciseId }: { exerciseId: string }) {
  const [open, setOpen] = useState(false);
  const guide = getGuide(exerciseId);
  if (!guide) return null;
  return (
    <>
      <button type="button" className="inline-flex gap-1.5 items-center shrink-0 min-h-11 px-3 text-blue-300 text-sm font-medium bg-blue-400/10 rounded-xl"
        aria-label={'Show ' + guide.name + ' demo'} onClick={() => setOpen(true)}>
        <svg width="12" height="14" viewBox="0 0 12 14" aria-hidden="true"><path fill="currentColor" d="M1 1L11 7L1 13Z" /></svg>
        Demo
      </button>
      {open && <Modal title={guide.name} open={open} onClose={() => setOpen(false)}>
        <ExerciseDemo exerciseId={exerciseId} />
        <Button className="w-full mt-4" onClick={() => setOpen(false)}>Done</Button>
      </Modal>}
    </>
  );
}

export function ExerciseDemo({ exerciseId }: { exerciseId: string }) {
  const guide = getGuide(exerciseId);
  const [playing, setPlaying] = useState(() => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const [failed, setFailed] = useState(false);
  const still = useRef<HTMLCanvasElement>(null);
  const image = useRef<HTMLImageElement>(null);
  if (!guide) return null;

  function freeze() {
    if (image.current?.naturalWidth) still.current?.getContext('2d')?.drawImage(image.current, 0, 0);
  }

  return (
    <div className="space-y-3">
      {!failed && <div className="relative overflow-hidden rounded-xl bg-[#101827]">
        <img ref={image} width={360} height={260} className={playing ? 'w-full' : 'invisible w-full'}
          src={import.meta.env.BASE_URL + 'demos/' + guide.key + '.gif'} alt={guide.name + ' movement demonstration'}
          onLoad={freeze} onError={() => setFailed(true)} />
        <canvas aria-hidden ref={still} width={360} height={260} className={playing ? 'hidden' : 'absolute inset-0 w-full'} />
        <button className="absolute bottom-1 right-1 rounded-lg bg-black/60 min-h-11 px-3 text-xs"
          onClick={() => { if (playing) freeze(); setPlaying(!playing); }}>{playing ? 'Pause' : 'Play'}</button>
      </div>}
      <p className="text-sm text-zinc-200 leading-relaxed">{guide.cue}</p>
    </div>
  );
}
