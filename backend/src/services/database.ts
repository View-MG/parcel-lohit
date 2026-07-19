import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { defaults } from "../config/constants";
import { env } from "../config/env";
import type {
  BorrowActionResult,
  BorrowBatchInput,
  BorrowBatchResult,
  BorrowFilters,
  BorrowInput,
  BorrowRecord,
  InventoryInput,
  InventoryItem
} from "../types";
import { HttpError } from "../utils/http";

const borrowableCondition = "ปกติ";

mkdirSync(dirname(env.databasePath), { recursive: true });

const database = new DatabaseSync(env.databasePath);
database.exec("PRAGMA journal_mode = WAL");
database.exec("PRAGMA foreign_keys = ON");
database.exec(`
  CREATE TABLE IF NOT EXISTS inventory (
    sequence INTEGER NOT NULL UNIQUE,
    id TEXT PRIMARY KEY,
    asset_number TEXT NOT NULL,
    item_name TEXT NOT NULL,
    condition TEXT NOT NULL CHECK (condition IN ('ปกติ', 'เก่า', 'ชำรุด', 'สูญหาย')),
    borrow_status TEXT NOT NULL CHECK (borrow_status IN ('พร้อมใช้', 'รออนุมัติ', 'ถูกยืม')),
    current_borrower TEXT NOT NULL DEFAULT '',
    due_date TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    image_data TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS borrow_group (
    id TEXT PRIMARY KEY,
    image_data TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS borrow (
    sequence INTEGER NOT NULL UNIQUE,
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL,
    inventory_id TEXT NOT NULL,
    asset_number TEXT NOT NULL,
    item_name TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 999),
    borrower TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('รออนุมัติ', 'อนุมัติแล้ว', 'คืนแล้ว', 'ปฏิเสธ')),
    requested_at TEXT NOT NULL,
    approved_at TEXT NOT NULL DEFAULT '',
    due_date TEXT NOT NULL DEFAULT '',
    returned_at TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT ''
  );

  CREATE INDEX IF NOT EXISTS idx_inventory_status ON inventory (borrow_status);
  CREATE INDEX IF NOT EXISTS idx_borrow_group ON borrow (group_id);
  CREATE INDEX IF NOT EXISTS idx_borrow_inventory ON borrow (inventory_id);
  CREATE INDEX IF NOT EXISTS idx_borrow_status ON borrow (status);
  CREATE INDEX IF NOT EXISTS idx_borrow_requested ON borrow (requested_at DESC);
`);

interface InventoryRow {
  sequence: number;
  id: string;
  assetNumber: string;
  itemName: string;
  condition: InventoryItem["condition"];
  borrowStatus: InventoryItem["borrowStatus"];
  currentBorrower: string;
  dueDate: string;
  note: string;
  imageUrl: string;
}

interface BorrowRow {
  sequence: number;
  id: string;
  groupId: string;
  inventoryId: string;
  assetNumber: string;
  itemName: string;
  quantity: number;
  borrower: string;
  status: BorrowRecord["status"];
  requestedAt: string;
  approvedAt: string;
  dueDate: string;
  returnedAt: string;
  note: string;
  imageUrl: string;
}

const inventorySelect = `
  SELECT
    sequence,
    id,
    asset_number AS assetNumber,
    item_name AS itemName,
    condition,
    borrow_status AS borrowStatus,
    current_borrower AS currentBorrower,
    due_date AS dueDate,
    note,
    image_data AS imageUrl
  FROM inventory
`;

const borrowSelect = `
  SELECT
    b.sequence,
    b.id,
    b.group_id AS groupId,
    b.inventory_id AS inventoryId,
    b.asset_number AS assetNumber,
    b.item_name AS itemName,
    b.quantity,
    b.borrower,
    b.status,
    b.requested_at AS requestedAt,
    b.approved_at AS approvedAt,
    b.due_date AS dueDate,
    b.returned_at AS returnedAt,
    b.note,
    COALESCE(g.image_data, '') AS imageUrl
  FROM borrow AS b
  LEFT JOIN borrow_group AS g ON g.id = b.group_id
`;

const toInventoryItem = (row: InventoryRow): InventoryItem => ({ ...row });
const toBorrowRecord = (row: BorrowRow): BorrowRecord => ({ ...row });

const getInventoryById = (id: string) => {
  const row = database.prepare(`${inventorySelect} WHERE id = ?`).get(id) as
    | (InventoryRow & Record<string, unknown>)
    | undefined;
  return row ? toInventoryItem(row) : undefined;
};

const getBorrowById = (id: string) => {
  const row = database.prepare(`${borrowSelect} WHERE b.id = ?`).get(id) as
    | (BorrowRow & Record<string, unknown>)
    | undefined;
  return row ? toBorrowRecord(row) : undefined;
};

const getBorrowByGroup = (groupId: string) =>
  (
    database
      .prepare(`${borrowSelect} WHERE b.group_id = ? ORDER BY b.sequence ASC`)
      .all(groupId) as unknown as BorrowRow[]
  ).map(toBorrowRecord);

const nextSequence = (table: "inventory" | "borrow") => {
  const row = database
    .prepare(`SELECT COALESCE(MAX(sequence), 0) + 1 AS value FROM ${table}`)
    .get() as { value: number };
  return Number(row.value);
};

const withTransaction = <T>(operation: () => T): T => {
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = operation();
    database.exec("COMMIT");
    return result;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
};

const insertInventory = (item: InventoryItem) => {
  database
    .prepare(`
      INSERT INTO inventory (
        sequence, id, asset_number, item_name, condition, borrow_status,
        current_borrower, due_date, note, image_data
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      item.sequence,
      item.id,
      item.assetNumber,
      item.itemName,
      item.condition,
      item.borrowStatus,
      item.currentBorrower,
      item.dueDate,
      item.note,
      item.imageUrl
    );
};

const updateInventoryRecord = (item: InventoryItem) => {
  database
    .prepare(`
      UPDATE inventory SET
        asset_number = ?, item_name = ?, condition = ?, borrow_status = ?,
        current_borrower = ?, due_date = ?, note = ?, image_data = ?
      WHERE id = ?
    `)
    .run(
      item.assetNumber,
      item.itemName,
      item.condition,
      item.borrowStatus,
      item.currentBorrower,
      item.dueDate,
      item.note,
      item.imageUrl,
      item.id
    );
};

const insertBorrow = (borrow: BorrowRecord) => {
  database
    .prepare(`
      INSERT INTO borrow (
        sequence, id, group_id, inventory_id, asset_number, item_name, quantity,
        borrower, status, requested_at, approved_at, due_date, returned_at, note
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      borrow.sequence,
      borrow.id,
      borrow.groupId,
      borrow.inventoryId,
      borrow.assetNumber,
      borrow.itemName,
      borrow.quantity,
      borrow.borrower,
      borrow.status,
      borrow.requestedAt,
      borrow.approvedAt,
      borrow.dueDate,
      borrow.returnedAt,
      borrow.note
    );
};

const insertBorrowGroup = (groupId: string, imageData: string) => {
  database
    .prepare("INSERT INTO borrow_group (id, image_data) VALUES (?, ?)")
    .run(groupId, imageData);
};

const updateBorrowRecord = (borrow: BorrowRecord) => {
  database
    .prepare(`
      UPDATE borrow SET
        group_id = ?, inventory_id = ?, asset_number = ?, item_name = ?, quantity = ?,
        borrower = ?, status = ?, requested_at = ?, approved_at = ?, due_date = ?,
        returned_at = ?, note = ?
      WHERE id = ?
    `)
    .run(
      borrow.groupId,
      borrow.inventoryId,
      borrow.assetNumber,
      borrow.itemName,
      borrow.quantity,
      borrow.borrower,
      borrow.status,
      borrow.requestedAt,
      borrow.approvedAt,
      borrow.dueDate,
      borrow.returnedAt,
      borrow.note,
      borrow.id
    );
};

const requireBorrowableInventory = (inventoryId: string) => {
  const item = getInventoryById(inventoryId);
  if (!item) throw new HttpError(404, "ไม่พบพัสดุ");
  if (item.borrowStatus !== "พร้อมใช้") {
    throw new HttpError(409, `${item.itemName} อยู่ในสถานะ ${item.borrowStatus}`);
  }
  if (item.condition !== borrowableCondition) {
    throw new HttpError(409, `${item.itemName} สภาพ ${item.condition} ไม่สามารถยืมได้`);
  }
  return item;
};

export const listInventory = (): InventoryItem[] =>
  (
    database.prepare(`${inventorySelect} ORDER BY sequence ASC`).all() as unknown as InventoryRow[]
  ).map(toInventoryItem);

export const createInventoryItem = (input: InventoryInput): InventoryItem =>
  withTransaction(() => {
    const item: InventoryItem = {
      sequence: nextSequence("inventory"),
      id: randomUUID(),
      assetNumber: input.assetNumber,
      itemName: input.itemName,
      condition: input.condition,
      borrowStatus: defaults.inventoryBorrowStatus,
      currentBorrower: "",
      dueDate: "",
      note: input.note ?? "",
      imageUrl: input.imageUrl ?? ""
    };
    insertInventory(item);
    return item;
  });

export const updateInventoryItem = (
  id: string,
  input: Partial<InventoryInput>
): InventoryItem =>
  withTransaction(() => {
    const current = getInventoryById(id);
    if (!current) throw new HttpError(404, "ไม่พบพัสดุ");
    const item: InventoryItem = { ...current, ...input };
    updateInventoryRecord(item);
    return item;
  });

export const deleteInventoryItem = (id: string): void =>
  withTransaction(() => {
    const current = getInventoryById(id);
    if (!current) throw new HttpError(404, "ไม่พบพัสดุ");
    if (current.borrowStatus !== "พร้อมใช้") {
      throw new HttpError(409, "ต้องปฏิเสธคำขอหรือคืนพัสดุก่อนจึงจะลบได้");
    }
    database.prepare("DELETE FROM inventory WHERE id = ?").run(id);
  });

export interface InventoryImportResult {
  inserted: number;
  updated: number;
}

export const checkpointDatabase = () => {
  database.prepare("PRAGMA wal_checkpoint(TRUNCATE)").all();
};

export const importInventoryItems = (sourceItems: InventoryItem[]): InventoryImportResult =>
  withTransaction(() => {
    let inserted = 0;
    let updated = 0;
    let fallbackSequence = nextSequence("inventory");
    const sequenceOwnerStatement = database.prepare(
      "SELECT id FROM inventory WHERE sequence = ?"
    );
    const updateImportedStatement = database.prepare(`
      UPDATE inventory SET
        sequence = ?, asset_number = ?, item_name = ?, condition = ?, borrow_status = ?,
        current_borrower = ?, due_date = ?, note = ?, image_data = ?
      WHERE id = ?
    `);

    sourceItems.forEach((sourceItem) => {
      const existing = getInventoryById(sourceItem.id);
      const owner = sequenceOwnerStatement.get(sourceItem.sequence) as
        | { id: string }
        | undefined;
      const sequence =
        !owner || owner.id === sourceItem.id ? sourceItem.sequence : fallbackSequence++;
      const item = { ...sourceItem, sequence };

      if (existing) {
        updateImportedStatement.run(
          item.sequence,
          item.assetNumber,
          item.itemName,
          item.condition,
          item.borrowStatus,
          item.currentBorrower,
          item.dueDate,
          item.note,
          item.imageUrl,
          item.id
        );
        updated += 1;
      } else {
        insertInventory(item);
        inserted += 1;
      }
    });

    return { inserted, updated };
  });

export const listBorrowRecords = (filters: BorrowFilters = {}): BorrowRecord[] => {
  const clauses: string[] = [];
  const parameters: string[] = [];

  if (filters.inventoryId) {
    clauses.push("b.inventory_id = ?");
    parameters.push(filters.inventoryId);
  }
  if (filters.status) {
    clauses.push("b.status = ?");
    parameters.push(filters.status);
  }
  if (filters.borrower) {
    clauses.push("b.borrower LIKE ?");
    parameters.push(`%${filters.borrower.trim()}%`);
  }
  if (filters.search) {
    clauses.push("(b.asset_number LIKE ? OR b.item_name LIKE ? OR b.borrower LIKE ?)");
    const keyword = `%${filters.search.trim()}%`;
    parameters.push(keyword, keyword, keyword);
  }

  const where = clauses.length ? ` WHERE ${clauses.join(" AND ")}` : "";
  return (
    database
      .prepare(`${borrowSelect}${where} ORDER BY b.requested_at DESC, b.sequence DESC`)
      .all(...parameters) as unknown as BorrowRow[]
  ).map(toBorrowRecord);
};

export const createBorrowRequest = (input: BorrowInput): BorrowActionResult =>
  withTransaction(() => {
    const inventory = requireBorrowableInventory(input.inventoryId);
    const groupId = randomUUID();
    const borrow: BorrowRecord = {
      sequence: nextSequence("borrow"),
      id: randomUUID(),
      groupId,
      inventoryId: inventory.id,
      assetNumber: inventory.assetNumber,
      itemName: inventory.itemName,
      quantity: 1,
      borrower: input.borrower,
      status: "รออนุมัติ",
      requestedAt: new Date().toISOString(),
      approvedAt: "",
      dueDate: input.dueDate ?? "",
      returnedAt: "",
      note: input.note ?? "",
      imageUrl: ""
    };
    const nextInventory: InventoryItem = {
      ...inventory,
      borrowStatus: "รออนุมัติ",
      currentBorrower: borrow.borrower,
      dueDate: borrow.dueDate
    };
    insertBorrowGroup(groupId, "");
    insertBorrow(borrow);
    updateInventoryRecord(nextInventory);
    return { borrow, inventory: nextInventory };
  });

export const createBorrowBatch = (input: BorrowBatchInput): BorrowBatchResult =>
  withTransaction(() => {
    if (new Set(input.items.map((item) => item.inventoryId)).size !== input.items.length) {
      throw new HttpError(400, "มีรายการพัสดุซ้ำในคำขอ");
    }

    const sourceInventory = input.items.map((requested) => ({
      requested,
      inventory: requireBorrowableInventory(requested.inventoryId)
    }));
    const groupId = randomUUID();
    const requestedAt = new Date().toISOString();
    const firstSequence = nextSequence("borrow");
    const borrows = sourceInventory.map(({ requested, inventory }, index): BorrowRecord => ({
      sequence: firstSequence + index,
      id: randomUUID(),
      groupId,
      inventoryId: inventory.id,
      assetNumber: inventory.assetNumber,
      itemName: inventory.itemName,
      quantity: requested.quantity,
      borrower: input.borrower,
      status: "รออนุมัติ",
      requestedAt,
      approvedAt: "",
      dueDate: input.dueDate ?? "",
      returnedAt: "",
      note: input.note ?? "",
      imageUrl: input.imageUrl ?? ""
    }));
    const inventory = sourceInventory.map(({ inventory }) => ({
      ...inventory,
      borrowStatus: "รออนุมัติ" as const,
      currentBorrower: input.borrower,
      dueDate: input.dueDate ?? ""
    }));

    insertBorrowGroup(groupId, input.imageUrl ?? "");
    borrows.forEach(insertBorrow);
    inventory.forEach(updateInventoryRecord);
    return { borrows, inventory };
  });

type BorrowTransition = "approve" | "reject" | "return";

const transitionBorrowRecords = (
  sourceBorrows: BorrowRecord[],
  transition: BorrowTransition
): BorrowBatchResult => {
  if (sourceBorrows.length === 0) throw new HttpError(404, "ไม่พบคำขอยืม");

  const pairs = sourceBorrows.map((borrow) => {
    const inventory = getInventoryById(borrow.inventoryId);
    if (!inventory) throw new HttpError(404, "ไม่พบพัสดุที่ผูกกับคำขอนี้");
    return { borrow, inventory };
  });

  pairs.forEach(({ borrow, inventory }) => {
    if (transition === "approve") {
      if (borrow.status !== "รออนุมัติ") {
        throw new HttpError(409, "อนุมัติได้เฉพาะคำขอที่รออนุมัติ");
      }
      if (inventory.borrowStatus !== "รออนุมัติ") {
        throw new HttpError(409, "สถานะพัสดุไม่สอดคล้อง กรุณาโหลดข้อมูลใหม่");
      }
      if (inventory.condition !== borrowableCondition) {
        throw new HttpError(409, `${inventory.itemName} ไม่อยู่ในสภาพที่อนุมัติให้ยืมได้`);
      }
    } else if (transition === "reject") {
      if (borrow.status !== "รออนุมัติ" || inventory.borrowStatus !== "รออนุมัติ") {
        throw new HttpError(409, "ปฏิเสธได้เฉพาะคำขอที่รออนุมัติ");
      }
    } else if (borrow.status !== "อนุมัติแล้ว" || inventory.borrowStatus !== "ถูกยืม") {
      throw new HttpError(409, "คืนได้เฉพาะคำขอที่อนุมัติแล้ว");
    }
  });

  const actionTime = new Date().toISOString();
  const borrows = pairs.map(({ borrow }) => {
    if (transition === "approve") {
      return { ...borrow, status: "อนุมัติแล้ว" as const, approvedAt: actionTime };
    }
    if (transition === "reject") return { ...borrow, status: "ปฏิเสธ" as const };
    return { ...borrow, status: "คืนแล้ว" as const, returnedAt: actionTime };
  });
  const inventory = pairs.map(({ borrow, inventory }) => {
    if (transition === "approve") {
      return {
        ...inventory,
        borrowStatus: "ถูกยืม" as const,
        currentBorrower: borrow.borrower,
        dueDate: borrow.dueDate
      };
    }
    return {
      ...inventory,
      borrowStatus: "พร้อมใช้" as const,
      currentBorrower: "",
      dueDate: ""
    };
  });

  borrows.forEach(updateBorrowRecord);
  inventory.forEach(updateInventoryRecord);
  return { borrows, inventory };
};

const transitionSingleBorrow = (
  id: string,
  transition: BorrowTransition
): BorrowActionResult =>
  withTransaction(() => {
    const source = getBorrowById(id);
    if (!source) throw new HttpError(404, "ไม่พบคำขอยืม");
    const result = transitionBorrowRecords([source], transition);
    return { borrow: result.borrows[0], inventory: result.inventory[0] };
  });

const transitionBorrowGroup = (
  groupId: string,
  transition: BorrowTransition
): BorrowBatchResult =>
  withTransaction(() => transitionBorrowRecords(getBorrowByGroup(groupId), transition));

export const approveBorrowRequest = (id: string) => transitionSingleBorrow(id, "approve");
export const rejectBorrowRequest = (id: string) => transitionSingleBorrow(id, "reject");
export const returnBorrowedItem = (id: string) => transitionSingleBorrow(id, "return");
export const approveBorrowGroup = (groupId: string) =>
  transitionBorrowGroup(groupId, "approve");
export const rejectBorrowGroup = (groupId: string) =>
  transitionBorrowGroup(groupId, "reject");
export const returnBorrowGroup = (groupId: string) =>
  transitionBorrowGroup(groupId, "return");
