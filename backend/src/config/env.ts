import dotenv from "dotenv";
import path from "node:path";

dotenv.config();

const numberOrDefault = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const env = {
  port: numberOrDefault(process.env.PORT, 4000),
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  actionConfirmCode: process.env.ACTION_CONFIRM_CODE?.trim() ?? "",
  databasePath: path.resolve(
    process.cwd(),
    process.env.DATABASE_PATH ?? "data/parcel-lohit.db"
  )
};
