import {
  inventoryConditions,
  type FieldErrors,
  type InventoryCondition
} from "../api/types";

export interface InventoryFormState {
  assetNumber: string;
  itemName: string;
  condition: InventoryCondition;
  note: string;
  imageUrl: string;
}

export interface BorrowFormState {
  borrower: string;
  dueDate: string;
  note: string;
}

const assetNumberPattern = /^อบจ\s?\d-\d{2}-\d{2}-\d{3}-\d{2}$/;

const isHttpUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

export const todayDateValue = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const emptyInventoryForm: InventoryFormState = {
  assetNumber: "",
  itemName: "",
  condition: inventoryConditions[0],
  note: "",
  imageUrl: ""
};

export const emptyBorrowForm: BorrowFormState = {
  borrower: "",
  dueDate: "",
  note: ""
};

export const validateInventoryForm = (form: InventoryFormState): FieldErrors => {
  const errors: FieldErrors = {};

  if (!form.assetNumber.trim()) {
    errors.assetNumber = "กรุณากรอกหมายเลขพัสดุ";
  } else if (!assetNumberPattern.test(form.assetNumber.trim())) {
    errors.assetNumber = "รูปแบบต้องเป็น อบจ 0-00-00-000-00";
  }

  if (!form.itemName.trim()) errors.itemName = "กรุณากรอกรายการ";
  if (!inventoryConditions.includes(form.condition)) errors.condition = "สภาพไม่ถูกต้อง";
  if (form.imageUrl.trim() && !isHttpUrl(form.imageUrl.trim())) {
    errors.imageUrl = "ลิงก์รูปภาพไม่ถูกต้อง";
  }

  return errors;
};

export const validateBorrowForm = (form: BorrowFormState): FieldErrors => {
  const errors: FieldErrors = {};
  if (!form.borrower.trim()) errors.borrower = "กรุณากรอกชื่อผู้ยืม";
  if (form.dueDate && form.dueDate < todayDateValue()) {
    errors.dueDate = "กำหนดคืนต้องไม่เป็นวันที่ย้อนหลัง";
  }
  return errors;
};
