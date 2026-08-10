import type { RequestHandler } from "express";
import { uploadImageToDrive } from "../services/googleDrive";
import { validateImageFile } from "../validation";
import { asyncHandler, HttpError } from "../utils/http";

export const postUpload: RequestHandler = asyncHandler(async (req, res) => {
  const parsed = validateImageFile(req.file);
  if (!parsed.ok) throw new HttpError(400, "ไฟล์รูปภาพไม่ถูกต้อง", parsed.errors);

  // เก็บรูปบน Drive แล้วบันทึกเฉพาะลิงก์ลง sheet
  // (cell ของ Google Sheets เก็บได้ 50,000 ตัวอักษร จึงใส่ Base64 ไม่ได้)
  const uploaded = await uploadImageToDrive(parsed.value);
  res.status(201).json({ fileId: uploaded.fileId, url: uploaded.url });
});
