import http from "node:http";
import { URL } from "node:url";
import dotenv from "dotenv";
import { google } from "googleapis";

dotenv.config();

// สคริปต์ช่วยขอ refresh token สำหรับอัปโหลดไฟล์ขึ้น Google Drive ส่วนตัว
// วิธีใช้:
//   1) สร้าง OAuth client (ประเภท Desktop app) ใน Google Cloud Console
//   2) ใส่ GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET ไว้ใน .env
//   3) รัน: pnpm --filter backend get-refresh-token
//   4) เปิดลิงก์ที่ปรากฏ ล็อกอินด้วยบัญชี Google เจ้าของ Drive แล้วอนุญาต
//   5) คัดลอกค่า refresh token ที่ได้ไปใส่ GOOGLE_OAUTH_REFRESH_TOKEN ใน .env

const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;

if (!clientId || !clientSecret) {
  console.error(
    "ต้องตั้งค่า GOOGLE_OAUTH_CLIENT_ID และ GOOGLE_OAUTH_CLIENT_SECRET ใน .env ก่อน"
  );
  process.exit(1);
}

const port = 53682;
const redirectUri = `http://localhost:${port}`;

const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);

const authUrl = oauth2Client.generateAuthUrl({
  access_type: "offline",
  prompt: "consent",
  scope: ["https://www.googleapis.com/auth/drive"]
});

const server = http.createServer(async (req, res) => {
  if (!req.url) return;
  const code = new URL(req.url, redirectUri).searchParams.get("code");
  if (!code) {
    res.writeHead(400).end("Missing authorization code");
    return;
  }

  try {
    const { tokens } = await oauth2Client.getToken(code);
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("สำเร็จ! กลับไปดู refresh token ในหน้า terminal ได้เลย");
    console.log("\n=== คัดลอกค่าด้านล่างไปใส่ .env ===");
    console.log(`GOOGLE_OAUTH_REFRESH_TOKEN=${tokens.refresh_token}\n`);
    if (!tokens.refresh_token) {
      console.warn(
        "ไม่ได้ refresh token — ลองถอนสิทธิ์แอปที่ https://myaccount.google.com/permissions แล้วรันใหม่"
      );
    }
  } catch (error) {
    console.error("แลก token ไม่สำเร็จ:", error);
    res.writeHead(500).end("Token exchange failed");
  } finally {
    server.close();
  }
});

server.listen(port, () => {
  console.log("เปิดลิงก์นี้ในเบราว์เซอร์เพื่ออนุญาตสิทธิ์:\n");
  console.log(authUrl + "\n");
});
