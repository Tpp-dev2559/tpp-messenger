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
| `vehicle_id` | `UUID` | อ้างอิงรถส่วนกลาง `car_vehicles.id` ในระบบ `tpp-car` (nullable) |
| `car_booking_id` | `UUID` | อ้างอิงรายการจอง `car_bookings.id` ที่สร้าง/ซิงค์อัตโนมัติ (nullable) |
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
| `photo_url` | `TEXT` | URL รูปภาพหลักฐานการส่งงาน (POD) จาก Supabase Storage `pod-images` |
| `photo_edit_count` | `INT` | จำนวนครั้งที่ Messenger แก้ไขรูปหลักฐานหลังจบงาน (Default: `0`, แก้ไขได้สูงสุด `1` ครั้ง) |

### ตารางที่ 3: `locations` (ฐานข้อมูลสถานที่ประจำและพิกัดแผนที่ - Phase 2)
| Column | Type | Description |
| :--- | :--- | :--- |
| `id` | `UUID` (PK) | รหัสสถานที่ (Auto-generated) |
| `name` | `TEXT` | ชื่อสถานที่ประจำ (เช่น `TPP`, `ธ.กรุงเทพ`) |
| `lat` | `NUMERIC` / `DOUBLE PRECISION` | พิกัดละติจูด (Latitude) |
| `lng` | `NUMERIC` / `DOUBLE PRECISION` | พิกัดลองจิจูด (Longitude) |
| `created_at` | `TIMESTAMPTZ` | เวลาที่สร้างข้อมูล |

### ตารางที่ 4: `app_settings` (การตั้งค่าระบบและความปลอดภัย - Phase 3 & 4)
| Column | Type | Description |
| :--- | :--- | :--- |
| `key` | `TEXT` (PK) | ชื่อคีย์ตั้งค่า (`staff_pin`, `admin_pin`, `require_pod_photo`, `telegram_enabled`, `telegram_bot_token`, `telegram_chat_id`, `telegram_notify_new_trip`, `telegram_notify_stop_done`, `fuel_rate_per_km`, `messenger_list`) |
| `value` | `TEXT` | ค่าตั้งค่า (เช่น `'1111'`, `'9999'`, `'2.50'`, `'["แมสเซ็นเจอร์ 1", "แมสเซ็นเจอร์ 2"]'`) |
| `updated_at` | `TIMESTAMPTZ` | เวลาที่แก้ไขล่าสุด |

---

## 5. ฟังก์ชันการทำงานและหน้าจอ (Features & UI/UX)
ออกแบบให้สะอาด อ่านง่าย (Minimalist) รองรับทั้งหน้าจอมือถือและคอมพิวเตอร์ โดยมี **Home Portal แยกสิทธิ์ตามบทบาท (Role-Based Access + 4-Digit PIN)** และ **Date Picker** ด้านบนสำหรับเลือกดูข้อมูลตามวันที่:

### หน้าแรก: Role-Based Home Portal (Phase 3)
แสดงการ์ดหลัก 2 บทบาทสำหรับการใช้งานประจำวันแบบ 2 คอลัมน์สมดุล พร้อมปุ่มไอคอนฟันเฟืองมุมขวาบนสำหรับเข้าสู่โหมดผู้ดูแลระบบ:
1. **พนักงานวิ่งงาน (Messenger):** เข้าใช้งานทันทีโดยไม่ต้องใส่ PIN แสดงเฉพาะคิวงานวิ่งและปุ่ม "ส่งงาน / แนบหลักฐาน" (ซ่อนเมนูจัดการทั้งหมด)
2. **เจ้าหน้าที่ / ธุรการ (Staff):** ใส่ PIN 4 หลัก (`staff_pin` หรือ `admin_pin`) เปิดสิทธิ์แท็บ **Dashboard**, คิวงานวิ่ง (Operations), เพิ่มรอบวิ่ง, แทรกจุดแวะ, แก้ไข/ลบรอบวิ่ง (ที่ยังไม่เสร็จ), ตารางรายงานประจำวัน/รายเดือน และตั้งค่าระบบ (รายชื่อพนักงาน, อัตราค่าน้ำมัน และจัดการสถานที่)
3. **ผู้ดูแลระบบ (Admin — ปุ่มฟันเฟืองมุมขวาบน):** ใส่ PIN 4 หลัก (`admin_pin`) เปิดสิทธิ์เต็มทั้งหมด รวมถึงตั้งค่า PIN, กฎ POD, Telegram Bot และ Storage Cleanup
- จดจำสิทธิ์ที่ปลดล็อกไว้ใน `sessionStorage` และมีปุ่ม "เปลี่ยนโหมด / หน้าแรก" บน Header

### แท็บที่ 0: Dashboard ภาพรวม (Staff & Admin)
- แท็บเริ่มต้นเมื่อเข้าใช้งานด้วยสิทธิ์ **Staff** หรือ **Admin** พร้อมปุ่มสลับช่วงเวลา **"วันนี้ (Today)"** และ **"เดือนนี้ (This Month)"** (`YYYY-MM` แสดงผล `MM/YYYY`)
- **4 KPI Cards:** ความคืบหน้างาน (Stops Completed + Progress Bar), งานล่าช้า/เกินกำหนด (`SLA & Late Stops`), ระยะทางรวม & ค่าน้ำมันประมาณการ, และอัตราการแนบหลักฐาน (`POD Photo Rate`)
- **Live Operations & Exception Alerts:**
  - **จุดที่กำลังวิ่งอยู่ขณะนี้ (Live Active Stops):** แสดงจุดแวะปัจจุบันของแต่ละรอบวิ่งวันนี้ พร้อมปุ่มลัดไปยังแท็บ `"คิวงานวิ่ง"`
  - **รายการต้องติดตาม (SLA & Missing POD):** แจ้งเตือนจุดที่ส่งล่าช้า/เกินกำหนดเวลา (พร้อมจำนวนนาทีที่ช้า) และจุดที่เสร็จแล้วแต่ไม่มีรูปหลักฐาน
- **Analytical Breakdowns & Admin Card:**
  - กราฟแท่งแนวนอนสรุปสัดส่วนการใช้บริการแยกตาม **แผนก** (จำนวนจุด, ระยะทาง, ค่าน้ำมัน) และ **สถานที่ปลายทางยอดนิยม 5 อันดับ**
  - **Admin Quick Status Card (`admin` เท่านั้น):** แสดงสถานะ Telegram Bot, กฎ POD และปุ่มลัดไปหน้าตั้งค่า/ล้างรูปเก่า

### แท็บที่ 1: คิวงานวิ่ง / หน้าจอมือถือ (Messenger & Operations View)
- **หน้าจอมือถือสำหรับพนักงานวิ่งงาน (`MessengerMobileView`):**
  - **Smart Auto-Selection & แถบเลือกชื่อพนักงาน (`tpp_selected_messenger`):** ตรวจสอบจำนวนพนักงานที่มีสถานะ `active: true`:
    - หากมีพนักงานที่ปฏิบัติงานอยู่ **1 คน** ระบบจะกรองคิวงานเป็นของพนักงานคนนั้นอัตโนมัติ และ**ซ่อนแถบเลือกชื่อพนักงาน**เพื่อให้หน้าจอมือถือสะอาดที่สุด
    - หากมีพนักงานที่ปฏิบัติงานอยู่ **ตั้งแต่ 2 คนขึ้นไป** จะแสดงแถบปุ่มเลือกชื่อพนักงาน (`ทั้งหมด (All)` + รายชื่อ Active) โดยจดจำไว้ใน `localStorage` ของเครื่องนั้น ๆ
  - **Vertical Timeline Stepper (3 ระดับสถานะเรียงลำดับ `1 → 2 → 3 → 4`):** ป้องกันการกดข้ามลำดับจุดแวะด้วยเส้นเชื่อมลำดับด้านซ้าย:
    1. **เสร็จแล้ว (`completed`):** แสดงเป็นแถบสีเขียวกะทัดรัด กดแตะเพื่อขยายดูรายละเอียดเพิ่มเติมได้ พร้อมปุ่มด้านขวาที่กดได้ทันที (ไม่ซ้อนกับ Event การขยายแถว): ปุ่ม **"ดูรูป"** (เมื่อมี `photo_url`), ปุ่ม **"แก้ไขรูป (1/1)"** (เมื่อมีรูปและ `photo_edit_count === 0`), และป้าย **"แก้ไขแล้ว"** เมื่อใช้สิทธิ์แก้ไขครบแล้ว
    2. **จุดแวะปัจจุบัน (Active Next Stop - จุด `pending` แรกสุด):** การ์ดเด่นขอบสีน้ำเงินเข้ม ป้าย **"กำลังดำเนินการ / จุดถัดไป"** แสดงชื่อปลายทางตัวใหญ่, รายละเอียดงาน, แผนก, ต้นทาง, ระยะทาง, กำหนดเวลา (`HH:mm`), ปุ่ม **"📍 นำทาง (Google Maps)"**, และปุ่ม **"📸 กดส่งงาน / แนบหลักฐาน"**
    3. **จุดแวะถัดไป (Upcoming):** การ์ดสีเทาอ่อนจาง ป้าย **"รอคิวลำดับถัดไป"** ซ่อนปุ่มส่งงานเพื่อบังคับให้ทำตามลำดับ 1 → 2 → 3 → 4
  - **บันทึกคืนรถส่วนกลาง (`ReturnVehicleModal`):** สำหรับรอบวิ่งที่มีการผูกรถส่วนกลาง (`vehicle_id`/`car_booking_id`) แสดงปุ่ม **"บันทึกคืนรถ"** (ปิดปุ่มพร้อมคำแนะนำหากยังส่งงานไม่ครบทุกจุด, เปิดกดบันทึกคืนรถทันทีโดยไม่ต้องใส่ PIN เมื่อส่งครบแล้ว, หรือแสดงแถบยืนยัน `"คืนรถเรียบร้อยแล้ว"` พร้อมเลขไมล์และระดับน้ำมันเมื่อคืนแล้ว) โดยบันทึก `end_odometer`, `fuel_level`, `return_note` ลง `car_bookings` และอัปเดต `car_vehicles.current_odometer` อัตโนมัติ
- **หน้าจอคิวงานปฏิบัติการ (Staff & Admin Operations View):**
  - แสดงการ์ดแยกตามรอบวิ่ง เรียงตาม `departure_time` พร้อมแสดงชื่อพนักงาน, **ระยะทางรวมของรอบ (km)**, และ **Vertical Timeline Stepper (`1 → 2 → 3 → 4`)** ด้านซ้ายเชื่อมโยงจุดแวะทุกจุด
  - **Bird's-Eye Cards แยก 3 สถานะ (เปิดกางรายละเอียดครบทุกจุด):**
    1. **เสร็จแล้ว (`completed`):** การ์ดโทนเขียวอ่อน วงกลมสีเขียว แสดงแถบ `ส่งงานเรียบร้อยแล้ว (HH:mm)` และปุ่ม **"ดูรูปหลักฐาน"** (เมื่อมี `photo_url`)
    2. **จุดแวะปัจจุบัน (จุด `pending` แรกของรอบ):** การ์ดเด่นขอบสีน้ำเงินเข้ม วงกลมสีน้ำเงิน ป้าย **"กำลังดำเนินการ / จุดถัดไป"**
    3. **จุดแวะถัดไป (จุด `pending` ถัดไป):** การ์ดสีเทาอ่อน วงกลมสีเทา ป้าย **"รอคิวลำดับถัดไป"** (ซ่อนปุ่มกดส่งงานของ Messenger เพื่อป้องกันการกดส่งงานแทนโดยไม่ตั้งใจ และคงปุ่มแก้ไข/ลบตามสิทธิ์ไว้ครบถ้วน)
- **แก้ไข / จัดลำดับ / ลบรอบวิ่งและจุดแวะ (Staff/Admin):**
  - มีปุ่ม **"✨ จัดเรียงเส้นทางอัตโนมัติ"** ที่หัวการ์ดรอบวิ่ง (เมื่อมีจุดแวะ `pending` ตั้งแต่ 2 จุดขึ้นไป) เพื่อเรียงจุดแวะที่ยังรอส่งตามระยะทางใกล้สุด (Nearest-Neighbor ผ่าน OSRM / Haversine) โดยล็อกจุดที่เสร็จแล้วไว้ด้านบนและล็อกจุดกลับบริษัท (`TPP` / `กลับบริษัท`) ไว้ท้ายสุด พร้อมเชื่อมต้นทางและคำนวณระยะทางใหม่ทุกช่วง
  - มีปุ่มเลื่อนลำดับรายจุดแวะ (`↑` / `↓`) สำหรับจุดที่ยัง `pending` (ห้ามเลื่อนแซงจุดที่เสร็จแล้ว), ปุ่ม "แก้ไข", ปุ่ม "ลบ", และปุ่ม "+ แทรกจุดแวะ" พร้อมอัปเดต `stop_order`, `origin` และ `distance_km` บน Supabase ทันที

### แท็บที่ 2: ตารางรายงานประจำวัน / สรุปรายเดือน (Daily & Monthly Report - Staff/Admin)
- รองรับการกรองข้อมูล 3 รูปแบบ: **รายวัน (`DD/MM/YYYY`)**, **ช่วงวันที่ (`DD/MM/YYYY - DD/MM/YYYY`)**, และ **รายเดือน (`MM/YYYY`)**
- กรองเพิ่มเติมตาม **พนักงานส่งเอกสาร** และ **แผนกผู้ใช้บริการ** ได้
- แสดงตารางสรุปแยกตามพนักงาน (By Messenger) และแยกตามแผนก (By Department) พร้อมคำนวณ **ค่าน้ำมันประมาณการ (`฿XX.XX`)** ตามอัตรา `fuel_rate_per_km` ทั้งในส่วนหัวและท้ายตาราง
- มีปุ่ม **Export Excel (.csv)** (UTF-8 with BOM เปิดภาษาไทยใน Microsoft Excel ได้ทันที) และปุ่ม **พิมพ์ตาราง (`window.print()`)** พร้อมซ่อนปุ่มควบคุมตอนสั่งพิมพ์ (`no-print`)

### แท็บที่ 3: เพิ่มรอบวิ่ง (Create Trip Form - Staff/Admin)
- กรอกข้อมูลรอบวิ่ง: วันที่, เวลาออก (`24H`), เลือกชื่อพนักงานที่มีสถานะปฏิบัติงาน (`active: true` จาก `messenger_list`) หรือพิมพ์ชื่อเองได้ และเลือก **ใช้รถส่วนกลาง (`car_vehicles`)** เพื่อจองในระบบ `tpp-car` (`car_bookings`) อัตโนมัติพร้อมตรวจสอบช่วงเวลาซ้อน (`23P01`) (สำหรับหน้าแก้ไขรอบวิ่งจะยังคงแสดงชื่อพนักงาน/รถเดิมของรอบนั้นด้วยและซิงค์/ยกเลิกการจองอัตโนมัติ)
- เพิ่ม/ลบรายการจุดแวะ (Multi-stop) ได้ไม่จำกัด
- **Auto-chain & Route Optimization / Reordering:** เมื่อกรอก `จุดหมายปลายทาง` ของจุดที่ 1 ระบบจะดึงค่านั้นไปใส่เป็น `จุดเริ่มต้น` ของจุดที่ 2 ให้อัตโนมัติ พร้อมปุ่ม **"✨ จัดเรียงเส้นทางอัตโนมัติ"** (Nearest-Neighbor จากฐาน `"TPP"` โดยตรึงจุดกลับบริษัทไว้ท้ายสุด) และปุ่มเลื่อนขึ้น/ลง (`↑` / `↓`) ในแต่ละจุดแวะ เพื่อสลับลำดับและคำนวณระยะทาง OSRM (หรือ Haversine fallback) ใหม่ทันทีก่อนบันทึก
- **OSRM Auto Road Distance:** ช่องจุดเริ่มต้นและจุดหมายปลายทางแสดงรายการจากตาราง `locations` (พิมพ์เพิ่มเองได้) เมื่อทั้งสองฝั่งมีพิกัด `lat`/`lng` ระบบจะเรียก OSRM Public Routing API (`router.project-osrm.org`) เพื่อคำนวณระยะทางวิ่งบนถนนจริงเป็นกิโลเมตร (ทศนิยม 1 ตำแหน่ง) ใส่ใน `distance_km` ให้อัตโนมัติ (แก้ไขเองได้)

### แท็บที่ 4: ตั้งค่าระบบ (Settings & Locations - Scoped by Role)
- **สิทธิ์ Staff (เจ้าหน้าที่ / ธุรการ):** แสดงเฉพาะการ์ดปฏิบัติการ:
  - **รายชื่อพนักงานส่งเอกสาร (Master Messengers):** เพิ่ม/แก้ไขชื่อ/ลบ และเปิด-ปิดสถานะ **ปฏิบัติงาน (Active) / ปิดใช้งาน (Inactive)** ใน `app_settings.messenger_list` (`[{ name, active }]` รองรับข้อมูลเดิมแบบ string array) โดยเมื่อแก้ไขชื่อ ระบบจะอัปเดตประวัติ `trips.messenger_name` ทั้งหมดและซิงค์ `tpp_selected_messenger` ให้อัตโนมัติ ส่วนพนักงานที่ปิดใช้งานจะไม่แสดงในฟอร์มสร้างรอบวิ่งใหม่ แต่ยังเปลี่ยน/โอนพนักงานในรอบวิ่งเดิมผ่านหน้าแก้ไขรอบวิ่ง (`EditTripModal`) และดูประวัติในรายงานย้อนหลังได้ครบถ้วน
  - **อัตราคำนวณค่าน้ำมัน (Fuel Cost Rate):** กำหนดอัตรา `fuel_rate_per_km` (บาท/กม.) สำหรับคำนวณค่าน้ำมันประมาณการในรายงาน
  - **จัดการสถานที่ (Locations):** ดู เพิ่ม แก้ไข และลบรายชื่อสถานที่ประจำ (`name`, `lat`, `lng`) บน Supabase พร้อมแสดงคอลัมน์ **"ระยะห่างจาก TPP"** (OSRM Table API) เรียงลำดับจากใกล้ไปไกล และรองรับการดึงพิกัดและชื่อสถานที่จากลิงก์ Google Maps (ทั้งลิงก์สั้น/เต็ม พร้อมปุ่มลัดเปิด Google Maps) หรือกรอก Lat/Lng เอง
- **สิทธิ์ Admin (ผู้ดูแลระบบ):** แสดงครบทุกส่วนเพิ่มเติมจาก Staff:
  - จัดการ `staff_pin` และ `admin_pin` (ตัวเลข 4 หลัก)
  - เปิด/ปิดกฎบังคับถ่ายรูปหลักฐาน (`require_pod_photo`)
  - ตั้งค่า Telegram Bot (`telegram_enabled`, `telegram_bot_token`, `telegram_chat_id`, `telegram_notify_new_trip`, `telegram_notify_stop_done`) พร้อมปุ่มทดสอบส่งข้อความ
  - **จัดการพื้นที่เก็บรูป (Storage Cleanup):** ปุ่มลบรูปหลักฐาน POD ที่เสร็จสิ้นเกิน 90 วันออกจาก bucket `pod-images` และล้าง `photo_url` ใน `trip_stops`

---

## 6. แผนการพัฒนา (Implementation Roadmap)

### Phase 1: MVP (ทำทันที)
- [x] สร้างโปรเจกต์ Vite + React + Tailwind CSS v4 + Lucide React
- [x] ตั้งค่า `vite.config.js` (`base: '/tpp-messenger/'`)
- [x] เชื่อมต่อ Supabase (`src/supabaseClient.js`) ด้วย Project URL และ Publishable Key
- [x] พัฒนา 3 หน้าจอหลัก (Messenger View, Report Table, Create Trip Form)
- [x] สร้าง GitHub Actions Workflow (`.github/workflows/deploy.yml`) สำหรับ Deploy ขึ้น GitHub Pages
- [x] ทดสอบ Build (`npm run build`) และ Deploy ออนไลน์

### Phase 2 & 3: ส่วนเสริมและระบบจัดการเต็มรูปแบบ
- [x] **Proof of Delivery:** ให้แมสเซ็นเจอร์ถ่ายรูปสลิป/ใบรับเอกสารแนบในแต่ละจุดแวะ บีบอัดผ่าน Canvas และอัปโหลดขึ้น Supabase Storage (`pod-images`) พร้อม Lightbox ดูรูป
- [x] **Master Locations & OSRM Routing:** ตารางฐานข้อมูลสถานที่ประจำพร้อมพิกัด (`locations`: `name`, `lat`, `lng`), ส่วนจัดการสถานที่ในแท็บตั้งค่าระบบ (เพิ่ม/แก้ไข/ลบ ผ่าน Google Maps ลิงก์สั้น/เต็ม หรือกรอก Lat/Lng เอง และเรียงลำดับจาก TPP), และคำนวณระยะทางบนถนนจริงอัตโนมัติด้วย OSRM API
- [x] **Edit / Delete Trip & Stops:** แก้ไข/ลบรอบวิ่ง (`EditTripModal` พร้อมสลับลำดับจุดแวะ, เปลี่ยนสถานะ, อัปเดต OSRM), แก้ไข/ลบรายจุดแวะ (`EditStopModal` พร้อมเรียง `stop_order` ใหม่), และ `+ แทรกจุดแวะ` สำหรับ Staff และ Admin (ซ่อนตอนพิมพ์)
- [x] **Role-Based Home Portal & PIN Lock:** หน้าแรกแยกโหมด Messenger / Staff / Admin พร้อมแป้นพิมพ์ PIN 4 หลัก (`app_settings`) และ `sessionStorage`
- [x] **Telegram Bot Notifications & Admin Settings:** หน้าตั้งค่าระบบสำหรับ Admin และแจ้งเตือนเข้ากลุ่ม Telegram เมื่อเปิดรอบ แทรกงาน หรือส่งงานสำเร็จ/จบรอบ
- [x] **Export Excel (.csv) & Monthly/Range Reporting (Phase 4):** รายงานรายวัน/ช่วงวันที่/รายเดือน สรุปแยกตามพนักงานและแผนก คำนวณค่าน้ำมันประมาณการ และ Export `.csv` (UTF-8 BOM)
- [x] **Master Messengers & Fuel Rate (Phase 4):** จัดการรายชื่อพนักงานส่งเอกสารและอัตราค่าน้ำมันใน Admin Settings พร้อม Dropdown เลือกพนักงานในฟอร์มเพิ่ม/แก้ไขรอบวิ่ง
- [x] **Supabase Keep-Alive Cron (Phase 4):** GitHub Actions Workflow (`.github/workflows/keep-alive.yml`) ping Supabase ทุกวันเวลา 07:00 น. (UTC+7) ป้องกันโปรเจกต์ Free Tier ถูก Pause

---

## 7. โครงสร้างไฟล์โปรเจกต์ (Folder Structure)
```text
tpp-messenger/
├── .github/
│   └── workflows/
│       ├── deploy.yml              # Auto Deploy ขึ้น GitHub Pages
│       └── keep-alive.yml          # Cron Ping Supabase รายวัน (07:00 น. BKK)
├── src/
│   ├── components/
│   │   ├── AdminSettingsTab.jsx    # หน้าตั้งค่าระบบ, Telegram, Messengers, Fuel, Cleanup (Admin)
│   │   ├── DashboardView.jsx       # หน้า Dashboard สรุป KPI, งานสด, SLA และ Breakdown (Staff/Admin)
│   │   ├── DatePickerField.jsx     # ช่องเลือกวันที่แสดงผล DD/MM/YYYY (ค.ศ.)
│   │   ├── EditStopModal.jsx       # Modal แก้ไขข้อมูลจุดแวะรายจุด (Staff/Admin)
│   │   ├── EditTripModal.jsx       # Modal แก้ไขรอบวิ่งและสลับ/เพิ่ม/ลบจุดแวะ (Staff/Admin)
│   │   ├── HomePortal.jsx          # หน้าแรกเลือกบทบาท (Role Portal)
│   │   ├── LocationsTab.jsx        # หน้าจัดการสถานที่และพิกัด (Staff/Admin)
│   │   ├── MessengerMobileView.jsx # หน้าจอมือถือพนักงานวิ่งงาน (กรองชื่อ + Timeline 3 สถานะ)
│   │   ├── MessengerSelectField.jsx# Dropdown เลือกรายชื่อพนักงานส่งเอกสาร
│   │   ├── PhotoLightboxModal.jsx  # Modal แสดงรูปหลักฐานขนาดใหญ่
│   │   ├── PinKeypadModal.jsx      # แป้นพิมพ์รหัส PIN 4 หลัก
│   │   ├── PodUploadModal.jsx      # หน้าต่างถ่าย/บีบอัด/อัปโหลดรูป POD
│   │   ├── ReportTab.jsx           # รายงานรายวัน/ช่วงวันที่/รายเดือน, ค่าน้ำมัน, Export CSV
│   │   ├── ReturnVehicleModal.jsx  # หน้าต่างบันทึกคืนรถส่วนกลาง (เลขไมล์/น้ำมัน/หมายเหตุ)
│   │   └── TimeInput24.tsx         # ช่องกรอกเวลา 24 ชั่วโมง HH:mm (พิมพ์ตัวเลขอัตโนมัติ)
│   ├── utils/
│   │   ├── carBooking.js           # ซิงค์การจองรถส่วนกลางตาราง car_vehicles / car_bookings (tpp-car)
│   │   ├── dateTime.js             # ยูทิลิตี้จัดรูปแบบ DD/MM/YYYY และ HH:mm
│   │   ├── helpers.js              # ฟังก์ชัน OSRM, Google Maps URL, บีบอัดรูป, Telegram
│   │   └── routeOptimizer.js       # จัดเรียงเส้นทางอัตโนมัติ (OSRM/Haversine) และ rechain จุดแวะ
│   ├── App.jsx                     # คอนโทรลเลอร์หลัก, Role Routing และคิวงาน
│   ├── index.css                   # Tailwind CSS v4 (@import "tailwindcss";)
│   ├── main.jsx                    # Entry point
│   └── supabaseClient.js           # การเชื่อมต่อ Supabase
├── index.html
├── package.json
├── PROJECT_SPEC.md                 # ไฟล์สเปกโปรเจกต์นี้
└── vite.config.js                  # ตั้งค่า base path และ plugins
```

---

## 8. การตั้งค่าเชื่อมต่อ (Environment & Deployment)
- **Supabase Project URL:** `https://xbpqjlxtyfepjirythb.supabase.co`
- **Supabase Publishable Key:** `sb_publishable_...` *(ใส่ค่าจริงใน `src/supabaseClient.js`)*
- **GitHub Repository:** `tpp-messenger`
- **GitHub Pages Source:** ตั้งค่าใน Repo Settings -> Pages เป็น `GitHub Actions`
````[cite: 1, 2, 3, 4]