import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

interface FeedbackBannerProps {
  type: 'error' | 'success' | 'info';
  message: string;
  onClose?: () => void;
}

export function FeedbackBanner({ type, message, onClose }: FeedbackBannerProps) {
  const styles = {
    error: 'bg-rose-50 border-rose-200 text-rose-900',
    success: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    info: 'bg-slate-100 border-slate-200 text-slate-800',
  }[type];

  const Icon = type === 'error' ? AlertCircle : type === 'success' ? CheckCircle2 : Info;

  return (
    <div
      role="status"
      className={`rounded-xl border px-4 py-3.5 flex items-start gap-3 text-sm ${styles}`}
    >
      <Icon className="w-5 h-5 shrink-0 mt-0.5" />
      <p className="flex-1 leading-relaxed">{message}</p>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-md opacity-70 hover:opacity-100"
          aria-label="Cerrar mensaje"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
