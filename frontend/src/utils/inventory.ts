import { inventoryBorrowStatuses } from "../api/types";
import type { InventoryBorrowStatus, InventoryItem } from "../api/types";

export const unavailableBorrowLabel = "ไม่พร้อมใช้งาน";

export type BorrowStatusDisplay = InventoryBorrowStatus | typeof unavailableBorrowLabel;

export const borrowStatusFilters = [
  ...inventoryBorrowStatuses,
  unavailableBorrowLabel
] as const;

// สภาพที่ไม่ใช่ "ปกติ" ยืมไม่ได้ — ถ้าสถานะการยืมยังเป็น "พร้อมใช้"
// ให้แสดงเป็น "ไม่พร้อมใช้งาน" เพื่อไม่ให้ badge ขัดกับความจริง
// (ถ้ากำลัง "รออนุมัติ"/"ถูกยืม" อยู่ ให้คงสถานะจริงไว้)
export const displayBorrowStatus = (item: InventoryItem): BorrowStatusDisplay =>
  item.condition !== "ปกติ" && item.borrowStatus === "พร้อมใช้"
    ? unavailableBorrowLabel
    : item.borrowStatus;
