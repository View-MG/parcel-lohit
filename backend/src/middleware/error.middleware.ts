import type { ErrorRequestHandler } from "express";
import multer from "multer";
import { HttpError } from "../utils/http";

export const errorMiddleware: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof multer.MulterError) {
    res.status(400).json({
      message: error.code === "LIMIT_FILE_SIZE" ? "ไฟล์รูปภาพต้องไม่เกิน 5 MB" : error.message
    });
    return;
  }

  if (error instanceof HttpError) {
    res.status(error.status).json({ message: error.message, errors: error.details });
    return;
  }

  console.error(error);
  res.status(500).json({ message: "เกิดข้อผิดพลาดที่ server" });
};
