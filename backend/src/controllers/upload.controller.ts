import type { RequestHandler } from "express";
import { uploadImageToDrive } from "../services/googleDrive";
import { validateImageFile } from "../validation";
import { asyncHandler, HttpError } from "../utils/http";

export const postUpload: RequestHandler = asyncHandler(async (req, res) => {
  const parsed = validateImageFile(req.file);
  if (!parsed.ok) throw new HttpError(400, "ไฟล์รูปภาพไม่ถูกต้อง", parsed.errors);

  const uploaded = await uploadImageToDrive(parsed.value);
  res.status(201).json(uploaded);
});
