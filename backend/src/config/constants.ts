import {
  borrowRequestStatuses,
  inventoryBorrowStatuses,
  inventoryConditions
} from "../types";

export const sheets = {
  inventory: {
    title: "inventory",
    lastColumn: "J",
    headers: [
      "ลำดับ",
      "id",
      "หมายเลขพัสดุ",
      "รายการ",
      "สภาพการใช้งาน",
      "สถานะการยืม",
      "ผู้ยืมปัจจุบัน",
      "กำหนดคืน",
      "หมายเหตุ",
      "รูปภาพ"
    ]
  },
  borrow: {
    title: "borrow",
    lastColumn: "M",
    headers: [
      "ลำดับ",
      "id",
      "รหัสคำขอ",
      "พัสดุ_id",
      "หมายเลขพัสดุ",
      "รายการ",
      "ผู้ยืม",
      "สถานะคำขอ",
      "วันที่ขอยืม",
      "วันที่อนุมัติ",
      "กำหนดคืน",
      "วันที่คืนจริง",
      "หมายเหตุ"
    ]
  }
} as const;

export const defaults = {
  inventoryCondition: inventoryConditions[0],
  inventoryBorrowStatus: inventoryBorrowStatuses[0],
  borrowRequestStatus: borrowRequestStatuses[0]
} as const;

/** จำนวนพัสดุสูงสุดที่ยืมได้ในคำขอเดียว */
export const maxBorrowItems = 20;

export const imageUpload = {
  maxBytes: 5 * 1024 * 1024,
  allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"]
} as const;
