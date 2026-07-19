import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "../config/env";
import { HttpError } from "./http";

const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();

export const requireActionCode = (payload: unknown) => {
  if (!env.actionConfirmCode) {
    throw new HttpError(500, "ยังไม่ได้ตั้งค่า ACTION_CONFIRM_CODE ที่ backend");
  }

  const actionCode =
    typeof payload === "object" && payload !== null && "actionCode" in payload
      ? String(payload.actionCode ?? "").trim()
      : "";
  if (!actionCode) throw new HttpError(401, "กรุณากรอกรหัสยืนยัน Two-Factor");

  if (!timingSafeEqual(digest(actionCode), digest(env.actionConfirmCode))) {
    throw new HttpError(401, "รหัสยืนยัน Two-Factor ไม่ถูกต้อง");
  }
};
