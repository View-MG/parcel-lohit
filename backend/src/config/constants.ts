import { borrowRequestStatuses, inventoryBorrowStatuses, inventoryConditions } from "../types";

export const defaults = {
  inventoryCondition: inventoryConditions[0],
  inventoryBorrowStatus: inventoryBorrowStatuses[0],
  borrowRequestStatus: borrowRequestStatuses[0]
} as const;

export const imageUpload = {
  maxBytes: 5 * 1024 * 1024,
  allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"]
} as const;
