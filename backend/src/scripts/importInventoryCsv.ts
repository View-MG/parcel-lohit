import { readFileSync } from "node:fs";
import path from "node:path";
import {
  inventoryConditions,
  type InventoryItem
} from "../types";
import { importInventoryItems } from "../services/googleSheets";

const parseCsv = (content: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;

  for (let index = 0; index < content.length; index += 1) {
    const character = content[index];
    if (quoted) {
      if (character === '"' && content[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        value += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ",") {
      row.push(value);
      value = "";
    } else if (character === "\n") {
      row.push(value.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      value = "";
    } else {
      value += character;
    }
  }

  if (value || row.length) {
    row.push(value.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows;
};


const concurrencyMap = async <T, R>(
  values: T[],
  concurrency: number,
  operation: (value: T, index: number) => Promise<R>
) => {
  const results = new Array<R>(values.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, values.length) }, async () => {
    while (nextIndex < values.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await operation(values[index], index);
    }
  });
  await Promise.all(workers);
  return results;
};

const csvPath = path.resolve(process.cwd(), process.argv[2] ?? "../inventory.csv");
const rows = parseCsv(readFileSync(csvPath, "utf8").replace(/^\uFEFF/, ""));
const headers = rows.shift()?.map((header) => header.trim()) ?? [];
const column = (name: string) => headers.indexOf(name);
const read = (row: string[], name: string) => {
  const index = column(name);
  return index >= 0 ? row[index]?.trim() ?? "" : "";
};

const skippedRows: number[] = [];
const sourceItems = rows
  .map((row, index) => ({ row, csvRow: index + 2 }))
  .filter(({ row, csvRow }) => {
    const valid = Boolean(read(row, "หมายเลขพัสดุ") || read(row, "รายการ"));
    if (!valid) skippedRows.push(csvRow);
    return valid;
  });

const main = async () => {
  const items = await concurrencyMap(sourceItems, 4, async ({ row }, index) => {
    const rawSequence = Number(read(row, "ลำดับ"));
    const sequence = Number.isInteger(rawSequence) && rawSequence > 0 ? rawSequence : index + 1;
    const rawCondition = read(row, "สภาพการใช้งาน");
    const imageUrl = read(row, "รูปภาพ");

    return {
      sequence,
      id: read(row, "id") || `csv-${sequence}`,
      assetNumber: read(row, "หมายเลขพัสดุ"),
      itemName: read(row, "รายการ"),
      condition: inventoryConditions.includes(rawCondition as never)
        ? (rawCondition as InventoryItem["condition"])
        : "ปกติ",
      // CSV นี้ไม่มีประวัติ borrow มาคู่กัน จึงเริ่มสถานะทุกชิ้นเป็นพร้อมใช้
      // ส่วนของชำรุด/สูญหายยังยืมไม่ได้จากเงื่อนไข condition ตามเดิม
      borrowStatus: "พร้อมใช้",
      currentBorrower: read(row, "ผู้ยืมปัจจุบัน"),
      dueDate: read(row, "กำหนดคืน"),
      note: read(row, "หมายเหตุ"),
      imageUrl
    } satisfies InventoryItem;
  });

  const result = await importInventoryItems(items);
  console.log(`นำเข้า inventory สำเร็จ: เพิ่ม ${result.inserted}, อัปเดต ${result.updated}`);
  console.log(`ข้ามแถวที่ไม่มีข้อมูลพัสดุ: ${skippedRows.length}`);
};

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
