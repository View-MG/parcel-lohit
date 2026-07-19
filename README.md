# ระบบครุภัณฑ์และยืม-คืนพัสดุ

เว็บแอปสำหรับจัดการครุภัณฑ์ ทำรายการยืมหลายอย่างในครั้งเดียว อนุมัติ ปฏิเสธ และรับคืนเป็นชุด โดยใช้ SQLite เป็นฐานข้อมูลไฟล์เดียว รูปภาพถูกแปลงเป็น Base64 และบันทึกในฐานข้อมูลโดยตรง จึงไม่ต้องใช้ Google Sheets, Google Drive, OAuth หรือ Service Account

## ฟีเจอร์หลัก

- 3 แท็บ: `ครุภัณฑ์`, `ยืม-คืน`, `จัดการพัสดุ`
- ค้นหาครุภัณฑ์แล้วกดเพิ่มไปยังฟอร์มยืมได้ทันที
- ยืมหลายรายการและกำหนดจำนวนแต่ละรายการในคำขอเดียว
- แนบรูปประกอบ 1 รูปต่อการยืมหนึ่งครั้ง
- อนุมัติ ปฏิเสธ และรับคืนพร้อมกันทั้งชุด
- เพิ่ม แก้ไข ลบ และค้นหาพัสดุ
- เก็บข้อมูลและรูปทั้งหมดใน `backend/data/parcel-lohit.db`

## เทคโนโลยี

- Frontend: React, Vite, Tailwind CSS
- Backend: Express, TypeScript
- Database: SQLite ผ่าน `node:sqlite`
- Image storage: Base64 ในคอลัมน์ `image_data` ของ SQLite

## ความต้องการของระบบ

- Node.js 22.13 ขึ้นไป
- pnpm 10 ขึ้นไป

## ติดตั้ง

```powershell
pnpm install
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

ค่า backend ที่จำเป็นมีเพียง:

```env
PORT=4000
CORS_ORIGIN=http://localhost:5173
DATABASE_PATH=data/parcel-lohit.db
ACTION_CONFIRM_CODE=เปลี่ยนเป็นรหัสลับของผู้ดูแล
```

ไม่ต้องตั้งค่า `SPREADSHEET_ID`, `DRIVE_FOLDER_ID`, `GOOGLE_CREDENTIALS_PATH` และไม่ต้องใช้ `credentials.json` อีกต่อไป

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

SQLite และตารางที่จำเป็นจะถูกสร้างอัตโนมัติเมื่อ backend เริ่มทำงานครั้งแรก

## โครงสร้างฐานข้อมูล

### `inventory`

เก็บข้อมูลพัสดุ สภาพ สถานะ ผู้ยืมปัจจุบัน กำหนดคืน หมายเหตุ และรูป Base64

### `borrow`

เก็บประวัติการยืมแต่ละรายการ โดยรายการที่ยืมพร้อมกันจะใช้ `group_id` เดียวกัน แต่ละแถวมีจำนวน สถานะ และ snapshot ชื่อพัสดุ

### `borrow_group`

เก็บรูป Base64 เพียงหนึ่งชุดต่อการยืมหนึ่งครั้ง เพื่อไม่ให้รูปเดียวถูกบันทึกซ้ำเมื่อยืมหลายรายการ

## การจัดเก็บรูป

Frontend จะย่อรูปไม่เกินประมาณ 1280px ก่อนส่ง Backend ตรวจชนิดและขนาดไฟล์ แล้วแปลงเป็น Data URL รูปแบบ:

```text
data:image/jpeg;base64,...
```

รองรับ JPEG, PNG และ WebP ขนาดไฟล์ต้นฉบับไม่เกิน 5 MB รูป Base64 ใช้พื้นที่มากกว่าไฟล์ภาพปกติประมาณหนึ่งในสาม จึงควรถ่ายด้วยความละเอียดที่จำเป็นเท่านั้น

## สำรองข้อมูล

1. หยุด backend
2. คัดลอกไฟล์ `backend/data/parcel-lohit.db` ไปเก็บไว้ในที่ปลอดภัย
3. เมื่อต้องการกู้คืน ให้นำไฟล์สำรองกลับมาวางที่เดิมก่อนเริ่ม backend

ถ้าเปลี่ยน `DATABASE_PATH` ให้สำรองไฟล์ตาม path ที่ตั้งไว้แทน

## ข้อมูลเดิมจาก Google Sheets

ระบบใหม่ไม่เรียก Google API หากมีไฟล์ `inventory.csv` ที่ root ของโปรเจกต์ ให้นำเข้าด้วยคำสั่ง:

```powershell
pnpm --dir backend run import:inventory -- ../inventory.csv
```

Importer จะ upsert ตาม `id` จึงรันซ้ำได้โดยไม่สร้างรายการซ้ำ และจะพยายามดาวน์โหลดรูปจากลิงก์สาธารณะเดิมมาเก็บเป็น Base64 หากดาวน์โหลดไม่ได้จะเก็บลิงก์เดิมไว้แทน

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

ต้องใช้เครื่องหรือบริการที่มี persistent disk เพราะ SQLite เป็นไฟล์ในเครื่อง ไม่ควร deploy backend บนระบบที่ล้าง filesystem ทุกครั้งที่ restart หากใช้ Docker หรือ VM ให้ mount volume ไปยังโฟลเดอร์ `backend/data`
