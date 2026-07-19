import { AlertTriangle, KeyRound, Loader2, X } from "lucide-react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  loading?: boolean;
  confirmLabel?: string;
  loadingLabel?: string;
  tone?: "danger" | "primary";
  confirmDisabled?: boolean;
  verificationCode?: string;
  verificationError?: string;
  onVerificationCodeChange?: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmDialog = ({
  open,
  title,
  description,
  loading,
  confirmLabel = "ยืนยัน",
  loadingLabel = "กำลังดำเนินการ",
  tone = "danger",
  confirmDisabled,
  verificationCode,
  verificationError,
  onVerificationCodeChange,
  onCancel,
  onConfirm
}: ConfirmDialogProps) => {
  if (!open) return null;
  const confirmClass =
    tone === "danger"
      ? "bg-red-600 text-white"
      : "bg-slate-950 text-white";
  const cancel = () => {
    if (!loading) onCancel();
  };
  const canConfirm = !loading && !confirmDisabled;

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-slate-950/45 p-3 sm:items-center sm:justify-center">
      <div className="w-full max-w-md rounded-lg bg-white p-4 shadow-soft">
        <div className="flex items-start gap-3">
          <div className="mt-1 rounded-full bg-red-50 p-2 text-red-600">
            <AlertTriangle size={20} aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-slate-950">{title}</h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">{description}</p>
          </div>
          <button
            type="button"
            onClick={cancel}
            disabled={loading}
            className="grid h-11 w-11 place-items-center rounded-md text-slate-500 hover:bg-slate-100"
            aria-label="ปิด"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {onVerificationCodeChange ? (
          <label className="mt-4 grid gap-1.5">
            <span className="field-label">รหัสยืนยัน Two-Factor</span>
            <div className="relative">
              <KeyRound
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                size={18}
                aria-hidden="true"
              />
              <input
                type="password"
                className="field-input pl-10 tracking-widest"
                value={verificationCode ?? ""}
                onChange={(event) => onVerificationCodeChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && canConfirm) onConfirm();
                }}
                placeholder="กรอกรหัสจากผู้ดูแลระบบ"
                autoComplete="one-time-code"
                autoFocus
              />
            </div>
            {verificationError ? <span className="field-error">{verificationError}</span> : null}
          </label>
        ) : null}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={cancel}
            disabled={loading}
            className="h-12 rounded-md border border-slate-300 text-sm font-semibold text-slate-700 disabled:opacity-50"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading || confirmDisabled}
            className={`inline-flex h-12 items-center justify-center gap-2 rounded-md text-sm font-semibold disabled:opacity-50 ${confirmClass}`}
          >
            {loading ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : null}
            {loading ? loadingLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
