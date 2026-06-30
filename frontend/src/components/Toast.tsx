import { AlertCircle, CheckCircle2, X } from "lucide-react";

export interface ToastMessage {
  id: number;
  type: "success" | "error";
  message: string;
}

interface ToastProps {
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
}

export const ToastViewport = ({ toasts, onDismiss }: ToastProps) => (
  <div className="fixed left-3 right-3 top-3 z-[60] flex flex-col gap-2 sm:left-auto sm:w-96">
    {toasts.map((toast) => {
      const Icon = toast.type === "success" ? CheckCircle2 : AlertCircle;
      const tone =
        toast.type === "success"
          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
          : "border-red-200 bg-red-50 text-red-900";

      return (
        <div key={toast.id} className={`flex items-start gap-3 rounded-lg border p-3 shadow-soft ${tone}`}>
          <Icon className="mt-0.5 shrink-0" size={18} aria-hidden="true" />
          <p className="min-w-0 flex-1 text-sm font-medium leading-6">{toast.message}</p>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-md hover:bg-white/70"
            aria-label="ปิดข้อความ"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      );
    })}
  </div>
);
