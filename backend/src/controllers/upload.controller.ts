import type { RequestHandler } from "express";
import { validateImageFile } from "../validation";
import { asyncHandler, HttpError } from "../utils/http";

export const postUpload: RequestHandler = asyncHandler(async (req, res) => {
  const parsed = validateImageFile(req.file);
  if (!parsed.ok) throw new HttpError(400, "ไฟล์รูปภาพไม่ถูกต้อง", parsed.errors);

  const imageData = `data:${parsed.value.mimetype};base64,${parsed.value.buffer.toString("base64")}`;
  res.status(201).json({ url: imageData });
});
