# ระบบยืม-คืนและตรวจเช็คพัสดุ

เว็บแอปสำหรับจัดการทะเบียนพัสดุ การขอยืม การอนุมัติ การคืนพัสดุ และการเก็บรูปภาพประกอบรายการ โดยใช้ Google Sheets เป็นฐานข้อมูลหลัก และ Google Drive เป็นที่เก็บรูปภาพ

โปรเจกต์นี้เป็น monorepo แยก `frontend` และ `backend` ชัดเจน:

- `frontend`: React + Vite + Tailwind CSS
- `backend`: Express + TypeScript
- `database`: Google Sheets
- `image storage`: Google Drive

## ฟีเจอร์หลัก

- เพิ่ม แก้ไข ลบ และค้นหารายการพัสดุ
- แนบรูปภาพพัสดุผ่านหน้าเว็บ แล้วอัปโหลดเข้า Google Drive อัตโนมัติ
- แสดงรูปจากลิงก์ Google Drive ที่อยู่ใน Google Sheet
- กรองรายการด้วย tag เช่น `พร้อมใช้`, `รออนุมัติ`, `ถูกยืม`, `มีรูป`, `ไม่มีรูป`
- ส่งคำขอยืมพัสดุ
- อนุมัติหรือปฏิเสธคำขอยืม
- บันทึกการคืนพัสดุ
- เก็บประวัติการยืม-คืนใน Google Sheet

## โครงสร้างโปรเจกต์

```text
.
├── backend/
│   ├── src/
│   │   ├── app.ts
│   │   ├── controllers/
│   │   ├── routes/
│   │   ├── services/
│   │   └── validation.ts
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── api/
│   │   ├── components/
│   │   ├── pages/
│   │   └── utils/
│   ├── .env.example
│   └── package.json
├── docs/
├── package.json
├── pnpm-workspace.yaml
└── README.md
```

รายละเอียดตำแหน่งโค้ดเพิ่มเติมอยู่ที่ [docs/code-map.md](docs/code-map.md)

## โครงสร้างข้อมูลใน Google Sheets

ระบบใช้ Google Spreadsheet เดียว และสร้าง/ใช้ 2 tabs:

### `inventory`

เก็บข้อมูลพัสดุ:

- ลำดับ
- id
- หมายเลขพัสดุ
- รายการ
- สภาพการใช้งาน
- สถานะการยืม
- ผู้ยืมปัจจุบัน
- กำหนดคืน
- หมายเหตุ
- รูปภาพ

### `borrow`

เก็บคำขอและประวัติการยืม โดยยืมหลายรายการในคำขอเดียวได้ ระบบจะเขียน 1 row ต่อ 1 พัสดุ และให้ทุก row ในคำขอเดียวกันใช้ `รหัสคำขอ` ร่วมกัน:

- ลำดับ
- id
- รหัสคำขอ
- พัสดุ_id
- หมายเลขพัสดุ
- รายการ
- ผู้ยืม
- สถานะคำขอ
- วันที่ขอยืม
- วันที่อนุมัติ
- กำหนดคืน
- วันที่คืนจริง
- หมายเหตุ

ถ้าใช้งานกับ `inventory` schema เดิม 7 คอลัมน์ ระบบจะ migrate เป็น schema ใหม่ 10 คอลัมน์ให้อัตโนมัติ โดยคงข้อมูลเดิม เช่น `id`, หมายเลขพัสดุ, รายการ, สภาพ, หมายเหตุ และรูปภาพไว้ ควรสำรอง Spreadsheet ก่อนใช้งานครั้งแรกหลังอัปเดตระบบ

## เตรียม Google Cloud

1. สร้าง Google Cloud Project
2. เปิดใช้งาน Google Sheets API
3. เปิดใช้งาน Google Drive API
4. สร้าง Service Account
5. ดาวน์โหลด key แบบ JSON
6. เปลี่ยนชื่อไฟล์เป็น `credentials.json`
7. วางไฟล์ไว้ที่ `backend/credentials.json` สำหรับการรันในเครื่อง
8. คัดลอก `client_email` จากไฟล์ `credentials.json`
9. แชร์ Google Sheet ให้ `client_email` เป็น Editor
10. แชร์ Google Drive folder สำหรับรูปภาพให้ `client_email` เป็น Editor

ห้าม commit ไฟล์ `credentials.json` ขึ้น repository

### OAuth สำหรับอัปโหลดรูปเข้า Google Drive ส่วนตัว

Service Account **ไม่มีพื้นที่เก็บไฟล์ (storage quota) ของตัวเอง** ถ้าให้ Service Account เป็นเจ้าของไฟล์ที่อัปโหลด จะได้ error `storageQuotaExceeded` (403) เสมอ ทางแก้ที่ Google แนะนำคือ Shared Drive หรือ domain-wide delegation ซึ่ง**ต้องใช้ Google Workspace** ใช้กับ Drive ส่วนตัวไม่ได้

สำหรับ Drive ส่วนตัว จึงต้องอัปโหลด **ในนามบัญชีจริงของคุณผ่าน OAuth2** ไฟล์จะเป็นของคุณและใช้พื้นที่ 15GB ของบัญชีคุณ (Google Sheets ยังใช้ Service Account เหมือนเดิม)

วิธีเตรียมค่า OAuth (ทำครั้งเดียว):

1. ใน Google Cloud Console เปิด **APIs & Services → OAuth consent screen** ตั้งค่าเป็น `External` และเพิ่มบัญชี Google ของคุณใน `Test users`
2. ไปที่ **APIs & Services → Credentials → Create Credentials → OAuth client ID**
3. เลือก Application type เป็น **Desktop app** แล้วสร้าง
4. คัดลอก **Client ID** และ **Client secret** ไปใส่ใน `backend/.env`:
   ```env
   GOOGLE_OAUTH_CLIENT_ID=xxxx.apps.googleusercontent.com
   GOOGLE_OAUTH_CLIENT_SECRET=xxxx
   ```
5. รันสคริปต์เพื่อขอ refresh token:
   ```powershell
   pnpm --filter backend get-refresh-token
   ```
6. เปิดลิงก์ที่ปรากฏใน terminal → ล็อกอินด้วยบัญชี Google **เจ้าของ Drive** → กด Allow
7. คัดลอกค่า `GOOGLE_OAUTH_REFRESH_TOKEN=...` ที่สคริปต์พิมพ์ออกมา ไปใส่ใน `backend/.env`

หมายเหตุ:

- refresh token ใช้ได้ระยะยาว ตราบที่ OAuth consent screen ยังอยู่สถานะ `Testing`/`In production` และไม่ได้ถอนสิทธิ์แอป
- ถ้าสคริปต์ไม่คืน refresh token ให้ไปถอนสิทธิ์แอปที่ https://myaccount.google.com/permissions แล้วรันใหม่ (สคริปต์บังคับ `prompt=consent` เพื่อกันปัญหานี้อยู่แล้ว)
- folder ปลายทาง (`DRIVE_FOLDER_ID`) ควรเป็นโฟลเดอร์ในบัญชีเดียวกับที่ล็อกอิน OAuth

## ตั้งค่า Environment

ถ้ายังไม่มีไฟล์ `.env` ให้สร้างจากไฟล์ตัวอย่าง:

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

### Backend

ไฟล์ `backend/.env`

```env
PORT=4000
CORS_ORIGIN=http://localhost:5173
SPREADSHEET_ID=your_google_spreadsheet_id
DRIVE_FOLDER_ID=your_google_drive_folder_id
GOOGLE_CREDENTIALS_PATH=credentials.json
GOOGLE_OAUTH_CLIENT_ID=your_oauth_client_id
GOOGLE_OAUTH_CLIENT_SECRET=your_oauth_client_secret
GOOGLE_OAUTH_REFRESH_TOKEN=your_oauth_refresh_token
```

คำอธิบาย:

- `PORT`: port สำหรับ backend ปกติใช้ `4000`
- `CORS_ORIGIN`: URL ของ frontend แบบตรงตัว ห้ามมี `/` ปิดท้าย
- `SPREADSHEET_ID`: ค่าระหว่าง `/d/` กับ `/edit` จาก URL ของ Google Sheet
- `DRIVE_FOLDER_ID`: ค่าหลัง `/folders/` จาก URL ของ Google Drive folder
- `GOOGLE_CREDENTIALS_PATH`: path ไปยัง Service Account key (ใช้กับ Google Sheets)
- `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET` / `GOOGLE_OAUTH_REFRESH_TOKEN`: ค่าสำหรับอัปโหลดรูปเข้า Google Drive ส่วนตัว ดูวิธีขอค่าที่หัวข้อ [OAuth สำหรับอัปโหลดรูปเข้า Google Drive ส่วนตัว](#oauth-สำหรับอัปโหลดรูปเข้า-google-drive-ส่วนตัว)

ตัวอย่าง Google Sheet URL:

```text
https://docs.google.com/spreadsheets/d/SPREADSHEET_ID/edit
```

ตัวอย่าง Google Drive folder URL:

```text
https://drive.google.com/drive/folders/DRIVE_FOLDER_ID
```

### Frontend

ไฟล์ `frontend/.env`

```env
VITE_API_BASE_URL=http://localhost:4000/api
```

ถ้าทดสอบบนมือถือใน Wi-Fi เดียวกัน ให้เปลี่ยน `localhost` เป็น LAN IP ของเครื่องที่รัน backend เช่น:

```env
VITE_API_BASE_URL=http://192.168.1.20:4000/api
```

และต้องตั้ง `CORS_ORIGIN` ฝั่ง backend ให้ตรงกับ URL frontend ที่เปิดจริง เช่น:

```env
CORS_ORIGIN=http://192.168.1.20:5173
```

## ติดตั้งและรันในเครื่อง

ต้องมี:

- Node.js 20+
- pnpm 10+

ติดตั้ง dependencies:

```powershell
pnpm install
```

รัน backend:

```powershell
pnpm run dev:backend
```

รัน frontend อีก terminal:

```powershell
pnpm run dev:frontend
```

URL ที่ใช้ตอนพัฒนา:

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:4000/api`
- Health check: `http://localhost:4000/api/health`

ควรเปิดผ่าน `http://localhost:5173` ให้ตรงกับค่า `CORS_ORIGIN` ถ้าเปิดผ่าน `http://127.0.0.1:5173` จะถือเป็นคนละ origin

## วิธีใช้งาน

### จัดการพัสดุ

1. เปิดแท็บ `จัดการพัสดุ`
2. กรอกหมายเลขพัสดุ รายการ สภาพ และหมายเหตุ
3. เลือกรูปภาพถ้าต้องการแนบรูป
4. กดบันทึก
5. ใช้ช่องค้นหาหรือ tag filter เพื่อกรองรายการ

### ยืม-คืน

1. เปิดแท็บ `ยืม-คืน`
2. เลือกพัสดุที่ต้องการยืม
3. กรอกชื่อผู้ยืม กำหนดคืน และหมายเหตุ
4. ส่งคำขอ
5. ผู้ดูแลสามารถอนุมัติหรือปฏิเสธ
6. เมื่อคืนของแล้ว กดคืนพัสดุเพื่อปิดรายการยืม

## รูปภาพและ Google Drive

ระบบไม่ได้จับคู่รูปด้วยชื่อไฟล์ แต่ใช้ URL ในคอลัมน์ `รูปภาพ` ของ tab `inventory`

วิธีที่แนะนำ:

1. เพิ่มหรือแก้ไขพัสดุผ่านหน้าเว็บ
2. กดเลือกรูป
3. ระบบจะอัปโหลดรูปเข้า Google Drive folder
4. ระบบบันทึก URL รูปกลับไปยัง Google Sheet อัตโนมัติ

ถ้าใส่ลิงก์ Google Drive เองใน Google Sheet สามารถใช้ลิงก์แชร์แบบนี้ได้:

```text
https://drive.google.com/file/d/FILE_ID/view?usp=sharing
```

frontend จะแปลงลิงก์นี้เป็น URL สำหรับแสดงรูปอัตโนมัติ:

```text
https://lh3.googleusercontent.com/d/FILE_ID=w1600
```

ถ้ารูปไม่ขึ้น ให้ตรวจสอบว่าไฟล์ใน Google Drive เปิดสิทธิ์ให้ดูได้ หรืออยู่ในโฟลเดอร์ที่ Service Account เข้าถึงได้

## ตรวจโค้ดก่อน deploy

ตรวจ TypeScript:

```powershell
pnpm run typecheck
```

Build ทั้ง backend และ frontend:

```powershell
pnpm run build
```

Build แยกเฉพาะส่วน:

```powershell
pnpm --dir backend build
pnpm --dir frontend build
```

## Deploy

แนะนำให้ deploy ด้วย Render เพราะรองรับทั้ง backend web service, frontend static site, monorepo, environment variables และ secret files

### Backend บน Render

สร้าง service แบบ Web Service:

```text
Root Directory: ไม่ต้องตั้งค่า หรือปล่อยว่างให้ใช้ repository root
Build Command: pnpm install --frozen-lockfile && pnpm --dir backend build
Start Command: pnpm --dir backend start
Health Check Path: /api/health
```

Environment variables:

```env
NODE_ENV=production
CORS_ORIGIN=https://your-frontend-url
SPREADSHEET_ID=your_google_spreadsheet_id
DRIVE_FOLDER_ID=your_google_drive_folder_id
GOOGLE_CREDENTIALS_PATH=/etc/secrets/credentials.json
GOOGLE_OAUTH_CLIENT_ID=your_oauth_client_id
GOOGLE_OAUTH_CLIENT_SECRET=your_oauth_client_secret
GOOGLE_OAUTH_REFRESH_TOKEN=your_oauth_refresh_token
```

เพิ่ม Secret File:

```text
Filename: credentials.json
Contents: เนื้อหา JSON จาก Service Account key
```

Render จะวาง secret file ไว้ที่:

```text
/etc/secrets/credentials.json
```

### Frontend บน Render

สร้าง service แบบ Static Site:

```text
Root Directory: ไม่ต้องตั้งค่า หรือปล่อยว่างให้ใช้ repository root
Build Command: pnpm install --frozen-lockfile && pnpm --dir frontend build
Publish Directory: frontend/dist
```

Environment variables:

```env
VITE_API_BASE_URL=https://your-backend-url/api
```

หลัง frontend ได้ URL จริงแล้ว ให้กลับไปตั้ง `CORS_ORIGIN` ของ backend ให้ตรงกับ frontend URL นั้น แล้ว redeploy backend

## API

### Inventory

```text
GET    /api/inventory
POST   /api/inventory
PUT    /api/inventory/:id
DELETE /api/inventory/:id
```

### Borrow

```text
GET /api/borrow
POST /api/borrow
PUT /api/borrow/:id/approve
PUT /api/borrow/:id/reject
PUT /api/borrow/:id/return
```

`POST /api/borrow` รับ `{ inventoryIds: string[], borrower, dueDate?, note? }` (ยังรองรับ `inventoryId` เดี่ยวแบบเดิม) แล้วตอบกลับ `{ borrows: BorrowRecord[], inventories: InventoryItem[] }` ถ้ามีพัสดุชิ้นใดยืมไม่ได้ คำขอทั้งคำขอจะถูกปฏิเสธด้วย 409 โดยไม่เขียนอะไรลง sheet ส่วน approve/reject/return ยังทำทีละ row และตอบกลับ array ความยาว 1

### Upload

```text
POST /api/upload
```

`POST /api/upload` รับ multipart form field ชื่อ `image`

## สถานะที่ใช้ในระบบ

สภาพพัสดุ:

- `ปกติ`
- `เก่า`
- `ชำรุด`
- `สูญหาย`

สถานะการยืมของพัสดุ:

- `พร้อมใช้`
- `รออนุมัติ`
- `ถูกยืม`

สถานะคำขอยืม:

- `รออนุมัติ`
- `อนุมัติแล้ว`
- `คืนแล้ว`
- `ปฏิเสธ`

## Troubleshooting

### frontend เรียก backend ไม่ได้

ตรวจว่า:

- backend รันอยู่
- `VITE_API_BASE_URL` ถูกต้อง
- `CORS_ORIGIN` ตรงกับ URL frontend แบบเต็ม
- ไม่มี `/` ปิดท้ายใน `CORS_ORIGIN`

### รูปมีลิงก์แต่ไม่ขึ้น

ตรวจว่า:

- คอลัมน์ `รูปภาพ` มี URL จริง
- Google Drive file ยังไม่ถูกลบ
- Service Account หรือ public viewer มีสิทธิ์เข้าถึงรูป
- เปิดหน้าเว็บผ่าน URL ที่ถูกต้อง เช่น `http://localhost:5173`

### อัปโหลดรูปไม่ได้ / error `storageQuotaExceeded` (403)

เกิดจากพยายามอัปโหลดในนาม Service Account ซึ่งไม่มีพื้นที่เก็บไฟล์ ตรวจว่า:

- ตั้งค่า `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN` ครบ
- refresh token ยังไม่หมดอายุหรือไม่ได้ถูกถอนสิทธิ์ (ขอใหม่ด้วย `pnpm --filter backend get-refresh-token`)
- บัญชีที่ล็อกอิน OAuth เข้าถึง `DRIVE_FOLDER_ID` ได้ และบัญชียังมีพื้นที่ Drive เหลือ

### เพิ่มหรือแก้ไขพัสดุไม่ได้

ตรวจว่า:

- Google Sheet แชร์ให้ Service Account เป็น Editor แล้ว
- Google Drive folder แชร์ให้ Service Account เป็น Editor แล้ว
- `SPREADSHEET_ID` และ `DRIVE_FOLDER_ID` ถูกต้อง
- `credentials.json` ถูกต้องและ path ตรงกับ `GOOGLE_CREDENTIALS_PATH`

### Deploy แล้ว backend start ไม่ขึ้น

ตรวจว่า:

- มี `GOOGLE_CREDENTIALS_PATH=/etc/secrets/credentials.json`
- เพิ่ม secret file ชื่อ `credentials.json` แล้ว
- build command และ start command รันจาก repository root
- backend อ่าน port จาก `PORT` environment variable

## ความปลอดภัย

ห้าม commit ไฟล์เหล่านี้:

- `.env`
- `backend/credentials.json`
- secret key หรือ private key จาก Google Cloud
- build output ที่ไม่จำเป็น

ควรให้สิทธิ์ Google Sheet และ Drive folder เฉพาะ Service Account ที่ระบบใช้งาน และจำกัดสิทธิ์ของผู้ใช้ Google Drive ตามความจำเป็น
