# ระบบครุภัณฑ์และยืม-คืนพัสดุ

เว็บแอปสำหรับจัดการครุภัณฑ์ ทำรายการยืมหลายอย่างในครั้งเดียว อนุมัติ ปฏิเสธ และรับคืนเป็นชุด โดยเก็บข้อมูลบน Google Spreadsheet (2 tabs) และเก็บรูปบน Google Drive เจ้าหน้าที่จึงเปิดดูหรือแก้ไขข้อมูลจาก Sheet ได้โดยตรง

## ฟีเจอร์หลัก

- 3 แท็บ: `ครุภัณฑ์`, `ยืม-คืน`, `จัดการพัสดุ`
- ค้นหาครุภัณฑ์แล้วกดเพิ่มไปยังฟอร์มยืมได้ทันที
- ยืมหลายรายการและกำหนดจำนวนแต่ละรายการในคำขอเดียว
- แนบรูปประกอบ 1 รูปต่อการยืมหนึ่งครั้ง
- อนุมัติ ปฏิเสธ และรับคืนพร้อมกันทั้งชุด
- เพิ่ม แก้ไข ลบ และค้นหาพัสดุ
- เก็บข้อมูลบน Google Spreadsheet และรูปบน Google Drive

## เทคโนโลยี

- Frontend: React, Vite, Tailwind CSS
- Backend: Express, TypeScript
- Database: Google Sheets ผ่าน `googleapis`
- Image storage: Google Drive (เก็บเฉพาะลิงก์ลง sheet)

## ความต้องการของระบบ

- Node.js 22.13 ขึ้นไป
- pnpm 10 ขึ้นไป

## ติดตั้ง

```powershell
pnpm install
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

ค่า backend ที่จำเป็น:

```env
PORT=4000
CORS_ORIGIN=http://localhost:5173
ACTION_CONFIRM_CODE=เปลี่ยนเป็นรหัสลับของผู้ดูแล

SPREADSHEET_ID=ค่าระหว่าง /d/ กับ /edit ใน URL ของ Spreadsheet
DRIVE_FOLDER_ID=ค่าหลัง /folders/ ใน URL ของโฟลเดอร์ Drive
GOOGLE_CREDENTIALS_PATH=credentials.json

GOOGLE_OAUTH_CLIENT_ID=...
GOOGLE_OAUTH_CLIENT_SECRET=...
GOOGLE_OAUTH_REFRESH_TOKEN=...
```

### ตั้งค่า Google

1. สร้าง Service Account ใน Google Cloud Console เปิดใช้ Google Sheets API และ Google Drive API แล้วดาวน์โหลด key มาวางที่ `backend/credentials.json` (ไฟล์นี้อยู่ใน `.gitignore` ห้าม commit)
2. แชร์ Spreadsheet ให้อีเมลของ Service Account เป็น Editor
3. Drive upload ต้องใช้ OAuth ในนามผู้ใช้จริง เพราะ service account ไม่มี storage quota ให้สร้าง OAuth client (ประเภท Desktop) แล้วรัน:

```powershell
pnpm --dir backend run get-refresh-token
```

นำ refresh token ที่ได้ไปใส่ `GOOGLE_OAUTH_REFRESH_TOKEN`

`ACTION_CONFIRM_CODE` เป็นรหัสส่วนกลางที่ backend ใช้ตรวจสอบก่อนอนุมัติทั้งชุด ปฏิเสธทั้งชุด รับคืนทั้งชุด หรือลบพัสดุ ห้ามใส่รหัสจริงไว้ในไฟล์ที่ commit ขึ้น Git และควรใช้รหัสที่เดายาก

## เริ่มระบบ

เปิด terminal สองหน้าต่างจาก root ของโปรเจกต์

```powershell
pnpm run dev:backend
```

```powershell
pnpm run dev:frontend
```

จากนั้นเปิด `http://localhost:5173`

tab `inventory` และ `borrow` พร้อม header จะถูกสร้างอัตโนมัติเมื่อ backend เริ่มทำงานครั้งแรก ถ้า sheet เดิมมี header ไม่ตรง ระบบจะ migrate ให้เองโดยอ่านค่าตามชื่อคอลัมน์

## โครงสร้าง Spreadsheet

### `inventory`

ลำดับ, id, หมายเลขพัสดุ, รายการ, สภาพการใช้งาน, สถานะการยืม, ผู้ยืมปัจจุบัน, กำหนดคืน, หมายเหตุ, รูปภาพ

เป็น source of truth ของสถานะปัจจุบัน

### `borrow`

ลำดับ, id, รหัสคำขอ, พัสดุ_id, หมายเลขพัสดุ, รายการ, จำนวน, ผู้ยืม, สถานะคำขอ, วันที่ขอยืม, วันที่อนุมัติ, กำหนดคืน, วันที่คืนจริง, หมายเหตุ, รูปภาพ

1 row = 1 พัสดุ รายการที่ยืมพร้อมกันจะใช้ `รหัสคำขอ` เดียวกัน และเก็บลิงก์รูปเดียวกันไว้ทุก row ของคำขอนั้น

Google Sheets ไม่มี transaction ระบบจึงจัดคิว mutation ทีละงาน และเขียน row ของทั้งสอง tabs ด้วย `values.batchUpdate` ครั้งเดียว ถ้ามีพัสดุชิ้นใดในคำขอยืมไม่ได้ จะไม่เขียนอะไรลง sheet เลย

## การจัดเก็บรูป

Frontend จะย่อรูปไม่เกินประมาณ 1280px ก่อนส่ง Backend ตรวจชนิดและขนาดไฟล์ แล้วอัปโหลดขึ้นโฟลเดอร์ Drive ตาม `DRIVE_FOLDER_ID` ตั้งสิทธิ์ให้อ่านได้ แล้วบันทึกเฉพาะลิงก์ลง sheet

รองรับ JPEG, PNG และ WebP ขนาดไฟล์ต้นฉบับไม่เกิน 5 MB

เหตุที่ไม่เก็บ Base64 ลง sheet: cell ของ Google Sheets เก็บได้สูงสุด 50,000 ตัวอักษร ขณะที่รูป 5 MB แปลงเป็น Base64 แล้วยาวราว 6.8 ล้านตัวอักษร

## สำรองข้อมูล

1. เปิด Spreadsheet แล้วใช้ File > Make a copy เพื่อเก็บสำเนาไว้
2. รูปภาพอยู่ในโฟลเดอร์ Drive ตาม `DRIVE_FOLDER_ID` สำรองแยกได้ตามต้องการ
3. เมื่อต้องการกู้คืน ให้ชี้ `SPREADSHEET_ID` ไปที่สำเนาที่สำรองไว้

## นำเข้าข้อมูลจาก CSV

หากมีไฟล์ `inventory.csv` ที่ root ของโปรเจกต์ ให้นำเข้าด้วยคำสั่ง:

```powershell
pnpm --dir backend run import:inventory -- ../inventory.csv
```

Importer จะ upsert ตาม `id` จึงรันซ้ำได้โดยไม่สร้างรายการซ้ำ คอลัมน์ `รูปภาพ` จะถูกเก็บเป็นลิงก์ตามที่อยู่ใน CSV และถ้า `ลำดับ` ชนกับพัสดุตัวอื่น ระบบจะเลื่อนไปใช้เลขถัดไปให้เอง

## API

```text
GET    /api/health

GET    /api/inventory
POST   /api/inventory
PUT    /api/inventory/:id
DELETE /api/inventory/:id

GET  /api/borrow
POST /api/borrow
POST /api/borrow/batch
PUT  /api/borrow/:id/approve
PUT  /api/borrow/:id/reject
PUT  /api/borrow/:id/return
PUT  /api/borrow/groups/:groupId/approve
PUT  /api/borrow/groups/:groupId/reject
PUT  /api/borrow/groups/:groupId/return

POST /api/upload
```

## การ deploy

ข้อมูลอยู่บน Google ทั้งหมด backend จึงไม่ต้องมี persistent disk และ deploy บนระบบที่ล้าง filesystem ทุกครั้งที่ restart ได้ สิ่งที่ต้องเตรียมให้ครบคือ `credentials.json` และค่า env ทุกตัว โดยเฉพาะ `SPREADSHEET_ID`, `DRIVE_FOLDER_ID` และ `GOOGLE_OAUTH_*` มิฉะนั้น backend จะตอบ 500 ตอนเรียกใช้งาน

`POST /api/borrow/batch` รับ `{ items: [{ inventoryId, quantity }], borrower, dueDate?, note?, imageUrl? }` ส่วน `POST /api/borrow` ยังรับคำขอทีละชิ้นแบบเดิม การอนุมัติ/ปฏิเสธ/คืนทำได้ทั้งราย row (`/:id/...`) และทั้งชุด (`/groups/:groupId/...`)
