import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

export default function Toast() {
  const { toast, dismissToast } = useApp();
  if (!toast) return null;
  const Icon = toast.tone === 'error' ? AlertCircle : toast.tone === 'info' ? Info : CheckCircle2;

  return (
    <div className={`toast toast--${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'} key={toast.id}>
      <Icon size={19} strokeWidth={2.3} />
      <span>{toast.message}</span>
      <button type="button" onClick={dismissToast} aria-label="Dismiss notification">
        <X size={15} />
      </button>
    </div>
  );
}
