import { readFileSync } from "node:fs";
import path from "node:path";
import {
  inventoryConditions,
  type InventoryItem
} from "../types";
import { checkpointDatabase, importInventoryItems } from "../services/database";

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

const driveFileId = (value: string) => {
  const pathMatch = value.match(/drive\.google\.com\/file\/d\/([^/?#]+)/);
  if (pathMatch?.[1]) return pathMatch[1];
  try {
    const url = new URL(value);
    if (url.hostname.endsWith("drive.google.com")) return url.searchParams.get("id") ?? "";
  } catch {
    return "";
  }
  return "";
};

const toDownloadUrl = (value: string) => {
  const fileId = driveFileId(value);
  return fileId
    ? `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w1600`
    : value;
};

const toBase64Image = async (value: string) => {
  const source = value.trim();
  if (!source || source.startsWith("data:image/")) return source;

  const response = await fetch(toDownloadUrl(source), {
    signal: AbortSignal.timeout(20_000)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  const mimeType = response.headers.get("content-type")?.split(";")[0] ?? "";
  if (!(["image/jpeg", "image/png", "image/webp"] as string[]).includes(mimeType)) {
    throw new Error(`ชนิดไฟล์ ${mimeType || "unknown"}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > 5 * 1024 * 1024) throw new Error("รูปใหญ่เกิน 5 MB");
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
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
const imageFailures: Array<{ sequence: number; message: string }> = [];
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
    let imageData = imageUrl;

    if (imageUrl) {
      try {
        imageData = await toBase64Image(imageUrl);
      } catch (error) {
        imageFailures.push({
          sequence,
          message: error instanceof Error ? error.message : "ดาวน์โหลดไม่สำเร็จ"
        });
      }
    }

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
      imageUrl: imageData
    } satisfies InventoryItem;
  });

  const result = importInventoryItems(items);
  checkpointDatabase();
  console.log(`นำเข้า inventory สำเร็จ: เพิ่ม ${result.inserted}, อัปเดต ${result.updated}`);
  console.log(`ข้ามแถวที่ไม่มีข้อมูลพัสดุ: ${skippedRows.length}`);
  console.log(`รูปที่แปลงเป็น Base64 ไม่สำเร็จและเก็บลิงก์เดิมไว้: ${imageFailures.length}`);
  if (imageFailures.length) {
    console.log(
      `ลำดับรูปที่ไม่สำเร็จ: ${imageFailures
        .slice(0, 30)
        .map((failure) => failure.sequence)
        .join(", ")}${imageFailures.length > 30 ? ", ..." : ""}`
    );
  }
};

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
