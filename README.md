# 🚚 TPP Messenger Tracking System

ระบบบริหารจัดการคิวงาน ติดตามสถานะการส่งเอกสาร และคำนวณระยะทางปฏิบัติงานพนักงานส่งเอกสาร (Messenger) สำหรับ **บริษัท ไทยบรรจุภัณฑ์และการพิมพ์ จำกัด (มหาชน)**

พัฒนาด้วย **React + Vite + Tailwind CSS v4** และเชื่อมต่อฐานข้อมูลแบบ Real-time ผ่าน **Supabase** พร้อม Deploy อัตโนมัติบน **GitHub Pages**

---

## ✨ ฟีเจอร์หลัก (Key Features)

### 1. ระบบแบ่งสิทธิ์การใช้งานด้วยรหัส PIN 4 หลัก (Role-Based Access)
* **🚚 พนักงานวิ่งงาน (Messenger):** เข้าใช้งานบนมือถือได้ทันทีโดยไม่ต้องกรอก PIN ดูรายการจุดแวะตามวันที่ กดส่งงาน ถ่ายรูปหลักฐาน (POD) และแก้ไขรูปหลักฐานที่แนบไว้แล้วได้ 1 ครั้ง
* **📋 เจ้าหน้าที่ / ธุรการ (Staff):** ปลดล็อกด้วย PIN 4 หลัก จัดการคิวงานวิ่ง สร้าง/แทรก/แก้ไข/ลบรอบวิ่ง (เฉพาะรายการที่ยังไม่เสร็จสิ้น) จัดการสถานที่ประจำ ตั้งค่ารายชื่อพนักงาน อัตราค่าน้ำมัน และพิมพ์รายงาน
* **⚙️ ผู้ดูแลระบบ (Admin):** สิทธิ์เต็มทั้งหมด รวมถึงตั้งค่าระบบ เปลี่ยนรหัส PIN ของทั้ง 2 บทบาท ตั้งค่ากฎบังคับถ่ายรูป เชื่อมต่อ Telegram Bot ลบงานที่เสร็จสิ้นแล้ว และล้างรูปหลักฐานเก่าเพื่อคืนพื้นที่จัดเก็บ

### 2. การคำนวณระยะทางขับรถจริงแบบต่อเนื่อง (Sequential OSRM Routing)
* คำนวณระยะทางบนถนนจริงแบบจุดต่อจุด ($A \rightarrow B \rightarrow C \rightarrow D$) ผ่าน **OSRM API** อัตโนมัติ
* รองรับการค้นหาพิกัดสถานที่ผ่าน **Nominatim** และการแกะพิกัดจากลิงก์ Google Maps ทั้งแบบเต็มและแบบย่อ (`maps.app.goo.gl`)
* จัดเรียงสถานที่ประจำตามระยะทางใกล้สุดจากจุดเริ่มต้น (TPP) และอัปเดตระยะทางใหม่อัตโนมัติเมื่อมีการแทรก ลบ หรือสลับลำดับจุดแวะ

### 3. หลักฐานการส่งงานและการแจ้งเตือนแบบ Real-time (Accountability)
* **Proof of Delivery (POD):** บีบอัดรูปถ่ายจากกล้องมือถือฝั่ง Client อัตโนมัติ (กว้างไม่เกิน `1024px`) ก่อนอัปโหลดขึ้น Supabase Storage (`pod-images`) เพื่อความรวดเร็วและประหยัดพื้นที่
* **Telegram Bot Integration:** แจ้งเตือนเข้ากลุ่มอัตโนมัติเมื่อมีการสร้างรอบวิ่งใหม่ งานด่วนแทรก ส่งงานแต่ละจุดเสร็จ (พร้อมลิงก์รูปหลักฐาน) และสรุปเมื่อจบรอบวิ่ง

### 4. รายงานสรุปผลและการคำนวณค่าน้ำมัน (Reporting & Export)
* กรองข้อมูลรายงานได้ทั้งแบบ **รายวัน**, **ช่วงวันที่** และ **รายเดือน** รวมถึงกรองแยกตามพนักงานหรือแผนกผู้ใช้บริการ
* สรุปยอดระยะทางรวมและประมาณการค่าน้ำมันแยกตามรายบุคคลและแผนกอัตโนมัติ
* รองรับการสั่งพิมพ์ตารางรายงาน (`Print`) และส่งออกเป็นไฟล์ **Excel (`.csv` UTF-8 with BOM)**

### 5. ระบบรักษาความเสถียรอัตโนมัติ (Auto Keep-Alive)
* มี **GitHub Actions Cron Job** ยิงตรวจสอบสถานะฐานข้อมูลทุกวัน เวลา 07:00 น. (เวลาประเทศไทย) ป้องกันไม่ให้ฐานข้อมูล Supabase แพ็กเกจฟรีหยุดทำงานชั่วคราว (Auto-Pause) ในช่วงวันหยุดยาว

---

## 🛠️ เทคโนโลยีที่ใช้ (Tech Stack)

* **Frontend:** React, Vite, Tailwind CSS v4, Lucide Icons
* **Backend & Storage:** Supabase (PostgreSQL & Storage Bucket `pod-images`)
* **Routing & Geocoding:** OSRM Driving API, OpenStreetMap Nominatim API
* **Notification:** Telegram Bot API
* **CI/CD & Hosting:** GitHub Pages, GitHub Actions

---

## 🚀 การติดตั้งและรันโปรเจกต์ในเครื่อง (Local Development)

### 1. โคลนโปรเจกต์และติดตั้ง Dependencies
```bash
git clone [https://github.com/Tpp-dev2559/tpp-messenger.git](https://github.com/Tpp-dev2559/tpp-messenger.git)
cd tpp-messenger
npm install
```

### 2. ตั้งค่าตัวแปรสภาพแวดล้อม (Environment Variables)
สร้างไฟล์ `.env` ที่โฟลเดอร์หลักของโปรเจกต์ แล้วระบุค่าการเชื่อมต่อ Supabase:
```env
VITE_SUPABASE_URL=[https://your-project-id.supabase.co](https://your-project-id.supabase.co)
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

### 3. เริ่มต้นเซิร์ฟเวอร์พัฒนา
```bash
npm run dev
```

---

## 🗄️ โครงสร้างฐานข้อมูล (Supabase Setup)

### 1. ตารางหลัก (PostgreSQL Tables)
* `locations`: เก็บรายชื่อสถานที่ประจำและพิกัด `lat`, `lng`
* `trips`: เก็บข้อมูลรอบวิ่ง (`trip_date`, `departure_time`, `messenger_name`, `status`)
* `trip_stops`: เก็บรายละเอียดจุดแวะแต่ละจุด (`stop_order`, `department`, `task_detail`, `origin`, `destination`, `distance_km`, `due_time`, `status`, `completed_at`, `photo_url`, `photo_edit_count`)
* `app_settings`: เก็บค่าตั้งค่าระบบแบบ Key-Value (`staff_pin`, `admin_pin`, `telegram_enabled`, `telegram_bot_token`, `telegram_chat_id`, `require_pod_photo`, `fuel_rate_per_km`, `messenger_list`)

### 2. Storage Bucket
* สร้าง Public Bucket ชื่อ `pod-images` พร้อมเปิดสิทธิ์ `INSERT`, `SELECT` และ `DELETE` บน `storage.objects`

---

## ⚙️ การตั้งค่า GitHub Actions (Auto Deploy & Keep-Alive)

ไปที่ **Settings → Secrets and variables → Actions** ใน GitHub Repository และเพิ่ม **Repository secrets** จำนวน 2 รายการ:
* `VITE_SUPABASE_URL`
* `VITE_SUPABASE_ANON_KEY`

ระบบจะทำการ Build และ Deploy ขึ้น GitHub Pages อัตโนมัติทุกครั้งที่มีการ Push โค้ดไปยัง Branch `main` และรัน Keep-Alive Cron Job ทุกวัน
