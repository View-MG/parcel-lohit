import { randomUUID } from "node:crypto";
import { google, sheets_v4 } from "googleapis";
import { defaults, sheets } from "../config/constants";
import { env } from "../config/env";
import {
  borrowRequestStatuses,
  inventoryBorrowStatuses,
  inventoryConditions,
  type BorrowActionResult,
  type BorrowBatchInput,
  type BorrowBatchResult,
  type BorrowFilters,
  type BorrowInput,
  type BorrowRecord,
  type InventoryInput,
  type InventoryItem
} from "../types";
import { HttpError } from "../utils/http";
import { getGoogleAuth } from "./googleAuth";

const api = () => google.sheets({ version: "v4", auth: getGoogleAuth() });
const borrowableCondition = "ปกติ";

// Google Sheets ไม่มี transaction จริง จึงจัดคิวให้ทุก mutation ทำทีละงาน
// และรวมการเขียนของ 2 tabs ไว้ใน values.batchUpdate ครั้งเดียวเสมอ
let mutationQueue = Promise.resolve();

const withMutationLock = async <T>(operation: () => Promise<T>): Promise<T> => {
  const previous = mutationQueue;
  let release: () => void = () => undefined;
  mutationQueue = new Promise<void>((resolve) => {
    release = resolve;
  });

  await previous.catch(() => undefined);
  try {
    return await operation();
  } finally {
    release();
  }
};

const range = (tab: string, cellRange: string) => `'${tab.replace(/'/g, "''")}'!${cellRange}`;

const requireSpreadsheetId = () => {
  if (!env.spreadsheetId) {
    throw new HttpError(500, "ยังไม่ได้ตั้งค่า SPREADSHEET_ID");
  }
  return env.spreadsheetId;
};

const columnName = (index: number) => {
  let dividend = index;
  let name = "";
  while (dividend > 0) {
    const modulo = (dividend - 1) % 26;
    name = String.fromCharCode(65 + modulo) + name;
    dividend = Math.floor((dividend - modulo) / 26);
  }
  return name;
};

const getSheetId = async (client: sheets_v4.Sheets, tab: string) => {
  const spreadsheet = await client.spreadsheets.get({ spreadsheetId: requireSpreadsheetId() });
  return spreadsheet.data.sheets?.find((sheet) => sheet.properties?.title === tab)?.properties
    ?.sheetId;
};

const addSheet = async (client: sheets_v4.Sheets, tab: string) => {
  await client.spreadsheets.batchUpdate({
    spreadsheetId: requireSpreadsheetId(),
    requestBody: {
      requests: [{ addSheet: { properties: { title: tab } } }]
    }
  });
};

const readHeader = async (client: sheets_v4.Sheets, tab: string) => {
  const response = await client.spreadsheets.values.get({
    spreadsheetId: requireSpreadsheetId(),
    range: range(tab, "A1:Z1")
  });
  const values = (response.data.values?.[0] ?? []).map((value) => String(value ?? "").trim());
  while (values.at(-1) === "") values.pop();
  return values;
};

const writeHeaders = async (
  client: sheets_v4.Sheets,
  tab: string,
  headers: readonly string[]
) => {
  await client.spreadsheets.values.update({
    spreadsheetId: requireSpreadsheetId(),
    range: range(tab, `A1:${columnName(headers.length)}1`),
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [[...headers]] }
  });
};

const headersMatch = (current: string[], expected: readonly string[]) =>
  current.length === expected.length && expected.every((header, index) => current[index] === header);

const getRows = async (
  client: sheets_v4.Sheets,
  tab: string,
  lastColumn: string
): Promise<string[][]> => {
  const response = await client.spreadsheets.values.get({
    spreadsheetId: requireSpreadsheetId(),
    range: range(tab, `A2:${lastColumn}`)
  });

  return (response.data.values ?? []).map((row) => row.map((cell) => String(cell ?? "")));
};

/** อ่านค่าตามชื่อ header เพื่อให้ migrate ได้แม้ลำดับคอลัมน์เดิมไม่ตรงกับของใหม่ */
const headerReader = (currentHeaders: string[]) => (row: string[], header: string) => {
  const index = currentHeaders.indexOf(header);
  return index >= 0 ? row[index] ?? "" : "";
};

const migrateInventorySheet = async (
  client: sheets_v4.Sheets,
  currentHeaders: string[]
) => {
  const requiredLegacyHeaders = ["ลำดับ", "หมายเลขพัสดุ", "รายการ", "สภาพการใช้งาน"];
  if (!requiredLegacyHeaders.every((header) => currentHeaders.includes(header))) {
    throw new HttpError(
      500,
      "โครงสร้าง sheet inventory ไม่ตรงกับระบบ กรุณาสำรองข้อมูลและตรวจ header ก่อนใช้งาน"
    );
  }

  const rows = await getRows(client, sheets.inventory.title, columnName(currentHeaders.length));
  const value = headerReader(currentHeaders);

  const migratedRows = rows
    .filter((row) => row.some((cell) => cell.trim()))
    .map((row, index) => {
      const condition = value(row, "สภาพการใช้งาน");
      const borrowStatus = value(row, "สถานะการยืม");
      return [
        Number(value(row, "ลำดับ")) || index + 1,
        value(row, "id") || randomUUID(),
        value(row, "หมายเลขพัสดุ"),
        value(row, "รายการ"),
        inventoryConditions.includes(condition as never) ? condition : defaults.inventoryCondition,
        inventoryBorrowStatuses.includes(borrowStatus as never)
          ? borrowStatus
          : defaults.inventoryBorrowStatus,
        value(row, "ผู้ยืมปัจจุบัน"),
        value(row, "กำหนดคืน"),
        value(row, "หมายเหตุ"),
        value(row, "รูปภาพ")
      ];
    });

  await client.spreadsheets.values.update({
    spreadsheetId: requireSpreadsheetId(),
    range: range(
      sheets.inventory.title,
      `A1:${sheets.inventory.lastColumn}${Math.max(migratedRows.length + 1, 1)}`
    ),
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [[...sheets.inventory.headers], ...migratedRows] }
  });
};

/**
 * sheet borrow รุ่นเก่ายังไม่มี รหัสคำขอ / จำนวน / รูปภาพ
 * แถวเดิมแต่ละแถวถือเป็นคำขอของตัวเอง จำนวนเริ่มที่ 1
 */
const migrateBorrowSheet = async (client: sheets_v4.Sheets, currentHeaders: string[]) => {
  const requiredLegacyHeaders = ["id", "พัสดุ_id", "ผู้ยืม", "สถานะคำขอ"];
  if (!requiredLegacyHeaders.every((header) => currentHeaders.includes(header))) {
    throw new HttpError(
      500,
      "โครงสร้าง sheet borrow ไม่ตรงกับระบบ กรุณาสำรองข้อมูลและตรวจ header ก่อนใช้งาน"
    );
  }

  const rows = await getRows(client, sheets.borrow.title, columnName(currentHeaders.length));
  const value = headerReader(currentHeaders);

  const migratedRows = rows
    .filter((row) => row.some((cell) => cell.trim()))
    .map((row, index) => {
      const status = value(row, "สถานะคำขอ");
      const id = value(row, "id") || randomUUID();
      const quantity = Number(value(row, "จำนวน"));
      return [
        Number(value(row, "ลำดับ")) || index + 1,
        id,
        value(row, "รหัสคำขอ") || id,
        value(row, "พัสดุ_id"),
        value(row, "หมายเลขพัสดุ"),
        value(row, "รายการ"),
        Number.isInteger(quantity) && quantity >= 1 ? quantity : 1,
        value(row, "ผู้ยืม"),
        borrowRequestStatuses.includes(status as never) ? status : defaults.borrowRequestStatus,
        value(row, "วันที่ขอยืม"),
        value(row, "วันที่อนุมัติ"),
        value(row, "กำหนดคืน"),
        value(row, "วันที่คืนจริง"),
        value(row, "หมายเหตุ"),
        value(row, "รูปภาพ")
      ];
    });

  await client.spreadsheets.values.update({
    spreadsheetId: requireSpreadsheetId(),
    range: range(
      sheets.borrow.title,
      `A1:${sheets.borrow.lastColumn}${Math.max(migratedRows.length + 1, 1)}`
    ),
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [[...sheets.borrow.headers], ...migratedRows] }
  });
};

const ensureSheet = async (
  client: sheets_v4.Sheets,
  schema: { title: string; headers: readonly string[] }
) => {
  const sheetId = await getSheetId(client, schema.title);
  if (sheetId === undefined) await addSheet(client, schema.title);

  const currentHeaders = await readHeader(client, schema.title);
  if (currentHeaders.length === 0) {
    await writeHeaders(client, schema.title, schema.headers);
    return;
  }

  if (headersMatch(currentHeaders, schema.headers)) return;

  if (schema.title === sheets.inventory.title) {
    await migrateInventorySheet(client, currentHeaders);
    return;
  }

  if (schema.title === sheets.borrow.title) {
    await migrateBorrowSheet(client, currentHeaders);
    return;
  }

  throw new HttpError(
    500,
    `โครงสร้าง sheet ${schema.title} ไม่ตรงกับระบบ กรุณาสำรองข้อมูลและตรวจ header ก่อนใช้งาน`
  );
};

const asNumber = (value: string | undefined) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const nextSequence = (items: Array<{ sequence: number }>) =>
  items.reduce((max, item) => Math.max(max, item.sequence), 0) + 1;

const toInventoryItem = (row: string[], rowNumber: number): InventoryItem => {
  const condition = row[4] ?? "";
  const borrowStatus = row[5] ?? "";

  return {
    sequence: asNumber(row[0]),
    id: row[1] || String(rowNumber),
    assetNumber: row[2] ?? "",
    itemName: row[3] ?? "",
    condition: inventoryConditions.includes(condition as never)
      ? (condition as InventoryItem["condition"])
      : defaults.inventoryCondition,
    borrowStatus: inventoryBorrowStatuses.includes(borrowStatus as never)
      ? (borrowStatus as InventoryItem["borrowStatus"])
      : defaults.inventoryBorrowStatus,
    currentBorrower: row[6] ?? "",
    dueDate: row[7] ?? "",
    note: row[8] ?? "",
    imageUrl: row[9] ?? ""
  };
};

const toInventoryRow = (item: InventoryItem) => [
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
];

const toBorrowRecord = (row: string[], rowNumber: number): BorrowRecord => {
  const status = row[8] ?? "";
  const id = row[1] || String(rowNumber);
  const quantity = asNumber(row[6]);
  return {
    sequence: asNumber(row[0]),
    id,
    groupId: row[2] || id,
    inventoryId: row[3] ?? "",
    assetNumber: row[4] ?? "",
    itemName: row[5] ?? "",
    quantity: quantity >= 1 ? quantity : 1,
    borrower: row[7] ?? "",
    status: borrowRequestStatuses.includes(status as never)
      ? (status as BorrowRecord["status"])
      : defaults.borrowRequestStatus,
    requestedAt: row[9] ?? "",
    approvedAt: row[10] ?? "",
    dueDate: row[11] ?? "",
    returnedAt: row[12] ?? "",
    note: row[13] ?? "",
    imageUrl: row[14] ?? ""
  };
};

const toBorrowRow = (borrow: BorrowRecord) => [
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
  borrow.note,
  borrow.imageUrl
];

interface Located<T> {
  item: T;
  rowNumber: number;
}

const fetchInventory = async (client: sheets_v4.Sheets): Promise<Array<Located<InventoryItem>>> => {
  const rows = await getRows(client, sheets.inventory.title, sheets.inventory.lastColumn);
  return rows
    .map((row, index) => ({
      item: toInventoryItem(row, index + 2),
      rowNumber: index + 2
    }))
    .filter(({ item }) => Boolean(item.id && (item.assetNumber || item.itemName)));
};

const fetchBorrow = async (client: sheets_v4.Sheets): Promise<Array<Located<BorrowRecord>>> => {
  const rows = await getRows(client, sheets.borrow.title, sheets.borrow.lastColumn);
  return rows
    .map((row, index) => ({
      item: toBorrowRecord(row, index + 2),
      rowNumber: index + 2
    }))
    .filter(({ item }) => Boolean(item.id && item.inventoryId));
};

const findRow = <T extends { id: string }>(items: Array<Located<T>>, id: string) =>
  items.find(({ item }) => item.id === id);

const deleteSheetRow = async (client: sheets_v4.Sheets, tab: string, rowNumber: number) => {
  const sheetId = await getSheetId(client, tab);
  if (sheetId === undefined) throw new HttpError(500, `ไม่พบ sheet ${tab}`);

  await client.spreadsheets.batchUpdate({
    spreadsheetId: requireSpreadsheetId(),
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId,
              dimension: "ROWS",
              startIndex: rowNumber - 1,
              endIndex: rowNumber
            }
          }
        }
      ]
    }
  });
};

type SheetUpdate = { range: string; values: Array<Array<string | number>> };

const updateRowsTogether = async (client: sheets_v4.Sheets, updates: SheetUpdate[]) => {
  await client.spreadsheets.values.batchUpdate({
    spreadsheetId: requireSpreadsheetId(),
    requestBody: {
      valueInputOption: "USER_ENTERED",
      data: updates
    }
  });
};

const inventoryUpdate = (item: InventoryItem, rowNumber: number): SheetUpdate => ({
  range: range(
    sheets.inventory.title,
    `A${rowNumber}:${sheets.inventory.lastColumn}${rowNumber}`
  ),
  values: [toInventoryRow(item)]
});

const borrowUpdate = (borrow: BorrowRecord, rowNumber: number): SheetUpdate => ({
  range: range(sheets.borrow.title, `A${rowNumber}:${sheets.borrow.lastColumn}${rowNumber}`),
  values: [toBorrowRow(borrow)]
});

const lastRowNumber = (rows: Array<Located<unknown>>) =>
  rows.reduce((max, row) => Math.max(max, row.rowNumber), 1);

export const listInventory = async (): Promise<InventoryItem[]> =>
  withMutationLock(async () => {
    const client = api();
    await ensureSheet(client, sheets.inventory);
    return (await fetchInventory(client))
      .map(({ item }) => item)
      .sort((a, b) => a.sequence - b.sequence);
  });

export const createInventoryItem = async (input: InventoryInput): Promise<InventoryItem> =>
  withMutationLock(async () => {
    const client = api();
    await ensureSheet(client, sheets.inventory);
    const existing = await fetchInventory(client);

    const item: InventoryItem = {
      id: randomUUID(),
      sequence: nextSequence(existing.map(({ item }) => item)),
      assetNumber: input.assetNumber,
      itemName: input.itemName,
      condition: input.condition,
      borrowStatus: defaults.inventoryBorrowStatus,
      currentBorrower: "",
      dueDate: "",
      note: input.note ?? "",
      imageUrl: input.imageUrl ?? ""
    };

    await client.spreadsheets.values.append({
      spreadsheetId: requireSpreadsheetId(),
      range: range(sheets.inventory.title, "A1"),
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values: [toInventoryRow(item)] }
    });

    return item;
  });

export const updateInventoryItem = async (
  id: string,
  input: Partial<InventoryInput>
): Promise<InventoryItem> =>
  withMutationLock(async () => {
    const client = api();
    await ensureSheet(client, sheets.inventory);
    const existing = await fetchInventory(client);
    const match = findRow(existing, id);
    if (!match) throw new HttpError(404, "ไม่พบพัสดุ");

    const item: InventoryItem = { ...match.item, ...input };
    await updateRowsTogether(client, [inventoryUpdate(item, match.rowNumber)]);
    return item;
  });

export const deleteInventoryItem = async (id: string): Promise<void> =>
  withMutationLock(async () => {
    const client = api();
    await ensureSheet(client, sheets.inventory);
    const existing = await fetchInventory(client);
    const match = findRow(existing, id);
    if (!match) throw new HttpError(404, "ไม่พบพัสดุ");
    if (match.item.borrowStatus !== "พร้อมใช้") {
      throw new HttpError(409, "ต้องปฏิเสธคำขอหรือคืนพัสดุก่อนจึงจะลบได้");
    }
    await deleteSheetRow(client, sheets.inventory.title, match.rowNumber);
  });

export interface InventoryImportResult {
  inserted: number;
  updated: number;
}

export const importInventoryItems = async (
  sourceItems: InventoryItem[]
): Promise<InventoryImportResult> =>
  withMutationLock(async () => {
    const client = api();
    await ensureSheet(client, sheets.inventory);
    const existing = await fetchInventory(client);

    const byId = new Map(existing.map((row) => [row.item.id, row]));
    const takenSequences = new Set(existing.map(({ item }) => item.sequence));
    let fallbackSequence = nextSequence(existing.map(({ item }) => item));

    const updates: SheetUpdate[] = [];
    const appended: Array<Array<string | number>> = [];
    let inserted = 0;
    let updatedCount = 0;

    for (const sourceItem of sourceItems) {
      const current = byId.get(sourceItem.id);
      // ลำดับที่ชนกับพัสดุตัวอื่นให้ตกไปใช้เลขถัดไปแทน เหมือน import เดิม
      const sequenceIsFree =
        !takenSequences.has(sourceItem.sequence) || current?.item.sequence === sourceItem.sequence;
      const sequence = sequenceIsFree ? sourceItem.sequence : fallbackSequence++;
      takenSequences.add(sequence);
      const item: InventoryItem = { ...sourceItem, sequence };

      if (current) {
        updates.push(inventoryUpdate(item, current.rowNumber));
        updatedCount += 1;
      } else {
        appended.push(toInventoryRow(item));
        inserted += 1;
      }
    }

    if (updates.length) await updateRowsTogether(client, updates);
    if (appended.length) {
      await client.spreadsheets.values.append({
        spreadsheetId: requireSpreadsheetId(),
        range: range(sheets.inventory.title, "A1"),
        valueInputOption: "USER_ENTERED",
        insertDataOption: "INSERT_ROWS",
        requestBody: { values: appended }
      });
    }

    return { inserted, updated: updatedCount };
  });

export const listBorrowRecords = async (filters: BorrowFilters = {}): Promise<BorrowRecord[]> =>
  withMutationLock(async () => {
    const client = api();
    await ensureSheet(client, sheets.borrow);
    const keyword = filters.search?.trim().toLowerCase();
    const borrower = filters.borrower?.trim().toLowerCase();

    return (await fetchBorrow(client))
      .map(({ item }) => item)
      .filter((item) => !filters.inventoryId || item.inventoryId === filters.inventoryId)
      .filter((item) => !filters.status || item.status === filters.status)
      .filter((item) => !borrower || item.borrower.toLowerCase().includes(borrower))
      .filter(
        (item) =>
          !keyword ||
          item.assetNumber.toLowerCase().includes(keyword) ||
          item.itemName.toLowerCase().includes(keyword) ||
          item.borrower.toLowerCase().includes(keyword)
      )
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt) || b.sequence - a.sequence);
  });

const requireBorrowable = (item: InventoryItem) => {
  if (item.borrowStatus !== "พร้อมใช้") {
    throw new HttpError(409, `${item.itemName} อยู่ในสถานะ ${item.borrowStatus}`);
  }
  if (item.condition !== borrowableCondition) {
    throw new HttpError(409, `${item.itemName} สภาพ ${item.condition} ไม่สามารถยืมได้`);
  }
  return item;
};

/** สร้างคำขอหนึ่งชุด (หนึ่ง groupId) จากรายการพัสดุที่ขอยืม */
const createBorrowGroup = async (
  input: {
    items: Array<{ inventoryId: string; quantity: number }>;
    borrower: string;
    dueDate?: string;
    note?: string;
    imageUrl?: string;
  }
): Promise<BorrowBatchResult> => {
  const client = api();
  await ensureSheet(client, sheets.inventory);
  await ensureSheet(client, sheets.borrow);

  const inventoryRows = await fetchInventory(client);
  const matches = input.items.map((requested) => {
    const match = findRow(inventoryRows, requested.inventoryId);
    if (!match) throw new HttpError(404, "ไม่พบพัสดุ");
    requireBorrowable(match.item);
    return { requested, match };
  });

  const borrowRows = await fetchBorrow(client);
  const groupId = randomUUID();
  const requestedAt = new Date().toISOString();
  const firstSequence = nextSequence(borrowRows.map(({ item }) => item));
  const startRowNumber = lastRowNumber(borrowRows) + 1;

  const borrows: BorrowRecord[] = matches.map(({ requested, match }, index) => ({
    sequence: firstSequence + index,
    id: randomUUID(),
    groupId,
    inventoryId: match.item.id,
    assetNumber: match.item.assetNumber,
    itemName: match.item.itemName,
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

  const inventory: InventoryItem[] = matches.map(({ match }) => ({
    ...match.item,
    borrowStatus: "รออนุมัติ" as const,
    currentBorrower: input.borrower,
    dueDate: input.dueDate ?? ""
  }));

  await updateRowsTogether(client, [
    {
      range: range(
        sheets.borrow.title,
        `A${startRowNumber}:${sheets.borrow.lastColumn}${startRowNumber + borrows.length - 1}`
      ),
      values: borrows.map(toBorrowRow)
    },
    ...inventory.map((item, index) => inventoryUpdate(item, matches[index].match.rowNumber))
  ]);

  return { borrows, inventory };
};

export const createBorrowRequest = async (input: BorrowInput): Promise<BorrowActionResult> =>
  withMutationLock(async () => {
    const result = await createBorrowGroup({
      items: [{ inventoryId: input.inventoryId, quantity: 1 }],
      borrower: input.borrower,
      dueDate: input.dueDate,
      note: input.note
    });
    return { borrow: result.borrows[0], inventory: result.inventory[0] };
  });

export const createBorrowBatch = async (input: BorrowBatchInput): Promise<BorrowBatchResult> =>
  withMutationLock(async () => {
    if (new Set(input.items.map((item) => item.inventoryId)).size !== input.items.length) {
      throw new HttpError(400, "มีรายการพัสดุซ้ำในคำขอ");
    }
    return createBorrowGroup(input);
  });

type BorrowTransition = "approve" | "reject" | "return";

const transitionBorrowRows = async (
  client: sheets_v4.Sheets,
  sourceBorrows: Array<Located<BorrowRecord>>,
  transition: BorrowTransition
): Promise<BorrowBatchResult> => {
  if (sourceBorrows.length === 0) throw new HttpError(404, "ไม่พบคำขอยืม");

  const inventoryRows = await fetchInventory(client);
  const pairs = sourceBorrows.map((borrow) => {
    const inventory = findRow(inventoryRows, borrow.item.inventoryId);
    if (!inventory) throw new HttpError(404, "ไม่พบพัสดุที่ผูกกับคำขอนี้");
    return { borrow, inventory };
  });

  pairs.forEach(({ borrow, inventory }) => {
    if (transition === "approve") {
      if (borrow.item.status !== "รออนุมัติ") {
        throw new HttpError(409, "อนุมัติได้เฉพาะคำขอที่รออนุมัติ");
      }
      if (inventory.item.borrowStatus !== "รออนุมัติ") {
        throw new HttpError(409, "สถานะพัสดุไม่สอดคล้อง กรุณาโหลดข้อมูลใหม่");
      }
      if (inventory.item.condition !== borrowableCondition) {
        throw new HttpError(409, `${inventory.item.itemName} ไม่อยู่ในสภาพที่อนุมัติให้ยืมได้`);
      }
    } else if (transition === "reject") {
      if (borrow.item.status !== "รออนุมัติ" || inventory.item.borrowStatus !== "รออนุมัติ") {
        throw new HttpError(409, "ปฏิเสธได้เฉพาะคำขอที่รออนุมัติ");
      }
    } else if (borrow.item.status !== "อนุมัติแล้ว" || inventory.item.borrowStatus !== "ถูกยืม") {
      throw new HttpError(409, "คืนได้เฉพาะคำขอที่อนุมัติแล้ว");
    }
  });

  const actionTime = new Date().toISOString();
  const borrows = pairs.map(({ borrow }) => {
    if (transition === "approve") {
      return { ...borrow.item, status: "อนุมัติแล้ว" as const, approvedAt: actionTime };
    }
    if (transition === "reject") return { ...borrow.item, status: "ปฏิเสธ" as const };
    return { ...borrow.item, status: "คืนแล้ว" as const, returnedAt: actionTime };
  });
  const inventory = pairs.map(({ borrow, inventory }) => {
    if (transition === "approve") {
      return {
        ...inventory.item,
        borrowStatus: "ถูกยืม" as const,
        currentBorrower: borrow.item.borrower,
        dueDate: borrow.item.dueDate
      };
    }
    return {
      ...inventory.item,
      borrowStatus: "พร้อมใช้" as const,
      currentBorrower: "",
      dueDate: ""
    };
  });

  await updateRowsTogether(client, [
    ...borrows.map((borrow, index) => borrowUpdate(borrow, pairs[index].borrow.rowNumber)),
    ...inventory.map((item, index) => inventoryUpdate(item, pairs[index].inventory.rowNumber))
  ]);

  return { borrows, inventory };
};

const transitionSingleBorrow = async (
  id: string,
  transition: BorrowTransition
): Promise<BorrowActionResult> =>
  withMutationLock(async () => {
    const client = api();
    await ensureSheet(client, sheets.inventory);
    await ensureSheet(client, sheets.borrow);

    const match = findRow(await fetchBorrow(client), id);
    if (!match) throw new HttpError(404, "ไม่พบคำขอยืม");

    const result = await transitionBorrowRows(client, [match], transition);
    return { borrow: result.borrows[0], inventory: result.inventory[0] };
  });

const transitionBorrowGroup = async (
  groupId: string,
  transition: BorrowTransition
): Promise<BorrowBatchResult> =>
  withMutationLock(async () => {
    const client = api();
    await ensureSheet(client, sheets.inventory);
    await ensureSheet(client, sheets.borrow);

    const rows = (await fetchBorrow(client))
      .filter(({ item }) => item.groupId === groupId)
      .sort((a, b) => a.item.sequence - b.item.sequence);

    return transitionBorrowRows(client, rows, transition);
  });

export const approveBorrowRequest = (id: string) => transitionSingleBorrow(id, "approve");
export const rejectBorrowRequest = (id: string) => transitionSingleBorrow(id, "reject");
export const returnBorrowedItem = (id: string) => transitionSingleBorrow(id, "return");
export const approveBorrowGroup = (groupId: string) => transitionBorrowGroup(groupId, "approve");
export const rejectBorrowGroup = (groupId: string) => transitionBorrowGroup(groupId, "reject");
export const returnBorrowGroup = (groupId: string) => transitionBorrowGroup(groupId, "return");
