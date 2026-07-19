# Code Map

## Flow หลัก

```text
ผู้ใช้
  -> frontend/src/pages/*
  -> frontend/src/api/client.ts
  -> backend/src/routes/*
  -> backend/src/controllers/*
  -> backend/src/validation.ts
  -> backend/src/services/database.ts
  -> backend/data/parcel-lohit.db
```

## Frontend

| ไฟล์ | หน้าที่ |
| --- | --- |
| `frontend/src/App.tsx` | shell และ 3 แท็บ ครุภัณฑ์/ยืม-คืน/จัดการพัสดุ |
| `frontend/src/pages/EquipmentPage.tsx` | ค้นหาและส่งครุภัณฑ์ไปยังฟอร์มยืม |
| `frontend/src/pages/BorrowPage.tsx` | ยืมหลายรายการ จำนวน รูปเดียว และจัดการสถานะทั้งชุด |
| `frontend/src/pages/InventoryPage.tsx` | CRUD พัสดุและรูปภาพ |
| `frontend/src/api/client.ts` | เรียก Inventory, Borrow และ Upload API |
| `frontend/src/utils/image.ts` | ตรวจชนิด/ขนาด ย่อรูป และแสดง Data URL |

## Backend

| ไฟล์ | หน้าที่ |
| --- | --- |
| `backend/src/app.ts` | Express entry และกำหนด JSON limit สำหรับ Base64 |
| `backend/src/services/database.ts` | เปิด SQLite, สร้าง schema, CRUD และ transaction ยืม-คืน |
| `backend/src/validation.ts` | ตรวจข้อมูลพัสดุ คำขอยืม และรูป Base64 |
| `backend/src/utils/actionCode.ts` | ตรวจรหัสยืนยันจาก ACTION_CONFIRM_CODE แบบ constant-time |
| `backend/src/controllers/upload.controller.ts` | แปลงไฟล์ภาพเป็น Base64 Data URL |
| `backend/src/routes/*.routes.ts` | เส้นทาง Inventory, Borrow และ Upload |
| `backend/src/config/env.ts` | PORT, CORS_ORIGIN และ DATABASE_PATH |

## SQLite

### `inventory`

ข้อมูลหลักของพัสดุและสถานะปัจจุบัน รูปเก็บใน `image_data`

### `borrow`

ประวัติการยืม หนึ่งแถวต่อหนึ่งรายการ หลายแถวใช้ `group_id` เดียวกันเพื่อแทนคำขอหนึ่งชุด

### `borrow_group`

เก็บรูป Base64 หนึ่งรูปต่อหนึ่งชุด แล้ว join กลับมาเป็น `imageUrl` ตอนอ่านข้อมูล

SQLite ใช้ WAL mode และทุก action ที่กระทบหลายรายการทำใน transaction เดียว
