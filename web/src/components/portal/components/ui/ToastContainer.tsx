import { AlertCircle,CheckCircle2,Info,X,XCircle } from 'lucide-react';
import React from 'react';
import { marketplaceStore,useMarketplace } from '../../store/marketplaceStore';

export const ToastContainer: React.FC = () => {
  const { toasts } = useMarketplace();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
      {toasts.map((t) => {
        const isSuccess = t.type === 'success';
        const isError = t.type === 'error';
        const isWarning = t.type === 'warning';

        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-3 p-3.5 bg-white rounded-[10px] border shadow-md transition-all duration-200 animate-in slide-in-from-top-2 ${
              isError
                ? 'border-[var(--danger-border)] text-[var(--danger-fg-hover)]'
                : isWarning
                ? 'border-[var(--accent-border)] text-[var(--warning)]'
                : 'border-[var(--border)] text-[var(--ink)]'
            }`}
          >
            <div className="shrink-0 mt-0.5">
              {isSuccess && <CheckCircle2 className="w-4 h-4 text-[var(--brand-highlight)]" />}
              {isError && <XCircle className="w-4 h-4 text-[var(--danger)]" />}
              {isWarning && <AlertCircle className="w-4 h-4 text-[var(--accent-dash)]" />}
              {!isSuccess && !isError && !isWarning && <Info className="w-4 h-4 text-[var(--brand)]" />}
            </div>

            <div className="flex-1 min-w-0">
              <h4 className="text-xs font-semibold leading-tight">{t.title}</h4>
              {t.message && (
                <p className="text-xs text-[var(--muted)] mt-0.5 leading-normal">{t.message}</p>
              )}
            </div>

            <button
              onClick={() => marketplaceStore.removeToast(t.id)}
              className="shrink-0 text-[var(--border-strong)] hover:text-[var(--ink)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
