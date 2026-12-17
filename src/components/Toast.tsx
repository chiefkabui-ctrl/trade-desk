import { useStore } from '../store';

export function Toast() {
  const toast = useStore((s) => s.toast);
  if (!toast) return null;
  return (
    <div className={`toast ${toast.kind === 'err' ? 'toast-err' : ''}`} key={toast.id}>
      {toast.text}
    </div>
  );
}
