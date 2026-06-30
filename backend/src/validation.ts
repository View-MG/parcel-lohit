import { imageUpload } from "./config/constants";
import {
  inventoryConditions,
  type BorrowInput,
  type FieldErrors,
  type InventoryInput
} from "./types";

const assetNumberPattern = /^อบจ\s?\d-\d{2}-\d{2}-\d{3}-\d{2}$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

type ParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; errors: FieldErrors };

const isRecord = (payload: unknown): payload is Record<string, unknown> =>
  typeof payload === "object" && payload !== null;

const readValue = (payload: Record<string, unknown>, keys: string[]) => {
  for (const key of keys) {
    if (payload[key] !== undefined) return payload[key];
  }
  return undefined;
};

const toText = (value: unknown) => (typeof value === "string" ? value.trim() : "");

const isValidUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

const localDateString = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const isValidDateString = (value: string) => {
  if (!datePattern.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  );
};

export const parseInventoryInput = (
  payload: unknown,
  options: { partial?: boolean } = {}
): ParseResult<Partial<InventoryInput>> => {
  const errors: FieldErrors = {};
  const value: Partial<InventoryInput> = {};

  if (!isRecord(payload)) {
    return { ok: false, errors: { body: "ข้อมูลที่ส่งมาต้องเป็น object" } };
  }

  const assetNumber = readValue(payload, ["assetNumber", "หมายเลขพัสดุ"]);
  if (assetNumber !== undefined || !options.partial) {
    const text = toText(assetNumber);
    if (!text) errors.assetNumber = "กรุณากรอกหมายเลขพัสดุ";
    else if (!assetNumberPattern.test(text)) {
      errors.assetNumber = "รูปแบบต้องเป็น อบจ 0-00-00-000-00";
    } else {
      value.assetNumber = text;
    }
  }

  const itemName = readValue(payload, ["itemName", "รายการ"]);
  if (itemName !== undefined || !options.partial) {
    const text = toText(itemName);
    if (!text) errors.itemName = "กรุณากรอกรายการ";
    else value.itemName = text;
  }

  const condition = readValue(payload, ["condition", "สภาพการใช้งาน"]);
  if (condition !== undefined || !options.partial) {
    const text = toText(condition);
    if (!inventoryConditions.includes(text as never)) {
      errors.condition = "สภาพการใช้งานไม่ถูกต้อง";
    } else {
      value.condition = text as InventoryInput["condition"];
    }
  }

  const note = readValue(payload, ["note", "หมายเหตุ"]);
  if (note !== undefined) value.note = toText(note);

  const imageUrl = readValue(payload, ["imageUrl", "รูปภาพ"]);
  if (imageUrl !== undefined) {
    const text = toText(imageUrl);
    if (text && !isValidUrl(text)) errors.imageUrl = "ลิงก์รูปภาพไม่ถูกต้อง";
    else value.imageUrl = text;
  }

  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
};

export const parseBorrowInput = (payload: unknown): ParseResult<BorrowInput> => {
  const errors: FieldErrors = {};

  if (!isRecord(payload)) {
    return { ok: false, errors: { body: "ข้อมูลที่ส่งมาต้องเป็น object" } };
  }

  const inventoryId = toText(readValue(payload, ["inventoryId", "พัสดุ_id"]));
  const borrower = toText(readValue(payload, ["borrower", "ผู้ยืม"]));
  const dueDate = toText(readValue(payload, ["dueDate", "กำหนดคืน"]));
  const note = toText(readValue(payload, ["note", "หมายเหตุ"]));

  if (!inventoryId) errors.inventoryId = "ไม่พบรหัสพัสดุ";
  if (!borrower) errors.borrower = "กรุณากรอกชื่อผู้ยืม";

  if (dueDate) {
    if (!isValidDateString(dueDate)) {
      errors.dueDate = "กำหนดคืนไม่ถูกต้อง";
    } else if (dueDate < localDateString()) {
      errors.dueDate = "กำหนดคืนต้องไม่เป็นวันที่ย้อนหลัง";
    }
  }

  return Object.keys(errors).length
    ? { ok: false, errors }
    : { ok: true, value: { inventoryId, borrower, dueDate, note } };
};

export const validateImageFile = (file?: Express.Multer.File): ParseResult<Express.Multer.File> => {
  const errors: FieldErrors = {};

  if (!file) {
    return { ok: false, errors: { image: "กรุณาแนบรูปภาพ" } };
  }

  if (!imageUpload.allowedMimeTypes.includes(file.mimetype as never)) {
    errors.image = "รองรับเฉพาะ jpg, png และ webp";
  }

  if (file.size > imageUpload.maxBytes) {
    errors.image = "ไฟล์รูปภาพต้องไม่เกิน 5 MB";
  }

  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value: file };
};
