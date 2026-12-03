# Project Specification: TPP Messenger Tracking Web App

## 1. โจทย์และปัญหาที่ต้องการแก้ไข (Problem Statement)
ปัจจุบันการจัดการงานพนักงานส่งเอกสาร (Messenger) ภายในบริษัท ใช้การจดบันทึกและทำตารางรายงานประจำวันแบบ Manual (Excel/กระดาษ) ซึ่งมีข้อจำกัดดังนี้:
- **ติดตามสถานะไม่ได้แบบเรียลไทม์:** แผนกผู้ขอใช้บริการและธุรการไม่ทราบว่าแมสเซ็นเจอร์วิ่งถึงจุดไหนแล้ว หรือส่งเอกสารเสร็จหรือยัง
- **บันทึกเวลาและระยะทางซ้ำซ้อน:** ต้องรอแมสเซ็นเจอร์กลับมาแจ้งข้อมูลเพื่อกรอกลงตารางทีหลัง เสี่ยงต่อการตกหล่นหรือคลาดเคลื่อน
- **จัดการงานแบบหลายจุดแวะ (Multi-stop) ยุ่งยาก:** ใน 1 รอบวิ่งมีหลายจุดหมายต่อกัน (เช่น `TPP ---> ธ.กรุงเทพ ---> ไปรษณีย์ ---> ธ.ไทยพาณิชย์ ---> TPP`) การเรียงลำดับและรวมระยะทางต้องคำนวณเอง

---

## 2. เป้าหมายของระบบ (Objectives)
สร้าง **Mobile-First Web App** ขนาดเบา ไม่มีค่าใช้จ่ายรายเดือน สำหรับใช้งานภายในองค์กร เพื่อให้:
1. **ธุรการ/ผู้จัดคิว** สร้างรอบวิ่งและเพิ่มจุดแวะได้รวดเร็ว พร้อมดูและพิมพ์ตารางรายงานประจำวันในรูปแบบเดียวกับฟอร์มเดิมได้ทันที
2. **พนักงานแมสเซ็นเจอร์** เปิดดูคิวงานผ่านเบราว์เซอร์บนมือถือ (ไม่ต้องลงแอป) และกดอัปเดตสถานะจบงานได้ในคลิกเดียว พร้อมบันทึกเวลาเสร็จจริงอัตโนมัติ
3. **ข้อมูลถูกจัดเก็บออนไลน์แบบเรียลไทม์** ตรวจสอบย้อนหลังตามวันที่และสรุประยะทางรวม (km) ได้แม่นยำ

---

## 3. สถาปัตยกรรมและเทคโนโลยี (Tech Stack)
- **Frontend:** React (Vite) + Tailwind CSS v4 + Lucide React (Icons)
- **Database & API:** Supabase (PostgreSQL + Data API ผ่าน Publishable Key)
- **Hosting & CI/CD:** GitHub Pages + GitHub Actions (Auto Deploy เมื่อ Push ขึ้น branch `main`)
- **Development Environment:** Windows 11 + Antigravity IDE

---

## 4. โครงสร้างฐานข้อมูล (Database Schema - Supabase)
เชื่อมต่อกับโปรเจกต์ Supabase ชื่อ `tppmsg` (ปิด RLS ชั่วคราวสำหรับ Phase 1 เพื่อให้ใช้งานภายในได้ทันที)

### ตารางที่ 1: `trips` (หัวตารางรอบวิ่ง)
| Column | Type | Description |
| :--- | :--- | :--- |
| `id` | `UUID` (PK) | รหัสรอบวิ่ง (Auto-generated) |
| `trip_date` | `DATE` | วันที่วิ่งงาน (Default: วันปัจจุบัน) |
| `departure_time` | `TIME` | เวลาออกจากบริษัท (เช่น `08:30`) |
| `messenger_name` | `TEXT` | ชื่อพนักงานแมสเซ็นเจอร์ |
| `status` | `TEXT` | สถานะรอบวิ่ง (`pending`, `in_progress`, `completed`) |
| `created_at` | `TIMESTAMPTZ` | เวลาที่สร้างข้อมูล |

### ตารางที่ 2: `trip_stops` (รายการจุดแวะในแต่ละรอบ)
| Column | Type | Description |
| :--- | :--- | :--- |
| `id` | `UUID` (PK) | รหัสจุดแวะ (Auto-generated) |
| `trip_id` | `UUID` (FK) | อ้างอิง `trips.id` (`ON DELETE CASCADE`) |
| `stop_order` | `INT` | ลำดับจุดแวะ (1, 2, 3, ...) |
| `department` | `TEXT` | แผนกผู้ขอใช้บริการ (เช่น `บัญชีและการเงิน`) |
| `task_detail` | `TEXT` | รายละเอียดงาน (เช่น `ฝาก - ถอน BBL (6 รายการ)`) |
| `origin` | `TEXT` | จุดเริ่มต้น (เช่น `TPP`) |
| `destination` | `TEXT` | จุดหมายปลายทาง (เช่น `ธ.กรุงเทพ`) |
| `distance_km` | `NUMERIC(6,2)` | ระยะทางช่วงนี้ (กิโลเมตร) |
| `due_time` | `TIME` | กำหนดเวลาเสร็จ (เช่น `09:00`) |
| `completed_at` | `TIMESTAMPTZ` | เวลาที่กดจบงานจริง (บันทึกอัตโนมัติ) |
| `status` | `TEXT` | สถานะจุดแวะ (`pending`, `completed`) |

---

## 5. ฟังก์ชันการทำงานและหน้าจอ (Features & UI/UX)
ออกแบบให้สะอาด อ่านง่าย (Minimalist) รองรับทั้งหน้าจอมือถือและคอมพิวเตอร์ โดยมี **Date Picker** ด้านบนสำหรับเลือกดูข้อมูลตามวันที่ และแบ่งเป็น 3 แท็บหลัก:

### แท็บที่ 1: หน้าจอมือถือ (Messenger View)
- แสดงการ์ดแยกตามรอบวิ่ง เรียงตาม `departure_time` พร้อมแสดงชื่อพนักงานและ **ระยะทางรวมของรอบ (km)**
- แสดงรายการจุดแวะเรียงตาม `stop_order` (ลำดับที่, แผนก, รายละเอียดงาน, เส้นทาง `ต้นทาง ➔ ปลายทาง`, ระยะทาง, กำหนดเสร็จ)
- **ปุ่มกดส่งงาน / เสร็จแล้ว:** กดเพื่อสลับสถานะระหว่าง `pending` และ `completed` พร้อมบันทึกเวลาปัจจุบันลงใน `completed_at` อัตโนมัติ

### แท็บที่ 2: ตารางรายงานประจำวัน (Daily Report Table)
- แสดงข้อมูลในรูปแบบตารางเหมือนแบบฟอร์มเดิมของบริษัท:
  `วันที่ | เวลาออก | แผนกผู้ขอใช้บริการ | รายละเอียดงาน | สถานที่ (ต้นทาง ---> ปลายทาง) | ระยะทาง (km) | กำหนดเสร็จ | สถานะ / เวลาจริง`
- แสดงวันที่และเวลาออกเฉพาะแถวแรกของแต่ละรอบวิ่งเพื่อความสะอาดตา
- มีปุ่ม **พิมพ์ตาราง (`window.print()`)** พร้อมซ่อน Header/ปุ่มควบคุมตอนสั่งพิมพ์ (`print:hidden`)

### แท็บที่ 3: เพิ่มรอบวิ่ง (Create Trip Form)
- กรอกข้อมูลรอบวิ่ง: เวลาออก, ชื่อพนักงานวิ่งงาน
- เพิ่ม/ลบรายการจุดแวะ (Multi-stop) ได้ไม่จำกัด
- **Auto-chain Route:** เมื่อกรอก `จุดหมายปลายทาง` ของจุดที่ 1 ระบบจะดึงค่านั้นไปใส่เป็น `จุดเริ่มต้น` ของจุดที่ 2 ให้อัตโนมัติ เพื่อลดการพิมพ์ซ้ำ

---

## 6. แผนการพัฒนา (Implementation Roadmap)

### Phase 1: MVP (ทำทันที)
- [ ] สร้างโปรเจกต์ Vite + React + Tailwind CSS v4 + Lucide React
- [ ] ตั้งค่า `vite.config.js` (`base: '/tpp-messenger/'`)
- [ ] เชื่อมต่อ Supabase (`src/supabaseClient.js`) ด้วย Project URL และ Publishable Key
- [ ] พัฒนา 3 หน้าจอหลัก (Messenger View, Report Table, Create Trip Form)
- [ ] สร้าง GitHub Actions Workflow (`.github/workflows/deploy.yml`) สำหรับ Deploy ขึ้น GitHub Pages
- [ ] ทดสอบ Build (`npm run build`) และ Deploy ออนไลน์

### Phase 2: ส่วนเสริมในอนาคต (Future Enhancements)
- [ ] **Proof of Delivery:** ให้แมสเซ็นเจอร์ถ่ายรูปสลิป/ใบรับเอกสารแนบในแต่ละจุดแวะ (ใช้ Supabase Storage)
- [ ] **Master Locations:** ตารางฐานข้อมูลสถานที่ประจำและระยะทางมาตรฐาน เพื่อเลือกจาก Dropdown ได้เลยไม่ต้องพิมพ์ใหม่
- [ ] **Edit / Delete Trip:** แก้ไขหรือลบรอบวิ่งและจุดแวะที่มีอยู่แล้วได้
- [ ] **Export Excel (.xlsx / .csv):** ส่งออกรายงานประจำวันหรือรายเดือนเพื่อใช้เบิกค่าน้ำมัน
- [ ] **Notification:** แจ้งเตือนเข้ากลุ่ม Telegram เมื่อมีการสร้างรอบวิ่งใหม่หรือส่งงานเสร็จสิ้น

---

## 7. โครงสร้างไฟล์โปรเจกต์ (Folder Structure)
```text
tpp-messenger/
├── .github/
│   └── workflows/
│       └── deploy.yml        # Auto Deploy ขึ้น GitHub Pages
├── src/
│   ├── App.jsx               # หน้าจอหลักและ Logic ทั้ง 3 แท็บ
│   ├── index.css             # Tailwind CSS v4 (@import "tailwindcss";)
│   ├── main.jsx              # Entry point
│   └── supabaseClient.js     # การเชื่อมต่อ Supabase
├── index.html
├── package.json
├── PROJECT_SPEC.md           # ไฟล์สเปกโปรเจกต์นี้
└── vite.config.js            # ตั้งค่า base path และ plugins
```

---

## 8. การตั้งค่าเชื่อมต่อ (Environment & Deployment)
- **Supabase Project URL:** `https://xbpqjlxtyfepjirythb.supabase.co`
- **Supabase Publishable Key:** `sb_publishable_...` *(ใส่ค่าจริงใน `src/supabaseClient.js`)*
- **GitHub Repository:** `tpp-messenger`
- **GitHub Pages Source:** ตั้งค่าใน Repo Settings -> Pages เป็น `GitHub Actions`
````[cite: 1, 2, 3, 4]