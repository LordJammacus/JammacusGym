import { useNavigate } from 'react-router-dom';
import { Button, Modal } from '@/components/ui';

export function ResumeConflictModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();

  return (
    <Modal open={open} onClose={onClose} title="Workout already in progress">
      <div className="space-y-4">
        <p className="text-zinc-300">
          Finish or save your current workout for later before picking this one up.
        </p>
        <div className="flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={onClose}>OK</Button>
          <Button className="flex-1" onClick={() => navigate('/workout/active')}>
            Go to current
          </Button>
        </div>
      </div>
    </Modal>
  );
}
