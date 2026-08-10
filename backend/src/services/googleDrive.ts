import { Readable } from "node:stream";
import { google } from "googleapis";
import { env } from "../config/env";
import { HttpError } from "../utils/http";
import { getDriveOAuthClient } from "./googleAuth";

const driveApi = () => {
  const auth = getDriveOAuthClient();
  if (!auth) {
    throw new HttpError(
      500,
      "ยังไม่ได้ตั้งค่า OAuth สำหรับ Google Drive (GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET / GOOGLE_OAUTH_REFRESH_TOKEN)"
    );
  }
  return google.drive({ version: "v3", auth });
};

export interface UploadedFile {
  fileId: string;
  url: string;
}

export const uploadImageToDrive = async (file: Express.Multer.File): Promise<UploadedFile> => {
  if (!env.driveFolderId) {
    throw new HttpError(500, "ยังไม่ได้ตั้งค่า DRIVE_FOLDER_ID");
  }

  const drive = driveApi();
  const safeName = `${Date.now()}-${file.originalname.replace(/[^\w.-]/g, "_")}`;
  const created = await drive.files.create({
    requestBody: {
      name: safeName,
      parents: [env.driveFolderId]
    },
    media: {
      mimeType: file.mimetype,
      body: Readable.from(file.buffer)
    },
    fields: "id"
  });

  const fileId = created.data.id;
  if (!fileId) throw new HttpError(500, "อัปโหลดรูปภาพไม่สำเร็จ");

  await drive.permissions.create({
    fileId,
    requestBody: {
      type: "anyone",
      role: "reader"
    }
  });

  return {
    fileId,
    url: `https://drive.google.com/uc?export=view&id=${fileId}`
  };
};
