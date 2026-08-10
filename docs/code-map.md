# Code Map

## Flow หลัก

```text
ผู้ใช้
  -> frontend/src/pages/*
  -> frontend/src/api/client.ts
  -> backend/src/routes/*
  -> backend/src/controllers/*
  -> backend/src/validation.ts
  -> backend/src/services/googleSheets.ts
  -> Google Spreadsheet (tabs: inventory, borrow)
```

## Frontend

| ไฟล์ | หน้าที่ |
| --- | --- |
| `frontend/src/App.tsx` | shell และ 3 แท็บ ครุภัณฑ์/ยืม-คืน/จัดการพัสดุ |
| `frontend/src/pages/EquipmentPage.tsx` | ค้นหาและส่งครุภัณฑ์ไปยังฟอร์มยืม |
| `frontend/src/pages/BorrowPage.tsx` | ยืมหลายรายการ จำนวน รูปเดียว และจัดการสถานะทั้งชุด |
| `frontend/src/pages/InventoryPage.tsx` | CRUD พัสดุและรูปภาพ |
| `frontend/src/api/client.ts` | เรียก Inventory, Borrow และ Upload API |
| `frontend/src/utils/image.ts` | ตรวจชนิด/ขนาด ย่อรูป และแปลงลิงก์ Drive ให้แสดงผลได้ |

## Backend

| ไฟล์ | หน้าที่ |
| --- | --- |
| `backend/src/app.ts` | Express entry |
| `backend/src/services/googleSheets.ts` | schema migration, CRUD, borrow transitions และ batch update สอง tabs |
| `backend/src/services/googleAuth.ts` | service account สำหรับ Sheets และ OAuth2 client สำหรับ Drive |
| `backend/src/services/googleDrive.ts` | อัปโหลดรูปขึ้น Drive แล้วคืนลิงก์ |
| `backend/src/validation.ts` | ตรวจข้อมูลพัสดุ คำขอยืมเดี่ยว/เป็นชุด และไฟล์ภาพ |
| `backend/src/utils/actionCode.ts` | ตรวจรหัสยืนยันจาก ACTION_CONFIRM_CODE แบบ constant-time |
| `backend/src/controllers/upload.controller.ts` | ส่งไฟล์ภาพขึ้น Drive แล้วคืน `fileId` กับ `url` |
| `backend/src/routes/*.routes.ts` | เส้นทาง Inventory, Borrow และ Upload |
| `backend/src/config/env.ts` | PORT, CORS_ORIGIN, ACTION_CONFIRM_CODE และค่า Google ทั้งหมด |
| `backend/scripts/get-refresh-token.ts` | ขอ OAuth refresh token สำหรับอัปโหลด Drive |

## Google Spreadsheet

### `inventory`

| Column | Field API |
| --- | --- |
| A `ลำดับ` | `sequence` |
| B `id` | `id` |
| C `หมายเลขพัสดุ` | `assetNumber` |
| D `รายการ` | `itemName` |
| E `สภาพการใช้งาน` | `condition` |
| F `สถานะการยืม` | `borrowStatus` |
| G `ผู้ยืมปัจจุบัน` | `currentBorrower` |
| H `กำหนดคืน` | `dueDate` |
| I `หมายเหตุ` | `note` |
| J `รูปภาพ` | `imageUrl` (ลิงก์ Drive) |

### `borrow`

1 row = 1 พัสดุ รายการที่ยืมพร้อมกันใช้ `รหัสคำขอ` ร่วมกัน

| Column | Field API |
| --- | --- |
| A `ลำดับ` | `sequence` |
| B `id` | `id` |
| C `รหัสคำขอ` | `groupId` |
| D `พัสดุ_id` | `inventoryId` |
| E `หมายเลขพัสดุ` | `assetNumber` snapshot |
| F `รายการ` | `itemName` snapshot |
| G `จำนวน` | `quantity` |
| H `ผู้ยืม` | `borrower` |
| I `สถานะคำขอ` | `status` |
| J `วันที่ขอยืม` | `requestedAt` |
| K `วันที่อนุมัติ` | `approvedAt` |
| L `กำหนดคืน` | `dueDate` |
| M `วันที่คืนจริง` | `returnedAt` |
| N `หมายเหตุ` | `note` |
| O `รูปภาพ` | `imageUrl` (ลิงก์เดียวกันทุก row ในคำขอ) |

`inventory` เป็น source of truth ของสถานะปัจจุบัน ส่วน `borrow` เป็นประวัติ

Google Sheets ไม่มี transaction จริง ระบบจึงจัดคิวให้ mutation ทำทีละงาน และเขียน row ที่เกี่ยวข้องของทั้งสอง tabs ด้วย `values.batchUpdate` ครั้งเดียว ถ้ามีพัสดุชิ้นใดในคำขอยืมไม่ได้ จะไม่เขียนอะไรลง sheet เลย

รูปเก็บบน Drive แล้วบันทึกเฉพาะลิงก์ เพราะ cell ของ Google Sheets เก็บได้สูงสุด 50,000 ตัวอักษร จึงใส่ Base64 ไม่ได้

sheet รุ่นเก่าที่ header ไม่ตรงจะถูก migrate อัตโนมัติโดยอ่านค่าตามชื่อคอลัมน์ แถว borrow เดิมที่ยังไม่มี `รหัสคำขอ` จะถือว่าแต่ละแถวเป็นคำขอของตัวเอง และตั้ง `จำนวน` เป็น 1
