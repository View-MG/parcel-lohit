import { google } from "googleapis";
import { env } from "../config/env";

const createGoogleAuth = () =>
  new google.auth.GoogleAuth({
    keyFile: env.credentialsPath,
    scopes: [
      "https://www.googleapis.com/auth/spreadsheets",
      "https://www.googleapis.com/auth/drive"
    ]
  });

let authClient: ReturnType<typeof createGoogleAuth> | undefined;

export const getGoogleAuth = () => {
  if (!authClient) {
    authClient = createGoogleAuth();
  }

  return authClient;
};

// สำหรับ Google Drive: service account ไม่มีพื้นที่เก็บไฟล์ (storage quota)
// จึงต้องอัปโหลดในนามผู้ใช้จริงผ่าน OAuth2 refresh token เพื่อให้ไฟล์ใช้พื้นที่
// ของบัญชี Drive ส่วนตัวแทน
let driveOAuthClient: InstanceType<typeof google.auth.OAuth2> | undefined;

export const getDriveOAuthClient = () => {
  if (
    !env.googleOAuthClientId ||
    !env.googleOAuthClientSecret ||
    !env.googleOAuthRefreshToken
  ) {
    return undefined;
  }

  if (!driveOAuthClient) {
    driveOAuthClient = new google.auth.OAuth2(
      env.googleOAuthClientId,
      env.googleOAuthClientSecret
    );
    driveOAuthClient.setCredentials({
      refresh_token: env.googleOAuthRefreshToken
    });
  }

  return driveOAuthClient;
};
