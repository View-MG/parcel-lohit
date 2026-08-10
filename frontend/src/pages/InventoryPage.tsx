import {
  Camera,
  Edit3,
  Eye,
  ImageOff,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X
} from "lucide-react";
import { FormEvent, MouseEvent, useCallback, useEffect, useMemo, useState } from "react";
import { loadInventory, peekInventory } from "../api/cache";
import { api, ApiError } from "../api/client";
import {
  inventoryCategories,
  inventoryConditions,
  type FieldErrors,
  type InventoryCategory,
  type InventoryCondition,
  type InventoryItem,
  type InventoryPayload
} from "../api/types";
import type { Notify } from "../App";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { FilterChip } from "../components/FilterChip";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import { StatusBadge } from "../components/StatusBadge";
import { compressImage, getDisplayImageUrl, validateImageSelection } from "../utils/image";
import {
  borrowStatusFilters,
  displayBorrowStatus,
  type BorrowStatusDisplay
} from "../utils/inventory";
import { formatDate } from "../utils/format";
import {
  emptyInventoryForm,
  validateInventoryForm,
  type InventoryFormState
} from "../utils/validation";

interface InventoryPageProps {
  notify: Notify;
}

type InventoryImageFilter = "ทั้งหมด" | "มีรูป" | "ไม่มีรูป";

const inventoryHasImage = (item: InventoryItem) => item.imageUrl.trim().length > 0;

export const InventoryPage = ({ notify }: InventoryPageProps) => {
  const [items, setItems] = useState<InventoryItem[]>(() => peekInventory() ?? []);
  const [loading, setLoading] = useState(() => peekInventory() === null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<InventoryItem | null>(null);
  const [deleteCode, setDeleteCode] = useState("");
  const [deleteCodeError, setDeleteCodeError] = useState("");
  const [detailTarget, setDetailTarget] = useState<InventoryItem | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<BorrowStatusDisplay | "ทั้งหมด">("ทั้งหมด");
  const [imageFilter, setImageFilter] = useState<InventoryImageFilter>("ทั้งหมด");
  const [form, setForm] = useState<InventoryFormState>(emptyInventoryForm);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [fileInputKey, setFileInputKey] = useState(0);

  useEffect(() => {
    return () => {
      if (imagePreview.startsWith("blob:")) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  const loadItems = useCallback(async (force = false) => {
    const cached = peekInventory();
    if (cached) setItems(cached);
    setLoading(!cached);
    setRefreshing(Boolean(cached) && force);
    setError("");
    try {
      setItems(await loadInventory(force));
    } catch (err) {
      setError(err instanceof Error ? err.message : "โหลดข้อมูลไม่สำเร็จ");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  const filteredItems = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchesSearch =
        !keyword ||
        item.itemName.toLowerCase().includes(keyword) ||
        item.assetNumber.toLowerCase().includes(keyword);
      const matchesStatus =
        statusFilter === "ทั้งหมด" || displayBorrowStatus(item) === statusFilter;
      const matchesImage =
        imageFilter === "ทั้งหมด" ||
        (imageFilter === "มีรูป" ? inventoryHasImage(item) : !inventoryHasImage(item));
      return matchesSearch && matchesStatus && matchesImage;
    });
  }, [imageFilter, items, search, statusFilter]);

  const statusFilterCounts = useMemo(() => {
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

  const imageFilterCounts = useMemo(
    () => ({
      มีรูป: items.filter(inventoryHasImage).length,
      ไม่มีรูป: items.filter((item) => !inventoryHasImage(item)).length
    }),
    [items]
  );

  const updateField = <K extends keyof InventoryFormState>(
    field: K,
    value: InventoryFormState[K]
  ) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: "" }));
  };

  // ติ๊ก = ครุภัณฑ์ (กรอกเลข อบจ.), ไม่ติ๊ก = อื่นๆ (เลือกประเภทจาก dropdown)
  const handleEquipmentToggle = (isEquipment: boolean) => {
    setForm((current) => ({
      ...current,
      isEquipment,
      assetNumber: isEquipment ? "" : inventoryCategories[0]
    }));
    setErrors((current) => ({ ...current, assetNumber: "" }));
  };

  const resetForm = () => {
    setForm(emptyInventoryForm);
    setErrors({});
    setEditingId(null);
    setImageFile(null);
    setImagePreview("");
    setFileInputKey((value) => value + 1);
  };

  const startEdit = (item: InventoryItem) => {
    setEditingId(item.id);
    setForm({
      isEquipment: !inventoryCategories.includes(item.assetNumber as InventoryCategory),
      assetNumber: item.assetNumber,
      itemName: item.itemName,
      condition: item.condition,
      note: item.note,
      imageUrl: item.imageUrl
    });
    setImageFile(null);
    setImagePreview(getDisplayImageUrl(item.imageUrl));
    setErrors({});
    setFileInputKey((value) => value + 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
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
    setForm((current) => ({ ...current, imageUrl: "" }));
    setFileInputKey((value) => value + 1);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors = validateInventoryForm(form);
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      let imageUrl = form.imageUrl.trim();
      if (imageFile) {
        const uploaded = await api.uploadImage(imageFile);
        imageUrl = uploaded.url;
      }

      const payload: InventoryPayload = {
        assetNumber: form.assetNumber.trim(),
        itemName: form.itemName.trim(),
        condition: form.condition,
        note: form.note.trim(),
        imageUrl
      };

      if (editingId) {
        await api.updateInventory(editingId, payload);
        notify("แก้ไขพัสดุแล้ว");
      } else {
        await api.createInventory(payload);
        notify("บันทึกพัสดุแล้ว");
      }

      resetForm();
      await loadItems();
    } catch (err) {
      if (err instanceof ApiError && err.errors) setErrors(err.errors);
      notify(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const openDeleteDialog = (item: InventoryItem) => {
    setDeleteTarget(item);
    setDeleteCode("");
    setDeleteCodeError("");
  };

  const closeDeleteDialog = () => {
    if (deleting) return;
    setDeleteTarget(null);
    setDeleteCode("");
    setDeleteCodeError("");
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.borrowStatus !== "พร้อมใช้") {
      notify("ต้องปฏิเสธคำขอหรือคืนพัสดุก่อนจึงจะลบได้", "error");
      return;
    }
    if (!deleteCode.trim()) {
      setDeleteCodeError("กรุณากรอกรหัสยืนยัน Two-Factor");
      return;
    }
    setDeleting(true);
    setDeleteCodeError("");
    try {
      await api.deleteInventory(deleteTarget.id, deleteCode.trim());
      notify("ลบพัสดุแล้ว");
      setDeleteTarget(null);
      setDeleteCode("");
      if (detailTarget?.id === deleteTarget.id) setDetailTarget(null);
      await loadItems();
    } catch (err) {
      const message = err instanceof Error ? err.message : "ลบไม่สำเร็จ";
      setDeleteCodeError(message);
      notify(message, "error");
    } finally {
      setDeleting(false);
    }
  };

  const stopAction = (event: MouseEvent) => {
    event.stopPropagation();
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[420px_1fr] lg:items-start">
      <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-soft">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-950">
            {editingId ? "แก้ไขพัสดุ" : "เพิ่มพัสดุ"}
          </h2>
          {editingId ? (
            <button type="button" onClick={resetForm} className="icon-button" aria-label="ยกเลิกแก้ไข">
              <X size={18} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <form className="grid gap-4" onSubmit={handleSubmit}>
          <div className="grid gap-1.5">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                className="h-4 w-4 accent-sky-700"
                checked={form.isEquipment}
                onChange={(event) => handleEquipmentToggle(event.target.checked)}
              />
              <span className="field-label">เป็นครุภัณฑ์ (กรอกเลข อบจ.)</span>
            </label>

            <span className="field-label">{form.isEquipment ? "หมายเลขพัสดุ" : "ประเภท"}</span>
            {form.isEquipment ? (
              <input
                className="field-input"
                value={form.assetNumber}
                onChange={(event) => updateField("assetNumber", event.target.value)}
                placeholder="อบจ 7-01-02-001-00"
              />
            ) : (
              <select
                className="field-input"
                value={form.assetNumber}
                onChange={(event) => updateField("assetNumber", event.target.value)}
              >
                {inventoryCategories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            )}
            {errors.assetNumber ? <span className="field-error">{errors.assetNumber}</span> : null}
          </div>

          <label className="grid gap-1.5">
            <span className="field-label">รายการ</span>
            <input
              className="field-input"
              value={form.itemName}
              onChange={(event) => updateField("itemName", event.target.value)}
              placeholder="เช่น โต๊ะทำงาน"
            />
            {errors.itemName ? <span className="field-error">{errors.itemName}</span> : null}
          </label>

          <label className="grid gap-1.5">
            <span className="field-label">สภาพการใช้งาน</span>
            <select
              className="field-input"
              value={form.condition}
              onChange={(event) => updateField("condition", event.target.value as InventoryCondition)}
            >
              {inventoryConditions.map((condition) => (
                <option key={condition} value={condition}>
                  {condition}
                </option>
              ))}
            </select>
            {errors.condition ? <span className="field-error">{errors.condition}</span> : null}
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

          <div className="grid gap-2">
            <span className="field-label">รูปภาพ</span>
            {imagePreview ? (
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                <img
                  src={getDisplayImageUrl(imagePreview)}
                  alt="ตัวอย่างรูปพัสดุ"
                  className="h-48 w-full object-cover"
                />
              </div>
            ) : (
              <div className="grid h-36 place-items-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-slate-400">
                <ImageOff size={28} aria-hidden="true" />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-md bg-sky-700 px-3 text-sm font-semibold text-white">
                <Camera size={18} aria-hidden="true" />
                เลือกรูป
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
                className="inline-flex h-12 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700"
              >
                <X size={18} aria-hidden="true" />
                ลบรูป
              </button>
            </div>
            {errors.imageUrl ? <span className="field-error">{errors.imageUrl}</span> : null}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-md bg-slate-950 px-4 text-sm font-semibold text-white disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 size={18} className="animate-spin" aria-hidden="true" />
            ) : editingId ? (
              <Save size={18} aria-hidden="true" />
            ) : (
              <Plus size={18} aria-hidden="true" />
            )}
            {submitting ? "กำลังบันทึก" : editingId ? "บันทึกการแก้ไข" : "บันทึกพัสดุ"}
          </button>
        </form>
      </section>

      <section className="grid gap-3">
        <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-soft">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} aria-hidden="true" />
              <input
                className="field-input pl-10"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="ค้นหาพัสดุ"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadItems(true)}
              disabled={refreshing}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 disabled:opacity-60"
            >
              <RefreshCw
                size={16}
                className={refreshing ? "animate-spin" : undefined}
                aria-hidden="true"
              />
              โหลดใหม่
            </button>
          </div>

          <p className="mt-2 text-xs font-medium text-slate-500">
            ระบบจำข้อมูลไว้เพื่อให้เปิดเร็วขึ้น หาของไม่เจอ? กด Reload
          </p>

          <div className="flex flex-wrap gap-2">
            <FilterChip
              active={statusFilter === "ทั้งหมด" && imageFilter === "ทั้งหมด"}
              count={statusFilterCounts["ทั้งหมด"]}
              onClick={() => {
                setStatusFilter("ทั้งหมด");
                setImageFilter("ทั้งหมด");
              }}
            >
              ทั้งหมด
            </FilterChip>
            {borrowStatusFilters.map((status) => (
              <FilterChip
                key={status}
                active={statusFilter === status}
                count={statusFilterCounts[status]}
                onClick={() =>
                  setStatusFilter((current) => (current === status ? "ทั้งหมด" : status))
                }
              >
                {status}
              </FilterChip>
            ))}
            <FilterChip
              active={imageFilter === "มีรูป"}
              count={imageFilterCounts["มีรูป"]}
              onClick={() =>
                setImageFilter((current) => (current === "มีรูป" ? "ทั้งหมด" : "มีรูป"))
              }
            >
              มีรูป
            </FilterChip>
            <FilterChip
              active={imageFilter === "ไม่มีรูป"}
              count={imageFilterCounts["ไม่มีรูป"]}
              onClick={() =>
                setImageFilter((current) => (current === "ไม่มีรูป" ? "ทั้งหมด" : "ไม่มีรูป"))
              }
            >
              ไม่มีรูป
            </FilterChip>
          </div>
        </div>

        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={() => void loadItems(true)} />
        ) : filteredItems.length === 0 ? (
          <EmptyState label={items.length === 0 ? "ยังไม่มีพัสดุ" : "ไม่พบพัสดุตามเงื่อนไข"} />
        ) : (
          <div className="grid gap-3">
            {filteredItems.map((item) => (
              <article
                key={item.id}
                onClick={() => setDetailTarget(item)}
                className="cursor-pointer rounded-lg border border-slate-200 bg-white p-3 shadow-soft transition hover:border-sky-300"
              >
                <div className="flex gap-3">
                  <div className="h-24 w-24 shrink-0 overflow-hidden rounded-md bg-slate-100">
                    {item.imageUrl ? (
                      <img
                        src={getDisplayImageUrl(item.imageUrl)}
                        alt={item.itemName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="grid h-full w-full place-items-center text-slate-400">
                        <ImageOff size={24} aria-hidden="true" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="break-all text-xs font-semibold text-slate-500">{item.assetNumber}</p>
                    <h3 className="mt-2 break-words text-base font-bold text-slate-950">{item.itemName}</h3>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <StatusBadge type="inventoryBorrow" value={displayBorrowStatus(item)} />
                      <StatusBadge type="condition" value={item.condition} />
                    </div>
                    {item.note ? (
                      <p className="mt-1 line-clamp-2 text-sm leading-6 text-slate-600">{item.note}</p>
                    ) : null}
                  </div>
                </div>

                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={(event) => {
                      stopAction(event);
                      setDetailTarget(item);
                    }}
                    className="icon-button"
                    aria-label="ดูรายละเอียด"
                  >
                    <Eye size={17} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={(event) => {
                      stopAction(event);
                      startEdit(item);
                    }}
                    className="icon-button"
                    aria-label="แก้ไข"
                  >
                    <Edit3 size={17} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={(event) => {
                      stopAction(event);
                      openDeleteDialog(item);
                    }}
                    className="icon-button text-red-600"
                    aria-label="ลบ"
                  >
                    <Trash2 size={17} aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {detailTarget ? (
        <div className="fixed inset-0 z-40 flex items-end bg-slate-950/45 p-3 sm:items-center sm:justify-center">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white shadow-soft">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200 bg-white p-3">
              <div className="min-w-0">
                <p className="break-all text-xs font-semibold text-slate-500">{detailTarget.assetNumber}</p>
                <h2 className="truncate text-base font-bold text-slate-950">{detailTarget.itemName}</h2>
              </div>
              <button type="button" onClick={() => setDetailTarget(null)} className="icon-button" aria-label="ปิด">
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="grid gap-4 p-4">
              {detailTarget.imageUrl ? (
                <img
                  src={getDisplayImageUrl(detailTarget.imageUrl)}
                  alt={detailTarget.itemName}
                  className="max-h-[58vh] w-full rounded-lg object-contain"
                />
              ) : (
                <div className="grid h-56 place-items-center rounded-lg bg-slate-100 text-slate-400">
                  <ImageOff size={32} aria-hidden="true" />
                </div>
              )}

              <div className="grid gap-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">สภาพ</span>
                  <StatusBadge type="condition" value={detailTarget.condition} />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-500">สถานะการยืม</span>
                  <StatusBadge type="inventoryBorrow" value={displayBorrowStatus(detailTarget)} />
                </div>
                {detailTarget.currentBorrower ? (
                  <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3">
                    <div>
                      <p className="text-slate-500">ผู้ยืมปัจจุบัน</p>
                      <p className="mt-1 break-words font-semibold text-slate-800">
                        {detailTarget.currentBorrower}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">กำหนดคืน</p>
                      <p className="mt-1 font-semibold text-slate-800">
                        {formatDate(detailTarget.dueDate)}
                      </p>
                    </div>
                  </div>
                ) : null}
                <div>
                  <p className="text-slate-500">หมายเหตุ</p>
                  <p className="mt-1 whitespace-pre-wrap leading-6 text-slate-800">
                    {detailTarget.note || "-"}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    startEdit(detailTarget);
                    setDetailTarget(null);
                  }}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-md border border-slate-300 text-sm font-semibold text-slate-700"
                >
                  <Edit3 size={17} aria-hidden="true" />
                  แก้ไข
                </button>
                <button
                  type="button"
                  onClick={() => openDeleteDialog(detailTarget)}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-md bg-red-600 text-sm font-semibold text-white"
                >
                  <Trash2 size={17} aria-hidden="true" />
                  ลบ
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ลบพัสดุ"
        description={
          deleteTarget
            ? deleteTarget.borrowStatus === "พร้อมใช้"
              ? `ต้องการลบ "${deleteTarget.itemName}" ใช่ไหม กรุณาใส่รหัสยืนยันก่อนลบ`
              : `"${deleteTarget.itemName}" อยู่ในสถานะ ${deleteTarget.borrowStatus} ต้องปฏิเสธคำขอหรือคืนพัสดุก่อนจึงจะลบได้`
            : ""
        }
        loading={deleting}
        confirmLabel={
          deleteTarget?.borrowStatus === "พร้อมใช้" ? "ลบพัสดุ" : "ยังลบไม่ได้"
        }
        loadingLabel="กำลังลบ"
        confirmDisabled={
          deleteTarget?.borrowStatus !== "พร้อมใช้" || !deleteCode.trim()
        }
        verificationCode={deleteCode}
        verificationError={deleteCodeError}
        onVerificationCodeChange={
          deleteTarget?.borrowStatus === "พร้อมใช้"
            ? (value) => {
                setDeleteCode(value);
                setDeleteCodeError("");
              }
            : undefined
        }
        onCancel={closeDeleteDialog}
        onConfirm={confirmDelete}
      />
    </div>
  );
};
