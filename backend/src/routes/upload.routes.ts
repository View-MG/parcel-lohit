import { Router } from "express";
import multer from "multer";
import { imageUpload } from "../config/constants";
import { postUpload } from "../controllers/upload.controller";

export const uploadRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: imageUpload.maxBytes }
});

uploadRouter.post("/", upload.single("image"), postUpload);
