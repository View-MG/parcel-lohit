import type {
  BorrowRequestStatus,
  InventoryBorrowStatus,
  InventoryCondition
} from "../api/types";

const conditionClasses: Record<InventoryCondition, string> = {
  ปกติ: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  เก่า: "bg-amber-50 text-amber-800 ring-amber-200",
  ชำรุด: "bg-red-50 text-red-800 ring-red-200",
  สูญหาย: "bg-zinc-100 text-zinc-800 ring-zinc-300"
};

const inventoryBorrowClasses: Record<InventoryBorrowStatus, string> = {
  พร้อมใช้: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  รออนุมัติ: "bg-amber-50 text-amber-900 ring-amber-200",
  ถูกยืม: "bg-red-50 text-red-800 ring-red-200"
};

const requestClasses: Record<BorrowRequestStatus, string> = {
  รออนุมัติ: "bg-amber-50 text-amber-900 ring-amber-200",
  อนุมัติแล้ว: "bg-sky-50 text-sky-800 ring-sky-200",
  คืนแล้ว: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  ปฏิเสธ: "bg-zinc-100 text-zinc-700 ring-zinc-300"
};

type BadgeProps =
  | { value: InventoryCondition; type: "condition" }
  | { value: InventoryBorrowStatus; type: "inventoryBorrow" }
  | { value: BorrowRequestStatus; type: "borrowRequest" };

export const StatusBadge = ({ value, type }: BadgeProps) => {
  const classes =
    type === "condition"
      ? conditionClasses[value as InventoryCondition]
      : type === "inventoryBorrow"
        ? inventoryBorrowClasses[value as InventoryBorrowStatus]
        : requestClasses[value as BorrowRequestStatus];

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${classes}`}
    >
      {value}
    </span>
  );
};
