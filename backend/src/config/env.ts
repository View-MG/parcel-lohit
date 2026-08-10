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
  spreadsheetId: process.env.SPREADSHEET_ID ?? "",
  driveFolderId: process.env.DRIVE_FOLDER_ID ?? "",
  credentialsPath: path.resolve(
    process.cwd(),
    process.env.GOOGLE_CREDENTIALS_PATH ?? "credentials.json"
  ),
  googleOAuthClientId: process.env.GOOGLE_OAUTH_CLIENT_ID ?? "",
  googleOAuthClientSecret: process.env.GOOGLE_OAUTH_CLIENT_SECRET ?? "",
  googleOAuthRefreshToken: process.env.GOOGLE_OAUTH_REFRESH_TOKEN ?? ""
};
