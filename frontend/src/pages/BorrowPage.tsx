import {
  Check,
  Clock3,
  History,
  ImageOff,
  Loader2,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  UserRound,
  X
} from "lucide-react";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { api, ApiError } from "../api/client";
import {
  borrowRequestStatuses,
  type BorrowActionResult,
  type BorrowRecord,
  type BorrowRequestStatus,
  type FieldErrors,
  type InventoryItem
} from "../api/types";
import type { Notify } from "../App";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { FilterChip } from "../components/FilterChip";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import { StatusBadge } from "../components/StatusBadge";
import { formatDate, formatDateTime } from "../utils/format";
import { getDisplayImageUrl } from "../utils/image";
import {
  borrowStatusFilters,
  displayBorrowStatus,
  type BorrowStatusDisplay
} from "../utils/inventory";
import {
  borrowStatusFilters,
  displayBorrowStatus,
  type BorrowStatusDisplay
} from "../utils/inventory";
import {
  emptyBorrowForm,
  todayDateValue,
  validateBorrowForm,
  type BorrowFormState
} from "../utils/validation";

interface BorrowPageProps {
  notify: Notify;
}

type ViewMode = "assets" | "history";
type InventoryImageFilter = "ทั้งหมด" | "มีรูป" | "ไม่มีรูป";

const borrowableCondition = "ปกติ";
const inventoryHasImage = (item: InventoryItem) => item.imageUrl.trim().length > 0;

export const BorrowPage = ({ notify }: BorrowPageProps) => {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [borrows, setBorrows] = useState<BorrowRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [view, setView] = useState<ViewMode>("assets");
  const [search, setSearch] = useState("");
  const [assetStatus, setAssetStatus] = useState<BorrowStatusDisplay | "ทั้งหมด">("ทั้งหมด");
  const [assetImageFilter, setAssetImageFilter] = useState<InventoryImageFilter>("ทั้งหมด");
  const [historyStatus, setHistoryStatus] = useState<BorrowRequestStatus | "ทั้งหมด">("ทั้งหมด");
  const [borrowTarget, setBorrowTarget] = useState<InventoryItem | null>(null);
  const [returnTarget, setReturnTarget] = useState<BorrowRecord | null>(null);
  const [form, setForm] = useState<BorrowFormState>(emptyBorrowForm);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [actionKey, setActionKey] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [inventoryData, borrowData] = await Promise.all([
        api.listInventory(),
        api.listBorrow()
      ]);
      setItems(inventoryData);
      setBorrows(borrowData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "โหลดข้อมูลไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeBorrows = useMemo(() => {
    const active = new Map<string, BorrowRecord>();
    for (const borrow of borrows) {
      if (
        !active.has(borrow.inventoryId) &&
        (borrow.status === "รออนุมัติ" || borrow.status === "อนุมัติแล้ว")
      ) {
        active.set(borrow.inventoryId, borrow);
      }
    }
    return active;
  }, [borrows]);

  const filteredItems = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchesSearch =
        !keyword ||
        item.itemName.toLowerCase().includes(keyword) ||
        item.assetNumber.toLowerCase().includes(keyword) ||
        item.currentBorrower.toLowerCase().includes(keyword);
      const matchesStatus =
        assetStatus === "ทั้งหมด" || displayBorrowStatus(item) === assetStatus;
      const matchesImage =
        assetImageFilter === "ทั้งหมด" ||
        (assetImageFilter === "มีรูป" ? inventoryHasImage(item) : !inventoryHasImage(item));
      return matchesSearch && matchesStatus && matchesImage;
    });
  }, [assetImageFilter, assetStatus, items, search]);

  const assetStatusCounts = useMemo(() => {
    const counts: Record<BorrowStatusDisplay | "ทั้งหมด", number> = {
      ทั้งหมด: items.length,
      พร้อมใช้: 0,
      รออนุมัติ: 0,
      ถูกยืม: 0,
      ไม่พร้อมใช้งาน: 0
    };
    for (const item of items) counts[displayBorrowStatus(item)] += 1;
    return counts;
  }, [items]);

  const assetImageCounts = useMemo(
    () => ({
      มีรูป: items.filter(inventoryHasImage).length,
      ไม่มีรูป: items.filter((item) => !inventoryHasImage(item)).length
    }),
    [items]
  );

  const filteredHistory = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return borrows.filter((borrow) => {
      const matchesSearch =
        !keyword ||
        borrow.itemName.toLowerCase().includes(keyword) ||
        borrow.assetNumber.toLowerCase().includes(keyword) ||
        borrow.borrower.toLowerCase().includes(keyword);
      const matchesStatus = historyStatus === "ทั้งหมด" || borrow.status === historyStatus;
      return matchesSearch && matchesStatus;
    });
  }, [borrows, historyStatus, search]);

  const applyResult = (result: BorrowActionResult, isNew = false) => {
    setItems((current) =>
      current.map((item) => (item.id === result.inventory.id ? result.inventory : item))
    );
    setBorrows((current) => {
      if (isNew) return [result.borrow, ...current];
      const exists = current.some((borrow) => borrow.id === result.borrow.id);
      return exists
        ? current.map((borrow) => (borrow.id === result.borrow.id ? result.borrow : borrow))
        : [result.borrow, ...current];
    });
  };

  const updateField = <K extends keyof BorrowFormState>(
    field: K,
    value: BorrowFormState[K]
  ) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: "" }));
  };

  const openBorrowForm = (item: InventoryItem) => {
    setBorrowTarget(item);
    setForm(emptyBorrowForm);
    setErrors({});
  };

  const closeBorrowForm = () => {
    if (submitting) return;
    setBorrowTarget(null);
    setForm(emptyBorrowForm);
    setErrors({});
  };

  const handleBorrowSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!borrowTarget) return;

    const nextErrors = validateBorrowForm(form);
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const result = await api.createBorrow({
        inventoryId: borrowTarget.id,
        borrower: form.borrower.trim(),
        dueDate: form.dueDate,
        note: form.note.trim()
      });
      applyResult(result, true);
      notify("ส่งคำขอยืมแล้ว สถานะพัสดุเปลี่ยนเป็นรออนุมัติ");
      setBorrowTarget(null);
      setForm(emptyBorrowForm);
      setErrors({});
    } catch (err) {
      if (err instanceof ApiError && err.errors) setErrors(err.errors);
      notify(err instanceof Error ? err.message : "ส่งคำขอยืมไม่สำเร็จ", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const runAction = async (
    borrow: BorrowRecord,
    action: "approve" | "reject"
  ) => {
    const key = `${borrow.id}:${action}`;
    setActionKey(key);
    try {
      const result =
        action === "approve"
          ? await api.approveBorrow(borrow.id)
          : await api.rejectBorrow(borrow.id);
      applyResult(result);
      notify(action === "approve" ? "อนุมัติคำขอยืมแล้ว" : "ปฏิเสธคำขอยืมแล้ว");
    } catch (err) {
      notify(err instanceof Error ? err.message : "ดำเนินการไม่สำเร็จ", "error");
    } finally {
      setActionKey("");
    }
  };

  const confirmReturn = async () => {
    if (!returnTarget) return;
    setActionKey(`${returnTarget.id}:return`);
    try {
      const result = await api.returnBorrow(returnTarget.id);
      applyResult(result);
      notify("รับคืนพัสดุแล้ว สถานะกลับเป็นพร้อมใช้");
      setReturnTarget(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : "คืนพัสดุไม่สำเร็จ", "error");
    } finally {
      setActionKey("");
    }
  };

  const borrowUnavailableReason = (item: InventoryItem) => {
    if (item.condition !== borrowableCondition) return `สภาพ ${item.condition} ไม่สามารถยืมได้`;
    if (item.borrowStatus !== "พร้อมใช้") return `พัสดุอยู่ในสถานะ ${item.borrowStatus}`;
    return "";
  };

  return (
    <div className="grid gap-4">
      <section className="border-y border-slate-200 bg-white px-3 py-3 sm:rounded-lg sm:border">
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-1 rounded-md bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setView("assets")}
              aria-pressed={view === "assets"}
              className={`inline-flex h-11 items-center justify-center gap-2 rounded-md text-sm font-semibold ${
                view === "assets" ? "bg-white text-slate-950 shadow-sm" : "text-slate-600"
              }`}
            >
              <Package size={17} aria-hidden="true" />
              รายการพัสดุ
            </button>
            <button
              type="button"
              onClick={() => setView("history")}
              aria-pressed={view === "history"}
              className={`inline-flex h-11 items-center justify-center gap-2 rounded-md text-sm font-semibold ${
                view === "history" ? "bg-white text-slate-950 shadow-sm" : "text-slate-600"
              }`}
            >
              <History size={17} aria-hidden="true" />
              ประวัติการยืม
            </button>
          </div>

          <div className="grid gap-2 sm:grid-cols-[1fr_190px_48px]">
            <div className="relative min-w-0">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                size={18}
                aria-hidden="true"
              />
              <input
                className="field-input pl-10"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={
                  view === "assets" ? "ค้นหาชื่อหรือหมายเลขพัสดุ" : "ค้นหาพัสดุหรือผู้ยืม"
                }
              />
            </div>

            {view === "assets" ? (
              <select
                className="field-input"
                value={assetStatus}
                onChange={(event) =>
                  setAssetStatus(event.target.value as BorrowStatusDisplay | "ทั้งหมด")
                }
                aria-label="กรองสถานะการยืม"
              >
                <option value="ทั้งหมด">ทุกสถานะการยืม</option>
                {borrowStatusFilters.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            ) : (
              <select
                className="field-input"
                value={historyStatus}
                onChange={(event) =>
                  setHistoryStatus(event.target.value as BorrowRequestStatus | "ทั้งหมด")
                }
                aria-label="กรองสถานะคำขอ"
              >
                <option value="ทั้งหมด">ทุกสถานะคำขอ</option>
                {borrowRequestStatuses.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => void loadData()}
              className="icon-button h-12 w-full sm:w-12"
              aria-label="โหลดข้อมูลใหม่"
              title="โหลดข้อมูลใหม่"
            >
              <RefreshCw size={18} aria-hidden="true" />
            </button>
          </div>

          {view === "assets" ? (
            <div className="flex flex-wrap gap-2">
              <FilterChip
                active={assetStatus === "ทั้งหมด" && assetImageFilter === "ทั้งหมด"}
                count={assetStatusCounts["ทั้งหมด"]}
                onClick={() => {
                  setAssetStatus("ทั้งหมด");
                  setAssetImageFilter("ทั้งหมด");
                }}
              >
                ทั้งหมด
              </FilterChip>
              {borrowStatusFilters.map((status) => (
                <FilterChip
                  key={status}
                  active={assetStatus === status}
                  count={assetStatusCounts[status]}
                  onClick={() =>
                    setAssetStatus((current) => (current === status ? "ทั้งหมด" : status))
                  }
                >
                  {status}
                </FilterChip>
              ))}
              <FilterChip
                active={assetImageFilter === "มีรูป"}
                count={assetImageCounts["มีรูป"]}
                onClick={() =>
                  setAssetImageFilter((current) =>
                    current === "มีรูป" ? "ทั้งหมด" : "มีรูป"
                  )
                }
              >
                มีรูป
              </FilterChip>
              <FilterChip
                active={assetImageFilter === "ไม่มีรูป"}
                count={assetImageCounts["ไม่มีรูป"]}
                onClick={() =>
                  setAssetImageFilter((current) =>
                    current === "ไม่มีรูป" ? "ทั้งหมด" : "ไม่มีรูป"
                  )
                }
              >
                ไม่มีรูป
              </FilterChip>
            </div>
          ) : null}
        </div>
      </section>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : view === "assets" ? (
        filteredItems.length === 0 ? (
          <EmptyState label="ไม่พบพัสดุตามเงื่อนไข" />
        ) : (
          <section className="grid gap-3">
            {filteredItems.map((item) => {
              const activeBorrow = activeBorrows.get(item.id);
              const unavailableReason = borrowUnavailableReason(item);
              const actionBusy = actionKey.startsWith(`${activeBorrow?.id}:`);

              return (
                <article
                  key={item.id}
                  className="grid min-w-0 gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-soft"
                >
                  <div className="flex min-w-0 gap-3">
                    <div className="h-24 w-24 shrink-0 overflow-hidden rounded-md bg-slate-100">
                      {item.imageUrl ? (
                        <img
                          src={getDisplayImageUrl(item.imageUrl)}
                          alt={item.itemName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="grid h-full place-items-center text-slate-400">
                          <ImageOff size={24} aria-hidden="true" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="break-all text-xs font-semibold text-slate-500">
                        {item.assetNumber}
                      </p>
                      <h2 className="mt-1 break-words text-base font-bold text-slate-950">
                        {item.itemName}
                      </h2>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <StatusBadge type="inventoryBorrow" value={displayBorrowStatus(item)} />
                        <StatusBadge type="condition" value={item.condition} />
                      </div>
                    </div>
                  </div>

                  {item.currentBorrower ? (
                    <div className="grid grid-cols-[20px_1fr] gap-x-2 gap-y-1 border-t border-slate-100 pt-3 text-sm">
                      <UserRound size={17} className="mt-0.5 text-slate-400" aria-hidden="true" />
                      <p className="min-w-0 break-words font-semibold text-slate-800">
                        {item.currentBorrower}
                      </p>
                      <Clock3 size={17} className="mt-0.5 text-slate-400" aria-hidden="true" />
                      <p className="text-slate-600">
                        กำหนดคืน {item.dueDate ? formatDate(item.dueDate) : "ไม่ได้ระบุ"}
                      </p>
                    </div>
                  ) : null}

                  {item.borrowStatus === "พร้อมใช้" ? (
                    <div className="grid gap-2">
                      <button
                        type="button"
                        onClick={() => openBorrowForm(item)}
                        disabled={Boolean(unavailableReason)}
                        className="inline-flex h-12 items-center justify-center gap-2 rounded-md bg-slate-950 px-4 text-sm font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
                      >
                        <UserRound size={18} aria-hidden="true" />
                        ขอยืมพัสดุ
                      </button>
                      {unavailableReason ? (
                        <p className="text-center text-xs font-medium text-red-600">
                          {unavailableReason}
                        </p>
                      ) : null}
                    </div>
                  ) : item.borrowStatus === "รออนุมัติ" ? (
                    activeBorrow ? (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => void runAction(activeBorrow, "approve")}
                          disabled={Boolean(actionKey)}
                          className="inline-flex h-12 items-center justify-center gap-2 rounded-md bg-emerald-700 px-3 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          {actionKey === `${activeBorrow.id}:approve` ? (
                            <Loader2 size={17} className="animate-spin" aria-hidden="true" />
                          ) : (
                            <Check size={17} aria-hidden="true" />
                          )}
                          อนุมัติ
                        </button>
                        <button
                          type="button"
                          onClick={() => void runAction(activeBorrow, "reject")}
                          disabled={Boolean(actionKey)}
                          className="inline-flex h-12 items-center justify-center gap-2 rounded-md border border-red-300 bg-white px-3 text-sm font-semibold text-red-700 disabled:opacity-50"
                        >
                          {actionKey === `${activeBorrow.id}:reject` ? (
                            <Loader2 size={17} className="animate-spin" aria-hidden="true" />
                          ) : (
                            <X size={17} aria-hidden="true" />
                          )}
                          ปฏิเสธ
                        </button>
                      </div>
                    ) : (
                      <p className="rounded-md bg-red-50 p-3 text-sm font-medium text-red-700">
                        ไม่พบคำขอที่รออนุมัติ กรุณาโหลดข้อมูลใหม่
                      </p>
                    )
                  ) : activeBorrow ? (
                    <button
                      type="button"
                      onClick={() => setReturnTarget(activeBorrow)}
                      disabled={actionBusy}
                      className="inline-flex h-12 items-center justify-center gap-2 rounded-md bg-slate-950 px-4 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      <RotateCcw size={18} aria-hidden="true" />
                      คืนพัสดุ
                    </button>
                  ) : (
                    <p className="rounded-md bg-red-50 p-3 text-sm font-medium text-red-700">
                      ไม่พบรายการยืมที่อนุมัติแล้ว กรุณาโหลดข้อมูลใหม่
                    </p>
                  )}
                </article>
              );
            })}
          </section>
        )
      ) : filteredHistory.length === 0 ? (
        <EmptyState label="ไม่พบประวัติการยืม" />
      ) : (
        <section className="grid gap-3">
          {filteredHistory.map((borrow) => (
            <article
              key={borrow.id}
              className="grid min-w-0 gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-soft"
            >
              <div className="flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-all text-xs font-semibold text-slate-500">
                    {borrow.assetNumber}
                  </p>
                  <h2 className="mt-1 break-words text-base font-bold text-slate-950">
                    {borrow.itemName}
                  </h2>
                </div>
                <StatusBadge type="borrowRequest" value={borrow.status} />
              </div>

              <dl className="grid grid-cols-2 gap-x-3 gap-y-3 border-t border-slate-100 pt-3 text-sm">
                <div className="col-span-2">
                  <dt className="text-slate-500">ผู้ยืม</dt>
                  <dd className="mt-0.5 break-words font-semibold text-slate-900">
                    {borrow.borrower}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">วันที่ขอยืม</dt>
                  <dd className="mt-0.5 font-medium text-slate-700">
                    {formatDateTime(borrow.requestedAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">กำหนดคืน</dt>
                  <dd className="mt-0.5 font-medium text-slate-700">
                    {formatDate(borrow.dueDate)}
                  </dd>
                </div>
                {borrow.approvedAt ? (
                  <div>
                    <dt className="text-slate-500">วันที่อนุมัติ</dt>
                    <dd className="mt-0.5 font-medium text-slate-700">
                      {formatDateTime(borrow.approvedAt)}
                    </dd>
                  </div>
                ) : null}
                {borrow.returnedAt ? (
                  <div>
                    <dt className="text-slate-500">วันที่คืนจริง</dt>
                    <dd className="mt-0.5 font-medium text-slate-700">
                      {formatDateTime(borrow.returnedAt)}
                    </dd>
                  </div>
                ) : null}
                {borrow.note ? (
                  <div className="col-span-2">
                    <dt className="text-slate-500">หมายเหตุ</dt>
                    <dd className="mt-0.5 whitespace-pre-wrap break-words text-slate-700">
                      {borrow.note}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </article>
          ))}
        </section>
      )}

      {borrowTarget ? (
        <div className="fixed inset-0 z-40 flex items-end bg-slate-950/45 p-3 sm:items-center sm:justify-center">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white shadow-soft">
            <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-200 bg-white p-4">
              <div className="min-w-0">
                <p className="break-all text-xs font-semibold text-slate-500">
                  {borrowTarget.assetNumber}
                </p>
                <h2 className="mt-1 break-words text-base font-bold text-slate-950">
                  ขอยืม {borrowTarget.itemName}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeBorrowForm}
                className="icon-button shrink-0"
                aria-label="ปิด"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <form className="grid gap-4 p-4" onSubmit={handleBorrowSubmit}>
              <label className="grid gap-1.5">
                <span className="field-label">ผู้ยืม</span>
                <input
                  className="field-input"
                  value={form.borrower}
                  onChange={(event) => updateField("borrower", event.target.value)}
                  autoFocus
                  placeholder="ชื่อ-นามสกุล"
                />
                {errors.borrower ? <span className="field-error">{errors.borrower}</span> : null}
              </label>

              <label className="grid gap-1.5">
                <span className="field-label">กำหนดคืน</span>
                <input
                  className="field-input"
                  type="date"
                  min={todayDateValue()}
                  value={form.dueDate}
                  onChange={(event) => updateField("dueDate", event.target.value)}
                />
                {errors.dueDate ? <span className="field-error">{errors.dueDate}</span> : null}
              </label>

              <label className="grid gap-1.5">
                <span className="field-label">หมายเหตุ</span>
                <textarea
                  className="field-textarea"
                  value={form.note}
                  onChange={(event) => updateField("note", event.target.value)}
                  placeholder="รายละเอียดเพิ่มเติม"
                />
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-md bg-slate-950 px-4 text-sm font-semibold text-white disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Check size={18} aria-hidden="true" />
                )}
                {submitting ? "กำลังส่งคำขอ" : "ยืนยันคำขอยืม"}
              </button>
            </form>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(returnTarget)}
        title="ยืนยันการคืนพัสดุ"
        description={
          returnTarget
            ? `รับคืน "${returnTarget.itemName}" จาก ${returnTarget.borrower} และเปลี่ยนสถานะเป็นพร้อมใช้`
            : ""
        }
        loading={Boolean(returnTarget && actionKey === `${returnTarget.id}:return`)}
        confirmLabel="ยืนยันคืนของ"
        loadingLabel="กำลังบันทึก"
        tone="primary"
        onCancel={() => setReturnTarget(null)}
        onConfirm={() => void confirmReturn()}
      />
    </div>
  );
};
