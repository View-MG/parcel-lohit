export const inventoryConditions = ["ปกติ", "เก่า", "ชำรุด", "สูญหาย"] as const;
export type InventoryCondition = (typeof inventoryConditions)[number];

export const inventoryBorrowStatuses = ["พร้อมใช้", "รออนุมัติ", "ถูกยืม"] as const;
export type InventoryBorrowStatus = (typeof inventoryBorrowStatuses)[number];

export const borrowRequestStatuses = [
  "รออนุมัติ",
  "อนุมัติแล้ว",
  "คืนแล้ว",
  "ปฏิเสธ"
] as const;
export type BorrowRequestStatus = (typeof borrowRequestStatuses)[number];

export type FieldErrors = Record<string, string>;

export interface InventoryInput {
  assetNumber: string;
  itemName: string;
  condition: InventoryCondition;
  note?: string;
  imageUrl?: string;
}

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

export interface BorrowInput {
  inventoryIds: string[];
  borrower: string;
  dueDate?: string;
  note?: string;
}

export interface BorrowRecord {
  sequence: number;
  id: string;
  requestId: string;
  inventoryId: string;
  assetNumber: string;
  itemName: string;
  borrower: string;
  status: BorrowRequestStatus;
  requestedAt: string;
  approvedAt: string;
  dueDate: string;
  returnedAt: string;
  note: string;
}

export interface BorrowActionResult {
  borrows: BorrowRecord[];
  inventories: InventoryItem[];
}

export interface BorrowFilters {
  inventoryId?: string;
  borrower?: string;
  status?: BorrowRequestStatus;
  search?: string;
}
