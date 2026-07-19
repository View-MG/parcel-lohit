export const inventoryConditions = ["ปกติ", "เก่า", "ชำรุด", "สูญหาย"] as const;
export type InventoryCondition = (typeof inventoryConditions)[number];

// ประเภทพัสดุที่ไม่ใช่ครุภัณฑ์ (เลือกจาก dropdown แทนการกรอกเลข อบจ.)
export const inventoryCategories = [
  "สร้าง",
  "สอน",
  "สพค",
  "สพช",
  "สวัส",
  "ศึกษา",
  "อื่นๆ"
] as const;
export type InventoryCategory = (typeof inventoryCategories)[number];

export const inventoryBorrowStatuses = ["พร้อมใช้", "รออนุมัติ", "ถูกยืม"] as const;
export type InventoryBorrowStatus = (typeof inventoryBorrowStatuses)[number];

export const borrowRequestStatuses = [
  "รออนุมัติ",
  "อนุมัติแล้ว",
  "คืนแล้ว",
  "ปฏิเสธ"
] as const;
export type BorrowRequestStatus = (typeof borrowRequestStatuses)[number];

export interface InventoryItem {
  id: string;
  sequence: number;
  assetNumber: string;
  itemName: string;
  condition: InventoryCondition;
  borrowStatus: InventoryBorrowStatus;
  currentBorrower: string;
  dueDate: string;
  note: string;
  imageUrl: string;
}

export interface InventoryPayload {
  assetNumber: string;
  itemName: string;
  condition: InventoryCondition;
  note?: string;
  imageUrl?: string;
}

export interface BorrowRecord {
  sequence: number;
  id: string;
  groupId: string;
  inventoryId: string;
  assetNumber: string;
  itemName: string;
  quantity: number;
  borrower: string;
  status: BorrowRequestStatus;
  requestedAt: string;
  approvedAt: string;
  dueDate: string;
  returnedAt: string;
  note: string;
  imageUrl: string;
}

export interface BorrowPayload {
  inventoryId: string;
  borrower: string;
  dueDate?: string;
  note?: string;
}

export interface BorrowBatchPayload {
  items: Array<{ inventoryId: string; quantity: number }>;
  borrower: string;
  dueDate?: string;
  note?: string;
  imageUrl?: string;
}

export interface BorrowActionResult {
  borrow: BorrowRecord;
  inventory: InventoryItem;
}

export interface BorrowBatchResult {
  borrows: BorrowRecord[];
  inventory: InventoryItem[];
}

export interface BorrowFilters {
  inventoryId?: string;
  borrower?: string;
  status?: BorrowRequestStatus;
  search?: string;
}

export type FieldErrors = Record<string, string>;
