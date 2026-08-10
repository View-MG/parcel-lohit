import { randomUUID } from "node:crypto";
import { google, sheets_v4 } from "googleapis";
import { defaults, sheets } from "../config/constants";
import { env } from "../config/env";
import {
  borrowRequestStatuses,
  inventoryBorrowStatuses,
  inventoryConditions,
  type BorrowActionResult,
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
  const headerIndex = (header: string) => currentHeaders.indexOf(header);
  const value = (row: string[], header: string) => {
    const index = headerIndex(header);
    return index >= 0 ? row[index] ?? "" : "";
  };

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
 * Sheet borrow รุ่นเดิมไม่มีคอลัมน์ "รหัสคำขอ" เพราะยืมได้ครั้งละ 1 รายการ
 * แถวเดิมแต่ละแถวจึงถือเป็นคำขอของตัวเอง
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
  const value = (row: string[], header: string) => {
    const index = currentHeaders.indexOf(header);
    return index >= 0 ? row[index] ?? "" : "";
  };

  const migratedRows = rows
    .filter((row) => row.some((cell) => cell.trim()))
    .map((row, index) => {
      const status = value(row, "สถานะคำขอ");
      const id = value(row, "id") || randomUUID();
      return [
        Number(value(row, "ลำดับ")) || index + 1,
        id,
        value(row, "รหัสคำขอ") || id,
        value(row, "พัสดุ_id"),
        value(row, "หมายเลขพัสดุ"),
        value(row, "รายการ"),
        value(row, "ผู้ยืม"),
        borrowRequestStatuses.includes(status as never) ? status : defaults.borrowRequestStatus,
        value(row, "วันที่ขอยืม"),
        value(row, "วันที่อนุมัติ"),
        value(row, "กำหนดคืน"),
        value(row, "วันที่คืนจริง"),
        value(row, "หมายเหตุ")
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
  const status = row[7] ?? "";
  const id = row[1] || String(rowNumber);
  return {
    sequence: asNumber(row[0]),
    id,
    requestId: row[2] || id,
    inventoryId: row[3] ?? "",
    assetNumber: row[4] ?? "",
    itemName: row[5] ?? "",
    borrower: row[6] ?? "",
    status: borrowRequestStatuses.includes(status as never)
      ? (status as BorrowRecord["status"])
      : defaults.borrowRequestStatus,
    requestedAt: row[8] ?? "",
    approvedAt: row[9] ?? "",
    dueDate: row[10] ?? "",
    returnedAt: row[11] ?? "",
    note: row[12] ?? ""
  };
};

const toBorrowRow = (borrow: BorrowRecord) => [
  borrow.sequence,
  borrow.id,
  borrow.requestId,
  borrow.inventoryId,
  borrow.assetNumber,
  borrow.itemName,
  borrow.borrower,
  borrow.status,
  borrow.requestedAt,
  borrow.approvedAt,
  borrow.dueDate,
  borrow.returnedAt,
  borrow.note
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

const updateRowsTogether = async (
  client: sheets_v4.Sheets,
  updates: Array<{ range: string; values: Array<Array<string | number>> }>
) => {
  await client.spreadsheets.values.batchUpdate({
    spreadsheetId: requireSpreadsheetId(),
    requestBody: {
      valueInputOption: "USER_ENTERED",
      data: updates
    }
  });
};

export const listInventory = async (): Promise<InventoryItem[]> =>
  withMutationLock(async () => {
    const client = api();
    await ensureSheet(client, sheets.inventory);
    return (await fetchInventory(client)).map(({ item }) => item);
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

    await client.spreadsheets.values.update({
      spreadsheetId: requireSpreadsheetId(),
      range: range(
        sheets.inventory.title,
        `A${match.rowNumber}:${sheets.inventory.lastColumn}${match.rowNumber}`
      ),
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [toInventoryRow(item)] }
    });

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
      .sort(
        (a, b) => b.requestedAt.localeCompare(a.requestedAt) || a.sequence - b.sequence
      );
  });

export const createBorrowRequest = async (input: BorrowInput): Promise<BorrowActionResult> =>
  withMutationLock(async () => {
    const client = api();
    await ensureSheet(client, sheets.inventory);
    await ensureSheet(client, sheets.borrow);

    const inventoryRows = await fetchInventory(client);
    const matches = input.inventoryIds.map((id) => {
      const match = findRow(inventoryRows, id);
      if (!match) throw new HttpError(404, "ไม่พบพัสดุบางรายการ กรุณาโหลดข้อมูลใหม่");
      return match;
    });

    const blocked = matches
      .filter(
        ({ item }) =>
          item.borrowStatus !== "พร้อมใช้" || item.condition !== borrowableCondition
      )
      .map(({ item }) =>
        item.borrowStatus !== "พร้อมใช้"
          ? `${item.itemName} อยู่ในสถานะ ${item.borrowStatus}`
          : `${item.itemName} สภาพ ${item.condition} ไม่สามารถยืมได้`
      );
    if (blocked.length) throw new HttpError(409, `ยืมไม่ได้: ${blocked.join(", ")}`);

    const borrowRows = await fetchBorrow(client);
    const requestId = randomUUID();
    const requestedAt = new Date().toISOString();
    const startSequence = nextSequence(borrowRows.map(({ item }) => item));
    const startRowNumber = borrowRows.reduce((max, row) => Math.max(max, row.rowNumber), 1) + 1;

    const borrows: BorrowRecord[] = matches.map(({ item }, index) => ({
      sequence: startSequence + index,
      id: randomUUID(),
      requestId,
      inventoryId: item.id,
      assetNumber: item.assetNumber,
      itemName: item.itemName,
      borrower: input.borrower,
      status: "รออนุมัติ",
      requestedAt,
      approvedAt: "",
      dueDate: input.dueDate ?? "",
      returnedAt: "",
      note: input.note ?? ""
    }));

    const inventories: InventoryItem[] = matches.map(({ item }) => ({
      ...item,
      borrowStatus: "รออนุมัติ",
      currentBorrower: input.borrower,
      dueDate: input.dueDate ?? ""
    }));

    const endRowNumber = startRowNumber + borrows.length - 1;

    await updateRowsTogether(client, [
      {
        range: range(
          sheets.borrow.title,
          `A${startRowNumber}:${sheets.borrow.lastColumn}${endRowNumber}`
        ),
        values: borrows.map(toBorrowRow)
      },
      ...inventories.map((inventory, index) => ({
        range: range(
          sheets.inventory.title,
          `A${matches[index].rowNumber}:${sheets.inventory.lastColumn}${matches[index].rowNumber}`
        ),
        values: [toInventoryRow(inventory)]
      }))
    ]);

    return { borrows, inventories };
  });

type BorrowTransition = "approve" | "reject" | "return";

const transitionBorrow = async (
  id: string,
  transition: BorrowTransition
): Promise<BorrowActionResult> =>
  withMutationLock(async () => {
    const client = api();
    await ensureSheet(client, sheets.inventory);
    await ensureSheet(client, sheets.borrow);

    const borrowRows = await fetchBorrow(client);
    const borrowMatch = findRow(borrowRows, id);
    if (!borrowMatch) throw new HttpError(404, "ไม่พบคำขอยืม");

    const inventoryRows = await fetchInventory(client);
    const inventoryMatch = findRow(inventoryRows, borrowMatch.item.inventoryId);
    if (!inventoryMatch) throw new HttpError(404, "ไม่พบพัสดุที่ผูกกับคำขอนี้");

    let borrow: BorrowRecord;
    let inventory: InventoryItem;

    if (transition === "approve") {
      if (borrowMatch.item.status !== "รออนุมัติ") {
        throw new HttpError(409, "อนุมัติได้เฉพาะคำขอที่รออนุมัติ");
      }
      if (inventoryMatch.item.borrowStatus !== "รออนุมัติ") {
        throw new HttpError(409, "สถานะพัสดุไม่สอดคล้องกับคำขอ กรุณาโหลดข้อมูลใหม่");
      }
      if (inventoryMatch.item.condition !== borrowableCondition) {
        throw new HttpError(
          409,
          `พัสดุถูกเปลี่ยนเป็นสภาพ ${inventoryMatch.item.condition} จึงไม่สามารถอนุมัติได้`
        );
      }

      borrow = {
        ...borrowMatch.item,
        status: "อนุมัติแล้ว",
        approvedAt: new Date().toISOString()
      };
      inventory = {
        ...inventoryMatch.item,
        borrowStatus: "ถูกยืม",
        currentBorrower: borrow.borrower,
        dueDate: borrow.dueDate
      };
    } else if (transition === "reject") {
      if (borrowMatch.item.status !== "รออนุมัติ") {
        throw new HttpError(409, "ปฏิเสธได้เฉพาะคำขอที่รออนุมัติ");
      }
      if (inventoryMatch.item.borrowStatus !== "รออนุมัติ") {
        throw new HttpError(409, "สถานะพัสดุไม่สอดคล้องกับคำขอ กรุณาโหลดข้อมูลใหม่");
      }

      borrow = { ...borrowMatch.item, status: "ปฏิเสธ" };
      inventory = {
        ...inventoryMatch.item,
        borrowStatus: "พร้อมใช้",
        currentBorrower: "",
        dueDate: ""
      };
    } else {
      if (borrowMatch.item.status !== "อนุมัติแล้ว") {
        throw new HttpError(409, "คืนได้เฉพาะคำขอที่อนุมัติแล้ว");
      }
      if (inventoryMatch.item.borrowStatus !== "ถูกยืม") {
        throw new HttpError(409, "สถานะพัสดุไม่สอดคล้องกับคำขอ กรุณาโหลดข้อมูลใหม่");
      }

      borrow = {
        ...borrowMatch.item,
        status: "คืนแล้ว",
        returnedAt: new Date().toISOString()
      };
      inventory = {
        ...inventoryMatch.item,
        borrowStatus: "พร้อมใช้",
        currentBorrower: "",
        dueDate: ""
      };
    }

    await updateRowsTogether(client, [
      {
        range: range(
          sheets.borrow.title,
          `A${borrowMatch.rowNumber}:${sheets.borrow.lastColumn}${borrowMatch.rowNumber}`
        ),
        values: [toBorrowRow(borrow)]
      },
      {
        range: range(
          sheets.inventory.title,
          `A${inventoryMatch.rowNumber}:${sheets.inventory.lastColumn}${inventoryMatch.rowNumber}`
        ),
        values: [toInventoryRow(inventory)]
      }
    ]);

    return { borrows: [borrow], inventories: [inventory] };
  });

export const approveBorrowRequest = (id: string) => transitionBorrow(id, "approve");
export const rejectBorrowRequest = (id: string) => transitionBorrow(id, "reject");
export const returnBorrowedItem = (id: string) => transitionBorrow(id, "return");
