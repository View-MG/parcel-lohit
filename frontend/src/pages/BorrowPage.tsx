import {
  CalendarDays,
  Camera,
  Check,
  ClipboardList,
  History,
  ImageOff,
  Loader2,
  Minus,
  PackagePlus,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  UserRound,
  X
} from "lucide-react";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { loadBorrows, loadInventory, peekBorrows, peekInventory } from "../api/cache";
import { api, ApiError } from "../api/client";
import {
  borrowRequestStatuses,
  type BorrowBatchResult,
  type BorrowRecord,
  type BorrowRequestStatus,
  type FieldErrors,
  type InventoryItem
} from "../api/types";
import type { Notify } from "../App";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { ImageLightbox, ImageThumbButton } from "../components/ImageLightbox";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import { formatDate, formatDateTime } from "../utils/format";
import {
  compressImage,
  getDisplayImageUrl,
  validateImageSelection
} from "../utils/image";
import {
  emptyBorrowForm,
  todayDateValue,
  validateBorrowForm,
  type BorrowFormState
} from "../utils/validation";

interface BorrowPageProps {
  notify: Notify;
  initialInventoryId: string;
  onInitialSelectionHandled: () => void;
}

interface BorrowLine {
  key: number;
  inventoryId: string;
  query: string;
  quantity: number;
}

interface BorrowGroup {
  id: string;
  records: BorrowRecord[];
  first: BorrowRecord;
}

interface SecureGroupAction {
  group: BorrowGroup;
  action: "approve" | "reject";
}

type ViewMode = "form" | "history";

const prominentStatus: Record<
  BorrowRequestStatus,
  { panel: string; border: string; label: string; description: string }
> = {
  รออนุมัติ: {
    panel: "bg-amber-50 text-amber-950 ring-amber-200",
    border: "border-amber-300",
    label: "รออนุมัติ",
    description: "รอผู้ดูแลตรวจสอบคำขอ"
  },
  อนุมัติแล้ว: {
    panel: "bg-sky-50 text-sky-950 ring-sky-200",
    border: "border-sky-300",
    label: "กำลังยืม",
    description: "อนุมัติแล้ว และยังรอรับคืน"
  },
  คืนแล้ว: {
    panel: "bg-emerald-50 text-emerald-950 ring-emerald-200",
    border: "border-emerald-300",
    label: "คืนแล้ว",
    description: "รับคืนครบทั้งชุดและปิดรายการแล้ว"
  },
  ปฏิเสธ: {
    panel: "bg-red-50 text-red-950 ring-red-200",
    border: "border-red-200",
    label: "ปฏิเสธ",
    description: "คำขอนี้ไม่ได้รับการอนุมัติ"
  }
};

let nextLineKey = 1;
const createLine = (inventoryId = ""): BorrowLine => ({
  key: nextLineKey++,
  inventoryId,
  query: "",
  quantity: 1
});

export const BorrowPage = ({
  notify,
  initialInventoryId,
  onInitialSelectionHandled
}: BorrowPageProps) => {
  const [items, setItems] = useState<InventoryItem[]>(() => peekInventory() ?? []);
  const [borrows, setBorrows] = useState<BorrowRecord[]>(() => peekBorrows() ?? []);
  const [loading, setLoading] = useState(
    () => peekInventory() === null || peekBorrows() === null
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [view, setView] = useState<ViewMode>("form");
  const [form, setForm] = useState<BorrowFormState>(emptyBorrowForm);
  const [lines, setLines] = useState<BorrowLine[]>([createLine()]);
  const [zoomedImage, setZoomedImage] = useState<{ src: string; alt: string } | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [fileInputKey, setFileInputKey] = useState(0);
  const [prefillNotice, setPrefillNotice] = useState(false);
  const [search, setSearch] = useState("");
  const [historyStatus, setHistoryStatus] = useState<BorrowRequestStatus | "ทั้งหมด">("ทั้งหมด");
  const [actionKey, setActionKey] = useState("");
  const [returnTarget, setReturnTarget] = useState<BorrowGroup | null>(null);
  const [returnCode, setReturnCode] = useState("");
  const [returnCodeError, setReturnCodeError] = useState("");
  const [secureAction, setSecureAction] = useState<SecureGroupAction | null>(null);
  const [actionCode, setActionCode] = useState("");
  const [actionCodeError, setActionCodeError] = useState("");

  const loadData = useCallback(async (force = false) => {
    const cachedItems = peekInventory();
    const cachedBorrows = peekBorrows();
    if (cachedItems) setItems(cachedItems);
    if (cachedBorrows) setBorrows(cachedBorrows);

    const hasCache = Boolean(cachedItems && cachedBorrows);
    setLoading(!hasCache);
    setRefreshing(hasCache && force);
    setError("");
    try {
      const [inventoryData, borrowData] = await Promise.all([
        loadInventory(force),
        loadBorrows(force)
      ]);
      setItems(inventoryData);
      setBorrows(borrowData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "โหลดข้อมูลไม่สำเร็จ");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    return () => {
      if (imagePreview.startsWith("blob:")) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  useEffect(() => {
    if (!initialInventoryId || loading) return;
    const selectedItem = items.find((item) => item.id === initialInventoryId);
    if (selectedItem) {
      setLines([createLine(selectedItem.id)]);
      setView("form");
      setPrefillNotice(true);
      setErrors({});
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    onInitialSelectionHandled();
  }, [initialInventoryId, items, loading, onInitialSelectionHandled]);

  const availableItems = useMemo(
    () => items.filter((item) => item.borrowStatus === "พร้อมใช้" && item.condition === "ปกติ"),
    [items]
  );
  const itemById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);

  const groups = useMemo(() => {
    const grouped = new Map<string, BorrowRecord[]>();
    borrows.forEach((borrow) => {
      const groupId = borrow.groupId || borrow.id;
      grouped.set(groupId, [...(grouped.get(groupId) ?? []), borrow]);
    });
    return Array.from(grouped, ([id, records]) => ({ id, records, first: records[0] }))
      .filter((group): group is BorrowGroup => Boolean(group.first))
      .sort((a, b) => b.first.requestedAt.localeCompare(a.first.requestedAt));
  }, [borrows]);

  const filteredGroups = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return groups.filter((group) => {
      const matchesStatus =
        historyStatus === "ทั้งหมด" || group.first.status === historyStatus;
      const matchesSearch =
        !keyword ||
        group.first.borrower.toLowerCase().includes(keyword) ||
        group.records.some(
          (record) =>
            record.itemName.toLowerCase().includes(keyword) ||
            record.assetNumber.toLowerCase().includes(keyword)
        );
      return matchesStatus && matchesSearch;
    });
  }, [groups, historyStatus, search]);

  const selectedCount = lines.filter((line) => line.inventoryId).length;
  const totalQuantity = lines.reduce(
    (sum, line) => sum + (line.inventoryId ? line.quantity : 0),
    0
  );

  const updateField = <K extends keyof BorrowFormState>(
    field: K,
    value: BorrowFormState[K]
  ) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: "" }));
  };

  const updateLine = (key: number, patch: Partial<BorrowLine>) => {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line))
    );
    setErrors((current) => ({ ...current, items: "", [`line.${key}`]: "" }));
    setPrefillNotice(false);
  };

  const addLine = () => {
    if (lines.length >= 30) {
      setErrors((current) => ({ ...current, items: "เพิ่มได้ไม่เกิน 30 รายการต่อครั้ง" }));
      return;
    }
    setLines((current) => [...current, createLine()]);
  };

  const removeLine = (key: number) => {
    setLines((current) =>
      current.length === 1 ? [createLine()] : current.filter((line) => line.key !== key)
    );
    setErrors((current) => ({ ...current, items: "", [`line.${key}`]: "" }));
  };

  const handleFileChange = async (file?: File) => {
    if (!file) return;
    const validationMessage = validateImageSelection(file);
    if (validationMessage) {
      setErrors((current) => ({ ...current, imageUrl: validationMessage }));
      return;
    }
    try {
      const compressed = await compressImage(file);
      const compressedMessage = validateImageSelection(compressed);
      if (compressedMessage) {
        setErrors((current) => ({ ...current, imageUrl: compressedMessage }));
        return;
      }
      setImageFile(compressed);
      setImagePreview(URL.createObjectURL(compressed));
      setErrors((current) => ({ ...current, imageUrl: "" }));
    } catch {
      setErrors((current) => ({ ...current, imageUrl: "ประมวลผลรูปภาพไม่สำเร็จ" }));
    }
  };

  const removeImage = () => {
    setImageFile(null);
    setImagePreview("");
    setFileInputKey((value) => value + 1);
    setErrors((current) => ({ ...current, imageUrl: "" }));
  };

  const resetForm = () => {
    setForm(emptyBorrowForm);
    setLines([createLine()]);
    setErrors({});
    setImageFile(null);
    setImagePreview("");
    setFileInputKey((value) => value + 1);
    setPrefillNotice(false);
  };

  const applyBatchResult = (result: BorrowBatchResult, isNew = false) => {
    const inventoryMap = new Map(result.inventory.map((item) => [item.id, item]));
    setItems((current) => current.map((item) => inventoryMap.get(item.id) ?? item));
    setBorrows((current) => {
      if (isNew) return [...result.borrows, ...current];
      const borrowMap = new Map(result.borrows.map((borrow) => [borrow.id, borrow]));
      return current.map((borrow) => borrowMap.get(borrow.id) ?? borrow);
    });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors = validateBorrowForm(form);
    const selectedLines = lines.filter((line) => line.inventoryId);
    if (selectedLines.length === 0) {
      nextErrors.items = "กรุณาเลือกรายการที่ต้องการยืมอย่างน้อย 1 รายการ";
    }
    selectedLines.forEach((line) => {
      if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 999) {
        nextErrors[`quantity.${line.key}`] = "จำนวนต้องอยู่ระหว่าง 1-999";
      }
    });
    if (new Set(selectedLines.map((line) => line.inventoryId)).size !== selectedLines.length) {
      nextErrors.items = "มีรายการซ้ำ กรุณาเลือกแต่ละรายการเพียงครั้งเดียว";
    }
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      let imageUrl = "";
      if (imageFile) imageUrl = (await api.uploadImage(imageFile)).url;
      const result = await api.createBorrowBatch({
        items: selectedLines.map(({ inventoryId, quantity }) => ({ inventoryId, quantity })),
        borrower: form.borrower.trim(),
        dueDate: form.dueDate,
        note: form.note.trim(),
        imageUrl
      });
      applyBatchResult(result, true);
      notify(`ส่งคำขอยืม ${selectedLines.length} รายการ รวม ${totalQuantity} ชิ้นแล้ว`);
      resetForm();
      setView("history");
    } catch (err) {
      if (err instanceof ApiError && err.errors) setErrors(err.errors);
      notify(err instanceof Error ? err.message : "ส่งคำขอยืมไม่สำเร็จ", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const openSecureAction = (group: BorrowGroup, action: "approve" | "reject") => {
    setSecureAction({ group, action });
    setActionCode("");
    setActionCodeError("");
  };

  const closeSecureAction = () => {
    if (actionKey) return;
    setSecureAction(null);
    setActionCode("");
    setActionCodeError("");
  };

  const runGroupAction = async () => {
    if (!secureAction || !actionCode.trim()) return;
    const { group, action } = secureAction;
    setActionKey(`${group.id}:${action}`);
    setActionCodeError("");
    try {
      const result =
        action === "approve"
          ? await api.approveBorrowGroup(group.id, actionCode.trim())
          : await api.rejectBorrowGroup(group.id, actionCode.trim());
      applyBatchResult(result);
      notify(action === "approve" ? "อนุมัติรายการยืมทั้งชุดแล้ว" : "ปฏิเสธรายการยืมทั้งชุดแล้ว");
      setSecureAction(null);
      setActionCode("");
    } catch (err) {
      const message = err instanceof Error ? err.message : "ดำเนินการไม่สำเร็จ";
      setActionCodeError(message);
      notify(message, "error");
    } finally {
      setActionKey("");
    }
  };

  const openReturnDialog = (group: BorrowGroup) => {
    setReturnTarget(group);
    setReturnCode("");
    setReturnCodeError("");
  };

  const closeReturnDialog = () => {
    if (actionKey) return;
    setReturnTarget(null);
    setReturnCode("");
    setReturnCodeError("");
  };

  const confirmReturn = async () => {
    if (!returnTarget || !returnCode.trim()) return;
    setActionKey(`${returnTarget.id}:return`);
    setReturnCodeError("");
    try {
      const result = await api.returnBorrowGroup(returnTarget.id, returnCode.trim());
      applyBatchResult(result);
      notify("รับคืนรายการทั้งชุดแล้ว");
      setReturnTarget(null);
      setReturnCode("");
    } catch (err) {
      const message = err instanceof Error ? err.message : "คืนพัสดุไม่สำเร็จ";
      setReturnCodeError(message);
      notify(message, "error");
    } finally {
      setActionKey("");
    }
  };

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={loadData} />;

  return (
    <div className="grid gap-4">
      <section className="rounded-xl border border-slate-200 bg-white p-2 shadow-soft">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setView("form")}
            aria-pressed={view === "form"}
            className={`inline-flex h-12 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition ${
              view === "form" ? "bg-white text-slate-950 shadow-sm" : "text-slate-600"
            }`}
          >
            <ClipboardList size={18} aria-hidden="true" />
            ทำรายการยืม
          </button>
          <button
            type="button"
            onClick={() => setView("history")}
            aria-pressed={view === "history"}
            className={`inline-flex h-12 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition ${
              view === "history" ? "bg-white text-slate-950 shadow-sm" : "text-slate-600"
            }`}
          >
            <History size={18} aria-hidden="true" />
            ประวัติและคืน
          </button>
        </div>
      </section>

      {view === "form" ? (
        <form className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start" onSubmit={handleSubmit}>
          <div className="grid gap-4">
            {prefillNotice ? (
              <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
                <Check className="mt-0.5 shrink-0" size={19} aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold">เพิ่มครุภัณฑ์ให้แล้ว</p>
                  <p className="mt-0.5 text-sm">ตรวจจำนวน แล้วกรอกชื่อผู้ยืมได้เลย</p>
                </div>
              </div>
            ) : null}

            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-soft">
              <div className="mb-4 flex items-center gap-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sky-700 text-sm font-bold text-white">1</span>
                <div>
                  <h2 className="font-bold text-slate-950">ข้อมูลผู้ยืม</h2>
                  <p className="text-sm text-slate-500">กรอกเฉพาะชื่อ ส่วนกำหนดคืนเลือกกรอกได้</p>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 sm:col-span-2">
                  <span className="field-label">ชื่อผู้ยืม <span className="text-red-600">*</span></span>
                  <div className="relative">
                    <UserRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} aria-hidden="true" />
                    <input
                      className="field-input pl-10"
                      value={form.borrower}
                      onChange={(event) => updateField("borrower", event.target.value)}
                      placeholder="ชื่อ-นามสกุล หรือชื่อหน่วยงาน"
                      autoComplete="name"
                    />
                  </div>
                  {errors.borrower ? <span className="field-error">{errors.borrower}</span> : null}
                </label>
                <label className="grid gap-1.5 sm:col-span-2 sm:max-w-sm">
                  <span className="field-label">กำหนดคืน (ถ้ามี)</span>
                  <div className="relative">
                    <CalendarDays className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} aria-hidden="true" />
                    <input
                      type="date"
                      min={todayDateValue()}
                      className="field-input pl-10"
                      value={form.dueDate}
                      onChange={(event) => updateField("dueDate", event.target.value)}
                    />
                  </div>
                  {errors.dueDate ? <span className="field-error">{errors.dueDate}</span> : null}
                </label>
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-soft">
              <div className="mb-4 flex items-start gap-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sky-700 text-sm font-bold text-white">2</span>
                <div className="min-w-0 flex-1">
                  <h2 className="font-bold text-slate-950">รายการที่ต้องการยืม</h2>
                  <p className="text-sm leading-6 text-slate-500">เพิ่มได้หลายอย่าง และระบุจำนวนแต่ละอย่างได้</p>
                  <p className="mt-1 text-xs font-medium text-slate-500">
                    หาของไม่เจอ? กด Reload เพื่อดึงรายการล่าสุด
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadData(true)}
                  disabled={refreshing}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 disabled:opacity-60"
                >
                  <RefreshCw
                    size={15}
                    className={refreshing ? "animate-spin" : undefined}
                    aria-hidden="true"
                  />
                  Reload
                </button>
              </div>

              <div className="grid gap-3">
                {lines.map((line, index) => {
                  const selectedElsewhere = new Set(
                    lines
                      .filter((other) => other.key !== line.key && other.inventoryId)
                      .map((other) => other.inventoryId)
                  );
                  const selectedItem = itemById.get(line.inventoryId);
                  const itemKeyword = line.query.trim().toLowerCase();
                  const suggestions = availableItems
                    .filter((item) => !selectedElsewhere.has(item.id))
                    .filter(
                      (item) =>
                        !itemKeyword ||
                        item.itemName.toLowerCase().includes(itemKeyword) ||
                        item.assetNumber.toLowerCase().includes(itemKeyword)
                    )
                    .slice(0, 6);
                  return (
                    <div key={line.key} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <p className="text-sm font-bold text-slate-800">รายการที่ {index + 1}</p>
                        <button
                          type="button"
                          onClick={() => removeLine(line.key)}
                          className="inline-flex h-10 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-red-600 hover:bg-red-50"
                          aria-label={`ลบรายการที่ ${index + 1}`}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                          ลบ
                        </button>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_170px]">
                        <div className="grid content-start gap-1.5">
                          <span className="field-label">เลือกพัสดุ</span>
                          {selectedItem ? (
                            <div className="flex min-h-12 items-center gap-3 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2">
                              {selectedItem.imageUrl ? (
                                <ImageThumbButton
                                  src={selectedItem.imageUrl}
                                  alt={selectedItem.itemName}
                                  onOpen={() =>
                                    setZoomedImage({
                                      src: selectedItem.imageUrl,
                                      alt: selectedItem.itemName
                                    })
                                  }
                                />
                              ) : (
                                <div className="grid h-14 w-14 shrink-0 place-items-center rounded-lg bg-white text-slate-300 ring-1 ring-slate-200">
                                  <ImageOff size={20} aria-hidden="true" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="break-words text-sm font-bold text-emerald-950">
                                  {selectedItem.itemName}
                                </p>
                                <p className="break-all text-xs text-emerald-700">
                                  {selectedItem.assetNumber}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  updateLine(line.key, { inventoryId: "", query: "" })
                                }
                                className="h-10 shrink-0 rounded-lg bg-white px-3 text-sm font-semibold text-sky-700 ring-1 ring-slate-200"
                              >
                                เปลี่ยน
                              </button>
                            </div>
                          ) : (
                            <div className="grid gap-2">
                              <div className="relative">
                                <Search
                                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                                  size={18}
                                  aria-hidden="true"
                                />
                                <input
                                  className="field-input pl-10"
                                  value={line.query}
                                  onChange={(event) =>
                                    updateLine(line.key, { query: event.target.value })
                                  }
                                  placeholder="พิมพ์ชื่อหรือหมายเลข"
                                  aria-label={`ค้นหาพัสดุรายการที่ ${index + 1}`}
                                />
                              </div>
                              <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1">
                                {suggestions.length ? (
                                  suggestions.map((item) => (
                                    <div
                                      key={item.id}
                                      className="flex min-h-12 items-center gap-2 rounded-md px-2 py-1.5 hover:bg-sky-50"
                                    >
                                      {item.imageUrl ? (
                                        <ImageThumbButton
                                          src={item.imageUrl}
                                          alt={item.itemName}
                                          className="h-11 w-11"
                                          onOpen={() =>
                                            setZoomedImage({
                                              src: item.imageUrl,
                                              alt: item.itemName
                                            })
                                          }
                                        />
                                      ) : (
                                        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-300 ring-1 ring-slate-200">
                                          <ImageOff size={16} aria-hidden="true" />
                                        </div>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateLine(line.key, {
                                            inventoryId: item.id,
                                            query: item.itemName
                                          })
                                        }
                                        className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                                      >
                                        <span className="min-w-0 break-words text-sm font-semibold text-slate-800">
                                          {item.itemName}
                                        </span>
                                        <span className="max-w-28 shrink-0 break-all text-right text-xs text-slate-500">
                                          {item.assetNumber}
                                        </span>
                                      </button>
                                    </div>
                                  ))
                                ) : (
                                  <p className="px-3 py-4 text-center text-sm text-slate-500">
                                    ไม่พบรายการที่พร้อมให้ยืม
                                  </p>
                                )}
                              </div>
                              {!itemKeyword && availableItems.length > suggestions.length ? (
                                <p className="text-xs text-slate-500">
                                  แสดง 6 รายการแรก พิมพ์คำค้นเพื่อหาได้เร็วขึ้น
                                </p>
                              ) : null}
                            </div>
                          )}
                          {errors[`line.${line.key}`] ? <span className="field-error">{errors[`line.${line.key}`]}</span> : null}
                        </div>

                        <div className="grid gap-1.5">
                          <span className="field-label">จำนวน</span>
                          <div className="grid grid-cols-[48px_1fr_48px] overflow-hidden rounded-lg border border-slate-300 bg-white">
                            <button
                              type="button"
                              onClick={() => updateLine(line.key, { quantity: Math.max(1, line.quantity - 1) })}
                              className="grid h-12 place-items-center border-r border-slate-200 text-slate-700 disabled:text-slate-300"
                              disabled={line.quantity <= 1}
                              aria-label="ลดจำนวน"
                            >
                              <Minus size={18} aria-hidden="true" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={999}
                              inputMode="numeric"
                              className="min-w-0 border-0 bg-white text-center text-base font-bold outline-none"
                              value={line.quantity}
                              onChange={(event) =>
                                updateLine(line.key, {
                                  quantity: Math.max(1, Math.min(999, Number(event.target.value) || 1))
                                })
                              }
                              aria-label="จำนวนที่ยืม"
                            />
                            <button
                              type="button"
                              onClick={() => updateLine(line.key, { quantity: Math.min(999, line.quantity + 1) })}
                              className="grid h-12 place-items-center border-l border-slate-200 text-slate-700 disabled:text-slate-300"
                              disabled={line.quantity >= 999}
                              aria-label="เพิ่มจำนวน"
                            >
                              <Plus size={18} aria-hidden="true" />
                            </button>
                          </div>
                          {errors[`quantity.${line.key}`] ? <span className="field-error">{errors[`quantity.${line.key}`]}</span> : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {errors.items ? <p className="mt-3 field-error">{errors.items}</p> : null}
              <button
                type="button"
                onClick={addLine}
                className="mt-3 inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-sky-300 bg-sky-50 text-sm font-bold text-sky-800 hover:bg-sky-100"
              >
                <Plus size={18} aria-hidden="true" />
                เพิ่มอีกหนึ่งรายการ
              </button>
              {availableItems.length === 0 ? (
                <p className="mt-3 text-sm text-amber-700">ตอนนี้ยังไม่มีพัสดุที่พร้อมให้ยืม</p>
              ) : null}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-soft">
              <div className="mb-4 flex items-start gap-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sky-700 text-sm font-bold text-white">3</span>
                <div>
                  <h2 className="font-bold text-slate-950">รูปและหมายเหตุ</h2>
                  <p className="text-sm leading-6 text-slate-500">ใช้รูปเดียวครอบคลุมทุกรายการในครั้งนี้</p>
                </div>
              </div>

              <div className="grid gap-4">
                <div className="grid gap-2">
                  <span className="field-label">รูปประกอบ (ไม่บังคับ)</span>
                  {imagePreview ? (
                    <button
                      type="button"
                      onClick={() =>
                        setZoomedImage({ src: imagePreview, alt: "รูปประกอบการยืม" })
                      }
                      className="block w-full overflow-hidden rounded-xl border border-slate-200"
                      title="กดเพื่อดูรูปเต็ม"
                    >
                      <img
                        src={getDisplayImageUrl(imagePreview)}
                        alt="ตัวอย่างรูปประกอบการยืม"
                        className="h-52 w-full object-cover"
                      />
                    </button>
                  ) : (
                    <div className="grid h-36 place-items-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center text-slate-400">
                      <div>
                        <ImageOff className="mx-auto" size={28} aria-hidden="true" />
                        <p className="mt-2 text-sm">ยังไม่ได้เลือกรูป</p>
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-lg bg-sky-700 px-3 text-sm font-semibold text-white">
                      <Camera size={18} aria-hidden="true" />
                      {imagePreview ? "เปลี่ยนรูป" : "ถ่าย/เลือกรูป"}
                      <input
                        key={fileInputKey}
                        className="sr-only"
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={(event) => void handleFileChange(event.target.files?.[0])}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={removeImage}
                      disabled={!imagePreview}
                      className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      <X size={18} aria-hidden="true" />
                      ลบรูป
                    </button>
                  </div>
                  {errors.imageUrl ? <span className="field-error">{errors.imageUrl}</span> : null}
                </div>

                <label className="grid gap-1.5">
                  <span className="field-label">หมายเหตุ (ถ้ามี)</span>
                  <textarea
                    className="field-textarea"
                    value={form.note}
                    onChange={(event) => updateField("note", event.target.value)}
                    placeholder="เช่น นำไปใช้ในกิจกรรม..."
                  />
                </label>
              </div>
            </section>
          </div>

          <aside className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-soft lg:sticky lg:top-40">
            <div>
              <h2 className="font-bold text-slate-950">สรุปรายการยืม</h2>
              <p className="mt-1 text-sm text-slate-500">ตรวจอีกครั้งก่อนส่งคำขอ</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-sky-50 p-3 text-center">
                <p className="text-2xl font-black text-sky-800">{selectedCount}</p>
                <p className="text-xs font-semibold text-sky-700">รายการ</p>
              </div>
              <div className="rounded-xl bg-emerald-50 p-3 text-center">
                <p className="text-2xl font-black text-emerald-800">{totalQuantity}</p>
                <p className="text-xs font-semibold text-emerald-700">ชิ้นรวม</p>
              </div>
            </div>
            <div className="grid gap-2 border-y border-slate-100 py-3 text-sm">
              {lines.filter((line) => line.inventoryId).length ? (
                lines
                  .filter((line) => line.inventoryId)
                  .map((line) => (
                    <div key={line.key} className="flex items-start justify-between gap-3">
                      <span className="min-w-0 break-words text-slate-700">
                        {itemById.get(line.inventoryId)?.itemName ?? "ไม่พบรายการ"}
                      </span>
                      <span className="shrink-0 font-bold text-slate-950">× {line.quantity}</span>
                    </div>
                  ))
              ) : (
                <p className="text-center text-slate-500">ยังไม่ได้เลือกรายการ</p>
              )}
            </div>
            <button
              type="submit"
              disabled={submitting || selectedCount === 0}
              className="inline-flex h-14 items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 text-base font-bold text-white disabled:bg-slate-300"
            >
              {submitting ? (
                <Loader2 className="animate-spin" size={20} aria-hidden="true" />
              ) : (
                <PackagePlus size={20} aria-hidden="true" />
              )}
              {submitting ? "กำลังส่งคำขอ" : "ยืนยันส่งคำขอยืม"}
            </button>
            <button
              type="button"
              onClick={resetForm}
              disabled={submitting}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw size={16} aria-hidden="true" />
              ล้างข้อมูลทั้งหมด
            </button>
          </aside>
        </form>
      ) : (
        <div className="grid gap-4">
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-soft">
            <div className="mb-3">
              <h2 className="font-bold text-slate-950">ประวัติและรายการที่ต้องดำเนินการ</h2>
              <p className="mt-1 text-sm text-slate-500">หนึ่งการ์ดคือหนึ่งครั้ง แม้ยืมหลายรายการ</p>
            </div>
            <div className="grid gap-2 sm:grid-cols-[1fr_190px_48px]">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} aria-hidden="true" />
                <input
                  className="field-input pl-10"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="ค้นหาผู้ยืมหรือรายการ"
                />
              </div>
              <select
                className="field-input"
                value={historyStatus}
                onChange={(event) => setHistoryStatus(event.target.value as BorrowRequestStatus | "ทั้งหมด")}
                aria-label="กรองสถานะคำขอ"
              >
                <option value="ทั้งหมด">ทุกสถานะ</option>
                {borrowRequestStatuses.map((status) => (
                  <option key={status} value={status}>{status}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void loadData(true)}
                disabled={refreshing}
                className="icon-button h-12 w-full disabled:opacity-60 sm:w-12"
                aria-label="โหลดข้อมูลใหม่"
                title="โหลดข้อมูลใหม่"
              >
                <RefreshCw
                  size={18}
                  className={refreshing ? "animate-spin" : undefined}
                  aria-hidden="true"
                />
              </button>
            </div>
            <p className="mt-2 text-xs font-medium text-slate-500">
              ระบบจำข้อมูลไว้เพื่อให้เปิดเร็วขึ้น หาของไม่เจอ? กด Reload
            </p>
          </section>

          {filteredGroups.length === 0 ? (
            <EmptyState label="ยังไม่มีประวัติการยืมตามเงื่อนไข" />
          ) : (
            <section className="grid gap-3 lg:grid-cols-2">
              {filteredGroups.map((group) => {
                const total = group.records.reduce((sum, record) => sum + record.quantity, 0);
                const busy = actionKey.startsWith(`${group.id}:`);
                const statusDisplay = prominentStatus[group.first.status];
                return (
                  <article key={group.id} className={`overflow-hidden rounded-xl border-2 bg-white shadow-soft ${statusDisplay.border}`}>
                    <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <UserRound size={18} className="shrink-0 text-slate-400" aria-hidden="true" />
                          <h3 className="break-words font-bold text-slate-950">{group.first.borrower}</h3>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">ส่งคำขอ {formatDateTime(group.first.requestedAt)}</p>
                      </div>
                    </div>

                    <div className="grid gap-3 p-4">
                      <div className={`rounded-xl p-3 ring-1 ${statusDisplay.panel}`}>
                        <p className="text-xs font-bold uppercase tracking-wide opacity-70">
                          สถานะปัจจุบัน
                        </p>
                        <div className="mt-1 flex items-end justify-between gap-3">
                          <div>
                            <p className="text-xl font-black">{statusDisplay.label}</p>
                            <p className="mt-0.5 text-sm font-medium opacity-80">
                              {statusDisplay.description}
                            </p>
                          </div>
                          <span className="h-4 w-4 shrink-0 rounded-full bg-current opacity-70 ring-4 ring-white" />
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                        <span className="text-slate-600">รวม {group.records.length} รายการ</span>
                        <span className="font-bold text-slate-950">{total} ชิ้น</span>
                      </div>
                      <ol className="grid gap-2">
                        {group.records.map((record, index) => {
                          const recordImage = itemById.get(record.inventoryId)?.imageUrl ?? "";
                          return (
                            <li
                              key={record.id}
                              className="grid grid-cols-[24px_auto_1fr_auto] items-center gap-2 text-sm"
                            >
                              <span className="grid h-6 w-6 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">{index + 1}</span>
                              {recordImage ? (
                                <ImageThumbButton
                                  src={recordImage}
                                  alt={record.itemName}
                                  className="h-10 w-10"
                                  onOpen={() =>
                                    setZoomedImage({ src: recordImage, alt: record.itemName })
                                  }
                                />
                              ) : (
                                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-300">
                                  <ImageOff size={15} aria-hidden="true" />
                                </span>
                              )}
                              <div className="min-w-0">
                                <p className="break-words font-semibold text-slate-800">{record.itemName}</p>
                                <p className="break-all text-xs text-slate-500">{record.assetNumber}</p>
                              </div>
                              <span className="font-bold text-slate-950">× {record.quantity}</span>
                            </li>
                          );
                        })}
                      </ol>

                      {group.first.imageUrl ? (
                        <button
                          type="button"
                          onClick={() =>
                            setZoomedImage({
                              src: group.first.imageUrl,
                              alt: "รูปประกอบการยืม"
                            })
                          }
                          className="block w-full overflow-hidden rounded-xl border border-slate-200"
                          title="กดเพื่อดูรูปเต็ม"
                        >
                          <img
                            src={getDisplayImageUrl(group.first.imageUrl)}
                            alt="รูปประกอบการยืม"
                            className="max-h-56 w-full object-cover"
                          />
                        </button>
                      ) : null}

                      <div className="grid gap-1 border-t border-slate-100 pt-3 text-sm text-slate-600">
                        <p>
                          <span className="font-semibold text-slate-800">กำหนดคืน:</span>{" "}
                          {group.first.dueDate ? formatDate(group.first.dueDate) : "ไม่ได้ระบุ"}
                        </p>
                        {group.first.note ? (
                          <p className="whitespace-pre-wrap">
                            <span className="font-semibold text-slate-800">หมายเหตุ:</span>{" "}{group.first.note}
                          </p>
                        ) : null}
                      </div>

                      {group.first.status === "รออนุมัติ" ? (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => openSecureAction(group, "approve")}
                            disabled={busy}
                            className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-emerald-700 text-sm font-semibold text-white disabled:opacity-50"
                          >
                            {actionKey === `${group.id}:approve` ? <Loader2 className="animate-spin" size={18} /> : <Check size={18} />}
                            อนุมัติทั้งชุด
                          </button>
                          <button
                            type="button"
                            onClick={() => openSecureAction(group, "reject")}
                            disabled={busy}
                            className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 text-sm font-semibold text-red-700 disabled:opacity-50"
                          >
                            {actionKey === `${group.id}:reject` ? <Loader2 className="animate-spin" size={18} /> : <X size={18} />}
                            ปฏิเสธทั้งชุด
                          </button>
                        </div>
                      ) : group.first.status === "อนุมัติแล้ว" ? (
                        <button
                          type="button"
                          onClick={() => openReturnDialog(group)}
                          disabled={busy}
                          className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-sky-700 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          <RotateCcw size={18} aria-hidden="true" />
                          รับคืนทั้งชุด
                        </button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </section>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(secureAction)}
        title={secureAction?.action === "approve" ? "อนุมัติทั้งชุด" : "ปฏิเสธทั้งชุด"}
        description={
          secureAction
            ? `รายการของ ${secureAction.group.first.borrower} จำนวน ${secureAction.group.records.length} รายการ ต้องใส่รหัสยืนยันให้ถูกต้องก่อนดำเนินการ`
            : ""
        }
        loading={Boolean(
          secureAction && actionKey === `${secureAction.group.id}:${secureAction.action}`
        )}
        confirmLabel={secureAction?.action === "approve" ? "ยืนยันอนุมัติ" : "ยืนยันปฏิเสธ"}
        loadingLabel="กำลังตรวจสอบ"
        tone={secureAction?.action === "approve" ? "primary" : "danger"}
        confirmDisabled={!actionCode.trim()}
        verificationCode={actionCode}
        verificationError={actionCodeError}
        onVerificationCodeChange={(value) => {
          setActionCode(value);
          setActionCodeError("");
        }}
        onCancel={closeSecureAction}
        onConfirm={() => void runGroupAction()}
      />

      <ConfirmDialog
        open={Boolean(returnTarget)}
        title="ยืนยันรับคืนทั้งชุด"
        description={
          returnTarget
            ? `รับคืน ${returnTarget.records.length} รายการ รวม ${returnTarget.records.reduce(
                (sum, record) => sum + record.quantity,
                0
              )} ชิ้น จาก ${returnTarget.first.borrower} กรุณาใส่รหัสยืนยันก่อนรับคืน`
            : ""
        }
        loading={Boolean(returnTarget && actionKey === `${returnTarget.id}:return`)}
        confirmLabel="ยืนยันรับคืน"
        loadingLabel="กำลังรับคืน"
        tone="primary"
        confirmDisabled={!returnCode.trim()}
        verificationCode={returnCode}
        verificationError={returnCodeError}
        onVerificationCodeChange={(value) => {
          setReturnCode(value);
          setReturnCodeError("");
        }}
        onCancel={closeReturnDialog}
        onConfirm={() => void confirmReturn()}
      />

      {zoomedImage ? (
        <ImageLightbox
          src={zoomedImage.src}
          alt={zoomedImage.alt}
          onClose={() => setZoomedImage(null)}
        />
      ) : null}
    </div>
  );
};
