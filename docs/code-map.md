# Code Map

## Flow หลัก

```text
ผู้ใช้
  -> frontend/src/pages/*
  -> frontend/src/api/client.ts
  -> backend/src/routes/*
  -> backend/src/controllers/*
  -> backend/src/validation.ts
  -> backend/src/services/googleSheets.ts หรือ googleDrive.ts
  -> Google Sheets / Google Drive
```

## Frontend

| ไฟล์ | หน้าที่ |
| --- | --- |
| `frontend/src/App.tsx` | shell หลักและ tab ยืม-คืน/จัดการพัสดุ |
| `frontend/src/pages/BorrowPage.tsx` | รายการสำหรับยืม, ขออนุมัติ, อนุมัติ/ปฏิเสธ, คืน และประวัติ |
| `frontend/src/pages/InventoryPage.tsx` | CRUD พัสดุ, upload/preview รูป, รายละเอียดสถานะและผู้ยืม |
| `frontend/src/api/client.ts` | เรียก Inventory, Borrow และ Upload API |
| `frontend/src/api/types.ts` | type และ enum ที่ frontend ใช้ |
| `frontend/src/utils/validation.ts` | validation ฟอร์มพัสดุและคำขอยืม |
| `frontend/src/utils/image.ts` | ตรวจชนิด/ขนาดและ resize รูปก่อน upload |
| `frontend/src/components/StatusBadge.tsx` | badge สภาพพัสดุ สถานะการยืม และสถานะคำขอ |
| `frontend/src/components/ConfirmDialog.tsx` | confirm ลบพัสดุและคืนของ |

## Backend

| ไฟล์ | หน้าที่ |
| --- | --- |
| `backend/src/app.ts` | Express entry, health check และ mount routes |
| `backend/src/routes/inventory.routes.ts` | `/api/inventory` |
| `backend/src/routes/borrow.routes.ts` | `/api/borrow` และ action approve/reject/return |
| `backend/src/routes/upload.routes.ts` | `/api/upload` และ multer memory upload |
| `backend/src/controllers/*.controller.ts` | แปลง HTTP request/response และเรียก validation/service |
| `backend/src/validation.ts` | validate หมายเลขพัสดุ ผู้ยืม กำหนดคืน และไฟล์ภาพ |
| `backend/src/services/googleSheets.ts` | schema migration, CRUD, borrow transitions และ batch update สอง tabs |
| `backend/src/services/googleDrive.ts` | upload รูปและตั้ง permission แบบ public link |
| `backend/src/services/googleAuth.ts` | Service Account auth |
| `backend/src/config/constants.ts` | ชื่อ tabs, headers, defaults และ image limits |

## Data Mapping

### inventory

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
| J `รูปภาพ` | `imageUrl` |

### borrow

| Column | Field API |
| --- | --- |
| A `ลำดับ` | `sequence` |
| B `id` | `id` |
| C `รหัสคำขอ` | `requestId` |
| D `พัสดุ_id` | `inventoryId` |
| E `หมายเลขพัสดุ` | `assetNumber` snapshot |
| F `รายการ` | `itemName` snapshot |
| G `ผู้ยืม` | `borrower` |
| H `สถานะคำขอ` | `status` |
| I `วันที่ขอยืม` | `requestedAt` |
| J `วันที่อนุมัติ` | `approvedAt` |
| K `กำหนดคืน` | `dueDate` |
| L `วันที่คืนจริง` | `returnedAt` |
| M `หมายเหตุ` | `note` |

`inventory` เป็น source of truth ของสถานะปัจจุบัน ส่วน `borrow` เป็นประวัติ ระบบเขียน row ที่เกี่ยวข้องของทั้งสอง tabs ด้วย `values.batchUpdate` ภายใน mutation queue เดียวกัน

ยืมได้หลายรายการในคำขอเดียว โดยเขียน **1 row ต่อ 1 พัสดุ** และให้ทุก row ใช้ `รหัสคำขอ` ร่วมกัน ทำให้ approve/reject/return ยังทำงานทีละชิ้นเหมือนเดิม ส่วน UI จะ group ตาม `รหัสคำขอ` เวลาแสดงประวัติ sheet borrow รุ่นเก่าที่ยังไม่มีคอลัมน์นี้จะถูก migrate อัตโนมัติ โดยถือว่าแต่ละ row เดิมเป็นคำขอของตัวเอง
