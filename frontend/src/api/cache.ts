import { api, onMutation } from "./client";
import type { BorrowRecord, InventoryItem } from "./types";

/**
 * Cache ข้อมูลไว้ในหน่วยความจำระดับโมดูล เพื่อไม่ให้สลับแท็บแล้วยิง API ใหม่ทุกครั้ง
 *
 * ข้อมูลจะโหลดใหม่เมื่อ
 * 1. เปิดเว็บใหม่ / refresh browser (cache เริ่มจากว่าง)
 * 2. ผู้ใช้กดปุ่มโหลดใหม่ (force = true)
 * 3. มีการเปลี่ยนแปลงข้อมูล เช่น เพิ่ม/แก้ไข/ลบพัสดุ หรือทำรายการยืม-คืน
 *    (client.ts จะเรียก invalidate ให้อัตโนมัติ)
 */
interface CacheSlot<T> {
  data: T | null;
  inFlight: Promise<T> | null;
}

const createSlot = <T>(): CacheSlot<T> => ({ data: null, inFlight: null });

const inventorySlot = createSlot<InventoryItem[]>();
const borrowSlot = createSlot<BorrowRecord[]>();

const loadInto = <T>(
  slot: CacheSlot<T>,
  fetcher: () => Promise<T>,
  force: boolean
): Promise<T> => {
  if (!force) {
    if (slot.data) return Promise.resolve(slot.data);
    if (slot.inFlight) return slot.inFlight;
  }

  const request = fetcher()
    .then((data) => {
      slot.data = data;
      slot.inFlight = null;
      return data;
    })
    .catch((error) => {
      slot.inFlight = null;
      throw error;
    });

  slot.inFlight = request;
  return request;
};

/** อ่านค่าที่ cache ไว้แบบทันที (ไม่ยิง API) ใช้ตอน mount เพื่อไม่ให้เห็น spinner ซ้ำ */
export const peekInventory = () => inventorySlot.data;
export const peekBorrows = () => borrowSlot.data;

export const loadInventory = (force = false) =>
  loadInto(inventorySlot, () => api.listInventory(), force);

export const loadBorrows = (force = false) =>
  loadInto(borrowSlot, () => api.listBorrow(), force);

export const invalidateInventory = () => {
  inventorySlot.data = null;
  inventorySlot.inFlight = null;
};

export const invalidateBorrows = () => {
  borrowSlot.data = null;
  borrowSlot.inFlight = null;
};

export const invalidateAll = () => {
  invalidateInventory();
  invalidateBorrows();
};

// ยืม-คืนเปลี่ยนทั้งสถานะคำขอและสถานะพัสดุ จึงต้องล้างทั้งสองฝั่ง
onMutation((path) => {
  if (path.startsWith("/borrow")) invalidateAll();
  else if (path.startsWith("/inventory")) invalidateInventory();
});
