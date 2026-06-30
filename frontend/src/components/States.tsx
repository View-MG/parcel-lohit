import { AlertCircle, Loader2, PackageOpen, RefreshCw } from "lucide-react";

interface LoadingStateProps {
  label?: string;
}

export const LoadingState = ({ label = "กำลังโหลดข้อมูล" }: LoadingStateProps) => (
  <div className="grid min-h-48 place-items-center rounded-lg border border-dashed border-slate-300 bg-white p-6 text-slate-600">
    <div className="flex items-center gap-2 text-sm font-medium">
      <Loader2 className="animate-spin" size={18} aria-hidden="true" />
      {label}
    </div>
  </div>
);

interface ErrorStateProps {
  message: string;
  onRetry: () => void;
}

export const ErrorState = ({ message, onRetry }: ErrorStateProps) => (
  <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-900">
    <div className="flex items-start gap-3">
      <AlertCircle className="mt-1 shrink-0" size={18} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">โหลดข้อมูลไม่สำเร็จ</p>
        <p className="mt-1 text-sm leading-6">{message}</p>
      </div>
    </div>
    <button
      type="button"
      onClick={onRetry}
      className="mt-4 inline-flex h-11 items-center gap-2 rounded-md bg-red-600 px-4 text-sm font-semibold text-white"
    >
      <RefreshCw size={16} aria-hidden="true" />
      โหลดใหม่
    </button>
  </div>
);

export const EmptyState = ({ label }: { label: string }) => (
  <div className="grid min-h-48 place-items-center rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-slate-500">
    <div>
      <PackageOpen className="mx-auto mb-2" size={28} aria-hidden="true" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  </div>
);
