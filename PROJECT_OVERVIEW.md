# توثيق المشروع الشامل — نظام إدارة العيادة (Clinic Management System)

> تم إعداد هذا المستند استنادًا إلى التحليل المباشر للكود المصدري الفعلي للمشروع في حالته الراهنة فقط، دون افتراضات أو تعديل على أي ملف برمجي.

---

## 1. نظرة عامة

### فكرة المشروع
**نظام إدارة العيادة (نظام عيادة الحياة)** هو تطبيق ويب متكامل (Full-Stack) لإدارة مركز طبي متعدد التخصصات، يغطي رحلة المريض الكاملة داخل العيادة بدءًا من تسجيله في الاستقبال وحتى إتمام الكشف الطبي وصرف الدواء أو تنفيذ فحوصات الأشعة:

`الاستقبال (Reception) → قائمة الانتظار حسب التخصص (Specialty Queue) → الطبيب (Doctor) → التشخيص / الروشتة / طلب الأشعة → الصيدلية / مركز الأشعة → مكتمل (Completed)`

بالإضافة إلى لوحة تحكم إدارية (Admin Console) لإدارة الأطباء والتخصصات والمستخدمين وعرض التحليلات الإحصائية المبنية على MongoDB Aggregation Pipelines.

### المستخدمون المستهدفون
النظام موجه لطاقم العمل الداخلي فقط (Staff-only system) عبر 5 أدوار محددة في `backend/models/User.js`:
1. **مدير النظام (`ADMIN`)**: إدارة الأطباء والتخصصات وحسابات الموظفين ومراقبة المؤشرات والتحليلات.
2. **موظف الاستقبال (`RECEPTIONIST`)**: تسجيل المرضى الجدد، تعديل بياناتهم، تسجيل الزيارات، إدارة قائمة الانتظار (نداء، تعليم كعاجل، إلغاء).
3. **الطبيب (`DOCTOR`)**: استعراض قائمة انتظاره الخاصة، بدء الكشف، تسجيل التشخيص والعلاج، كتابة الروشتة الدوائية، وطلب فحوصات الأشعة ومتابعة نتائجها.
4. **الصيدلي (`PHARMACIST`)**: البحث عن المرضى، استعراض الروشتات المعلقة أو المصروفة جزئيًا، وصرف الأدوية كليًا أو جزئيًا.
5. **فني/مركز الأشعة (`RADIOLOGY`)**: استقبال طلبات الأشعة، قبولها، بدء الفحص، وإدخال التقرير/النتيجة النهائية.

> **ملاحظة محورية:** المرضى لا يملكون حسابات مستخدمين أو تسجيل دخول أو كلمات مرور؛ يتم تمثيلهم كسجلات بيانات فقط في `Patient` collection مرتبطة بزياراتهم (`Visit`).

### الغرض
أتمتة العمليات اليومية في مركز طبي متعدد التخصصات، وفصل الصلاحيات إداريًا وإكلينيكيًا عبر واجهات عربية (RTL)، مع تتبع حالة كل زيارة وروشتة وطلب أشعة وتسجيل العمليات الحساسة في سجل تدقيق (`AuditLog`).

---

## 2. التقنيات المستخدمة

المشروع مقسم إلى مشروعين مستقلين تمامًا: `backend/` و`frontend/`، ولكل منهما ملف `package.json` خاص به.

### الواجهة الخلفية (`backend/package.json`)
- **بيئة التشغيل واللغة:** Node.js (ESM عبر `"type": "module"`) — تم التحقق من وجود Node.js `v22.19.0` في بيئة العمل.
- **الإطار الرئيسي:** `express` (`^4.19.2`) — لبناء RESTful API والـ Middlewares.
- **قاعدة البيانات وODM:** MongoDB مع `mongoose` (`^8.5.3`) — لتعريف الـ Schemas والعلاقات والـ Indexes والـ Aggregation Pipelines.

| المكتبة | الإصدار (`backend/package.json`) | الغرض من الاستخدام في الكود |
|---|---|---|
| `express` | `^4.19.2` | بناء الخادم وتوجيه المسارات (Routing) والـ Middlewares |
| `mongoose` | `^8.5.3` | الاتصال بـ MongoDB، نمذجة البيانات، التحقق (Validation)، والـ Aggregations |
| `bcryptjs` | `^2.4.3` | تشفير كلمات المرور (`bcrypt.hash` بمعامل cost = 12) والتحقق منها (`bcrypt.compare`) |
| `jsonwebtoken` | `^9.0.2` | إصدار والتحقق من رموز المصادقة JWT (بصلاحية `8h`) |
| `dotenv` | `^16.4.5` | تحميل متغيرات البيئة من `.env` عبر `import 'dotenv/config'` |
| `cors` | `^2.8.5` | التحكم في النطاقات المسموح لها بالاتصال عبر `FRONTEND_URL` |
| `helmet` | `^7.1.0` | إضافة ترويسات أمان HTTP |
| `express-rate-limit` | `^7.4.0` | تحديد معدل الطلبات (600 طلب/15 دقيقة على `/api`، و20 طلب/15 دقيقة على `/api/v1/auth`) |
| `express-mongo-sanitize` | `^2.2.0` | تنقية المدخلات من مفاتيح `$` و`.` للوقاية من NoSQL Injection |
| `morgan` | `^1.10.0` | تسجيل طلبات HTTP (`dev` في التطوير و`combined` في الإنتاج) |

### الواجهة الأمامية (`frontend/package.json`)
- **اللغة:** JavaScript (JSX / ESM) — لا يستخدم TypeScript (يعتمد على `frontend/jsconfig.json`).
- **إطار العمل:** `next` (`^14.2.35` — App Router) و`react` (`^18`) و`react-dom` (`^18`).
- **مكتبة الرسوم البيانية:** `recharts` (`^3.10.1`) — لعرض الرسوم البيانية (LineChart, BarChart, PieChart) في `frontend/src/app/admin/analytics/page.jsx`.
- **التنسيق:** CSS مخصص بالكامل في `frontend/src/app/globals.css` مع inline styles داخل الصفحات، دون مكتبات UI خارجية (مثل Tailwind أو MUI).
- **الخطوط:** خط `Cairo` من Google Fonts محمّل عبر `@import url(...)` في `frontend/src/app/globals.css`.

---

## 3. بنية المشروع

```text
clinic-management-system/
├── .gitignore
├── README.md
├── admin.png / doctor.png / login.png / reception.png / clinic-management-system-cover.png
├── backend/
│   ├── .env.example                 # نموذج متغيرات البيئة للـ Backend
│   ├── .gitignore
│   ├── package.json                 # اعتماديات وسكربتات Node/Express
│   ├── server.js                    # نقطة الدخول، إعداد Express، الأمان، المسارات، Graceful Shutdown
│   ├── config/
│   │   └── database.js              # اتصال Mongoose وحالة الجاهزية databaseReadyState
│   ├── controllers/                 # منطق العمل ومعالجة الطلبات لكل مورد
│   │   ├── adminController.js       # لوحة الإدارة، التحليلات، وإدارة الأطباء
│   │   ├── authController.js        # تسجيل الدخول وبيانات المستخدم الحالي (/me)
│   │   ├── patientController.js     # إدارة المرضى والسجل الطبي الكامل
│   │   ├── prescriptionController.js# عرض الروشتات وصرف الأدوية
│   │   ├── radiologyController.js   # إدارة طلبات ونتائج الأشعة
│   │   ├── specialtyController.js   # إدارة التخصصات الطبية
│   │   ├── userController.js        # إدارة حسابات الموظفين
│   │   └── visitController.js       # الزيارات، قائمة الانتظار، الكشف الطبي، وملخص لوحات التحكم
│   ├── middleware/
│   │   ├── auth.js                  # authenticate (JWT + فحص active من DB) و authorize (RBAC)
│   │   ├── errorHandler.js          # معالج الأخطاء المركزي (Validation, CastError, 11000, JSON)
│   │   ├── notFound.js              # إرجاع 404 للمسارات غير المعرفة
│   │   └── validateObjectId.js      # التحقق من صحة ObjectId في params قبل الوصول للـ Controller
│   ├── models/                      # نماذج Mongoose
│   │   ├── AuditLog.js
│   │   ├── Patient.js
│   │   ├── Prescription.js
│   │   ├── RadiologyRequest.js
│   │   ├── Specialty.js
│   │   ├── User.js
│   │   └── Visit.js
│   ├── routes/                      # تعريفات Express Routers وربط الصلاحيات
│   │   ├── admin.js
│   │   ├── auth.js
│   │   ├── dashboard.js             # Alias على visitController.dashboard
│   │   ├── patients.js
│   │   ├── pharmacy.js              # Alias على prescriptionController
│   │   ├── prescriptions.js
│   │   ├── queue.js                 # Alias على visitController queue actions
│   │   ├── radiology.js
│   │   ├── specialties.js
│   │   ├── users.js                 # Legacy alias لـ /admin/users
│   │   └── visits.js
│   ├── seed/
│   │   ├── createUser.js            # أداة CLI لإضافة/تحديث مستخدم واحد
│   │   └── seed.js                  # تعبئة البيانات التجريبية (التخصصات، الأطباء، الموظفين)
│   └── utils/
│       ├── apiError.js              # كلاس ApiError مخصص برمز الحالة HTTP
│       ├── asyncHandler.js          # تغليف الدوال غير المتزامنة لتمرير الأخطاء إلى errorHandler
│       ├── audit.js                 # دالة audit() لكتابة سجل في AuditLog
│       ├── dateRange.js             # تحويل range/from/to إلى { start, end }
│       ├── regex.js                 # safeSearchRegex() لتأمين البحث النصي ضد ReDoS/injection
│       ├── sanitize.js              # publicPatient / publicUser / publicSpecialty لإخفاء الحقول الحساسة
│       └── serial.js                # نموذج Counter وتوليد الرقم الطبي المتسلسل CL-000001
└── frontend/
    ├── .env.example                 # نموذج متغير NEXT_PUBLIC_API_URL
    ├── eslint.config.mjs            # إعداد ESLint (غير مكتمل في package.json)
    ├── jsconfig.json                # اختصار المسار @/* -> ./src/*
    ├── next.config.mjs              # إعداد Next.js الافتراضي الفارغ
    ├── package.json                 # اعتماديات وسكربتات Next.js
    ├── public/                      # ملفات SVG الافتراضية لـ Next.js
    └── src/
        ├── lib/
        │   └── api.js               # عميل Fetch مركزي، إدارة localStorage للتوكن والمستخدم، requireRole
        └── app/
            ├── globals.css          # التنسيقات العامة واتجاه RTL وخط Cairo
            ├── layout.js            # RootLayout (<html lang="ar" dir="rtl">) مع Navbar
            ├── page.js              # الصفحة الرئيسية (ترحيب ورابط دخول الموظفين)
            ├── components/
            │   └── Navbar.jsx       # شريط التنقل العلوي المعتمد على الدور من localStorage
            ├── login/page.jsx       # صفحة تسجيل الدخول
            ├── reception/page.jsx   # واجهة الاستقبال
            ├── doctor/page.jsx      # واجهة الطبيب
            ├── pharmacy/page.jsx    # واجهة الصيدلية
            ├── radiology/page.jsx   # واجهة الأشعة
            └── admin/
                ├── components/AdminNav.jsx
                ├── dashboard/page.jsx
                ├── doctors/page.jsx
                ├── specialties/page.jsx
                ├── users/page.jsx
                └── analytics/page.jsx
```

---

## 4. المعمارية (Architecture)

### النمط المعماري المتبع
- يتبع الـ Backend نمط **Modular Layered / MVC-like Express Architecture** مكونًا من:
  - **Routing Layer (`backend/routes/`)**: تعريف المسارات، تطبيق `authenticate` و`authorize` و`validateObjectId`.
  - **Controller Layer (`backend/controllers/`)**: يحتوي على منطق التحقق من المدخلات ومنطق العمل والاستعلامات والتدقيق مباشرة.
  - **Model Layer (`backend/models/`)**: Mongoose Schemas وIndexes وHooks (`pre('save')`) وMethods (`comparePassword`).
  - **Middleware & Utilities (`backend/middleware/`, `backend/utils/`)**: معالجة الأخطاء، الأمان، التطهير، والترقيم المتسلسل.
- **ملاحظة مهمة:** لا توجد طبقات `Services` أو `Repositories` منفصلة؛ تستدعي الـ Controllers نماذج Mongoose (`User`, `Visit`, `Patient`, ...) مباشرة.

### تدفق البيانات (Data Flow)
```text
Browser (Next.js Client Component)
  └─> frontend/src/lib/api.js (fetch + Bearer JWT from localStorage)
        └─> backend/server.js (helmet, cors, json 100kb, mongoSanitize, rateLimit)
              └─> backend/routes/*.js (authenticate -> authorize -> validateObjectId)
                    └─> backend/controllers/*.js (business rules + Mongoose queries + audit())
                          └─> MongoDB Atlas / MongoDB
                    <── JSON { success: true, data: ... } OR errorHandler { success: false, error: ... }
```

### إدارة الحالة (State Management) في الواجهة الأمامية
- **جميع صفحات التطبيق تقريبًا Client Components (`'use client'`)** (باستثناء `frontend/src/app/page.js` الذي لا يحتوي على تفاعل client-side).
- لا توجد مكتبة لإدارة الحالة العالمية (مثل Redux أو Zustand أو React Context).
- تعتمد حالة المصادقة على `localStorage` عبر مفاتيح `clinicToken` و`clinicUser` في `frontend/src/lib/api.js`، ويقرأها `Navbar.jsx` عند تغيّر `pathname`، وتتحقق منها كل صفحة عبر `requireRole(...)` داخل `useEffect`.
- تعتمد حالة البيانات داخل كل شاشة على `React.useState` و`useCallback` و`useEffect` مع إعادة الجلب الصريح من الـ API بعد كل عملية تعديل.

---

## 5. قاعدة البيانات

تعتمد قاعدة البيانات على **MongoDB** عبر **Mongoose** وتضم 8 Collections فعلية (7 نماذج في `backend/models/` + نموذج `Counter` الداخلي في `backend/utils/serial.js`).

### مخطط العلاقات (Mermaid ER Diagram)

```mermaid
erDiagram
    SPECIALTIES ||--o{ USERS : "assigned_to (doctor)"
    SPECIALTIES ||--o{ VISITS : "categorizes"
    SPECIALTIES ||--o{ RADIOLOGY_REQUESTS : "requested_under"
    PATIENTS ||--o{ VISITS : "has"
    PATIENTS ||--o{ PRESCRIPTIONS : "receives"
    PATIENTS ||--o{ RADIOLOGY_REQUESTS : "undergoes"
    USERS ||--o{ VISITS : "assigned_doctor"
    USERS ||--o{ PRESCRIPTIONS : "prescribed_by"
    USERS ||--o{ RADIOLOGY_REQUESTS : "requested_by_doctor"
    USERS ||--o{ RADIOLOGY_REQUESTS : "accepted_by_radiology"
    USERS ||--o{ AUDIT_LOGS : "performed_by"
    VISITS ||--o| PRESCRIPTIONS : "produces"
    VISITS ||--o{ RADIOLOGY_REQUESTS : "triggers"

    USERS {
        ObjectId _id PK
        string name
        string email UK
        string password
        string role
        ObjectId specialty FK
        boolean active
        date createdAt
        date updatedAt
    }

    SPECIALTIES {
        ObjectId _id PK
        string name UK
        string code UK
        string description
        boolean active
        date createdAt
        date updatedAt
    }

    PATIENTS {
        ObjectId _id PK
        string serialNumber UK
        string fullName
        date dateOfBirth
        number age
        string gender
        string phone
        string address
        object emergencyContact
        string medicalNotes
        boolean active
        date createdAt
        date updatedAt
    }

    VISITS {
        ObjectId _id PK
        ObjectId patient FK
        ObjectId specialty FK
        ObjectId doctor FK
        date visitDate
        number queueNumber
        boolean priority
        string receptionistNotes
        string status
        date calledAt
        date consultationStartedAt
        date doctorCompletedAt
        date pharmacyCompletedAt
        date completedAt
        date cancelledAt
        string cancelReason
        date createdAt
        date updatedAt
    }

    PRESCRIPTIONS {
        ObjectId _id PK
        ObjectId visit FK
        ObjectId patient FK
        ObjectId doctor FK
        string diagnosis
        string treatment
        string medicalNotes
        date nextVisitDate
        array items
        string status
        string pharmacyNotes
        date dispensedAt
        date createdAt
        date updatedAt
    }

    RADIOLOGY_REQUESTS {
        ObjectId _id PK
        ObjectId patient FK
        ObjectId visit FK
        ObjectId doctor FK
        ObjectId specialty FK
        ObjectId acceptedBy FK
        string examType
        string bodyPart
        string reason
        string clinicalNotes
        boolean priority
        string status
        string result
        date requestedAt
        date acceptedAt
        date startedAt
        date completedAt
        date cancelledAt
        date createdAt
        date updatedAt
    }

    AUDIT_LOGS {
        ObjectId _id PK
        ObjectId user FK
        string action
        string entity
        string entityId
        mixed metadata
        date createdAt
    }

    COUNTERS {
        string _id PK
        number sequence
    }
```

### تفاصيل الـ Collections

#### 1) `User` (`backend/models/User.js`)
يمثل جميع حسابات الموظفين والأطباء (لا يوجد Collection منفصل للأطباء).
- **الحقول:**
  - `_id`: `ObjectId` (PK)
  - `name`: `String`, required, trim, maxlength `120`
  - `email`: `String`, required, unique, lowercase, trim, `index: true`
  - `password`: `String`, required, minlength `8`, `select: false` (يُشفر عبر `pre('save')` بـ `bcrypt.hash(..., 12)`)
  - `role`: `String`, enum `['ADMIN', 'RECEPTIONIST', 'DOCTOR', 'PHARMACIST', 'RADIOLOGY']`, required, `index: true`
  - `specialty`: `ObjectId` ref `'Specialty'`, `index: true`, مطلوب فقط عندما `role === 'DOCTOR'` (عبر custom validator)
  - `active`: `Boolean`, default `true`, `index: true`
  - `createdAt`, `updatedAt`: `Date` (`timestamps: true`)
- **Indexes:** `{ email: 1 }` (unique), `{ role: 1 }`, `{ specialty: 1 }`, `{ active: 1 }`, ومؤشر مركب `{ role: 1, specialty: 1, active: 1 }`.

#### 2) `Specialty` (`backend/models/Specialty.js`)
- **الحقول:**
  - `_id`: `ObjectId` (PK)
  - `name`: `String`, required, unique, trim, maxlength `120`
  - `code`: `String`, required, unique, uppercase, trim, maxlength `20`
  - `description`: `String`, maxlength `500`
  - `active`: `Boolean`, default `true`, `index: true`
  - `createdAt`, `updatedAt`: `Date` (`timestamps: true`)
- **Indexes:** `name` (unique), `code` (unique), `active`.

#### 3) `Patient` (`backend/models/Patient.js`)
- **الحقول:**
  - `_id`: `ObjectId` (PK)
  - `serialNumber`: `String`, required, unique, `index: true` (يُولّد بصيغة `CL-000001`)
  - `fullName`: `String`, required, trim, maxlength `120`, `index: true`
  - `dateOfBirth`: `Date`
  - `age`: `Number`, min `0`, max `130`
  - `gender`: `String`, enum `['MALE', 'FEMALE', 'OTHER']`
  - `phone`: `String`, required, trim, `index: true`
  - `address`: `String`, trim, maxlength `300`
  - `emergencyContact`: Sub-object `{ name: String, phone: String, relationship: String }`
  - `medicalNotes`: `String`, maxlength `2000`
  - `active`: `Boolean`, default `true`, `index: true`
  - `createdAt`, `updatedAt`: `Date` (`timestamps: true`)
- **Indexes:** `serialNumber` (unique), `fullName`, `phone`, `active`, ومؤشر نصي `{ fullName: 'text', phone: 'text', serialNumber: 'text' }`.

#### 4) `Visit` (`backend/models/Visit.js`)
يمثل الزيارة الطبية وإدخال قائمة الانتظار في آنٍ واحد.
- **الحقول:**
  - `_id`: `ObjectId` (PK)
  - `patient`: `ObjectId` ref `'Patient'`, required, `index: true`
  - `specialty`: `ObjectId` ref `'Specialty'`, required, `index: true`
  - `doctor`: `ObjectId` ref `'User'`, `index: true`
  - `visitDate`: `Date`, default `Date.now`, `index: true`
  - `queueNumber`: `Number`, required
  - `priority`: `Boolean`, default `false`, `index: true`
  - `receptionistNotes`: `String`, maxlength `2000`
  - `status`: `String`, enum `['WAITING', 'CALLED', 'IN_CONSULTATION', 'DOCTOR_COMPLETED', 'PHARMACY_PENDING', 'PHARMACY_COMPLETED', 'COMPLETED', 'CANCELLED']`, default `'WAITING'`, `index: true`
  - `calledAt`, `consultationStartedAt`, `doctorCompletedAt`, `pharmacyCompletedAt`, `completedAt`, `cancelledAt`: `Date`
  - `cancelReason`: `String`, maxlength `300`
  - `createdAt`, `updatedAt`: `Date` (`timestamps: true`)
- **Indexes:** `{ visitDate: 1, specialty: 1, status: 1, priority: -1, queueNumber: 1 }`, `{ doctor: 1, status: 1 }`, `{ patient: 1, status: 1 }`, `{ patient: 1, visitDate: -1 }`, بالإضافة لفهارس الحقول المفردة.

#### 5) `Prescription` (`backend/models/Prescription.js`)
- **الحقول:**
  - `_id`: `ObjectId` (PK)
  - `visit`: `ObjectId` ref `'Visit'`, required, **unique**, `index: true` (روشتة واحدة لكل زيارة كحد أقصى)
  - `patient`: `ObjectId` ref `'Patient'`, required, `index: true`
  - `doctor`: `ObjectId` ref `'User'`, required
  - `diagnosis`: `String`, required, maxlength `3000`
  - `treatment`: `String`, maxlength `3000`
  - `medicalNotes`: `String`, maxlength `3000`
  - `nextVisitDate`: `Date`
  - `items`: مصفوفة Subdocuments (`itemSchema` مع `_id: true`) تحتوي على:
    - `medication` (String, required, trim, maxlength `160`)
    - `dosage` (String, required, maxlength `120`)
    - `frequency` (String, required, maxlength `120`)
    - `duration` (String, required, maxlength `120`)
    - `quantity` (String, maxlength `60`)
    - `instructions` (String, maxlength `500`)
    - `dispensed` (Boolean, default `false`)
    - `dispensedAt` (Date)
    - *(يُشترط وجود عنصر واحد على الأقل عبر validator)*
  - `status`: `String`, enum `['PENDING', 'PARTIALLY_DISPENSED', 'COMPLETED']`, default `'PENDING'`, `index: true`
  - `pharmacyNotes`: `String`, maxlength `1000`
  - `dispensedAt`: `Date`
  - `createdAt`, `updatedAt`: `Date` (`timestamps: true`)
- **Indexes:** `visit` (unique), `patient`, `status`, `{ status: 1, createdAt: 1 }`.

#### 6) `RadiologyRequest` (`backend/models/RadiologyRequest.js`)
- **الحقول:**
  - `_id`: `ObjectId` (PK)
  - `patient`: `ObjectId` ref `'Patient'`, required, `index: true`
  - `visit`: `ObjectId` ref `'Visit'`, required, `index: true`
  - `doctor`: `ObjectId` ref `'User'`, required, `index: true`
  - `specialty`: `ObjectId` ref `'Specialty'`, required, `index: true`
  - `examType`: `String`, required, trim, maxlength `60`
  - `bodyPart`: `String`, required, trim, maxlength `120`
  - `reason`: `String`, required, maxlength `1000`
  - `clinicalNotes`: `String`, maxlength `1000`
  - `priority`: `Boolean`, default `false`
  - `status`: `String`, enum `['REQUESTED', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']`, default `'REQUESTED'`, `index: true`
  - `result`: `String`, maxlength `4000`
  - `acceptedBy`: `ObjectId` ref `'User'`
  - `requestedAt` (default `Date.now`, `index: true`), `acceptedAt`, `startedAt`, `completedAt`, `cancelledAt`: `Date`
  - `createdAt`, `updatedAt`: `Date` (`timestamps: true`)
- **Indexes:** `{ status: 1, requestedAt: 1 }`, `{ doctor: 1, status: 1 }`, `{ specialty: 1, status: 1 }`, وفهارس الحقول المفردة.

#### 7) `AuditLog` (`backend/models/AuditLog.js`)
- **الحقول:** `_id` (PK)، `user` (`ObjectId` ref `'User'`)، `action` (`String`, required)، `entity` (`String`, required)، `entityId` (`String`)، `metadata` (`Mixed`)، `createdAt` (`Date`, default `Date.now`, `index: true`).

#### 8) `Counter` (`backend/utils/serial.js`)
- **الحقول:** `_id` (`String`, قيمة `'patient'`)، `sequence` (`Number`, default `0`). يُستخدم عبر `findByIdAndUpdate` مع `$inc: { sequence: 1 }` لتوليد `CL-000001` ذريًا.

---

## 6. الـ API / Endpoints

القاعدة العامة للاستجابة:
- النجاح: `{ "success": true, "data": ... }` (ما عدا `/health` و`/ready` التي تُرجع `{ "success": true, "service": "clinic-api" }` أو `{ "success": ready, "database": "..." }`).
- الفشل: `{ "success": false, "error": "رسالة الخطأ" }`.
- المصادقة عبر Header: `Authorization: Bearer <token>`.

### أ) فحص الصحة (Health Checks — `backend/server.js`)
| Method | Path | Auth | الغرض | Response |
|---|---|---|---|---|
| `GET` | `/health`, `/api/health` | لا | فحص عمل الخادم | `{ success: true, service: 'clinic-api' }` |
| `GET` | `/ready`, `/api/health/ready` | لا | فحص جاهزية اتصال MongoDB | `200` أو `503` مع `{ success, database }` |

### ب) المصادقة (`/api/v1/auth` — `backend/routes/auth.js`)
| Method | Path | Auth | الغرض | Request / Query | Response (`data`) |
|---|---|---|---|---|---|
| `POST` | `/api/v1/auth/login` | لا (Rate limit: 20/15m) | تسجيل الدخول | `{ email, password }` | `{ token, user }` |
| `GET` | `/api/v1/auth/me` | نعم (أي دور) | بيانات المستخدم الحالي | — | `publicUser(user)` |

### ج) المرضى (`/api/v1/patients` — `backend/routes/patients.js`)
| Method | Path | Auth & Roles | الغرض | Request / Query | Response (`data`) |
|---|---|---|---|---|---|
| `GET` | `/api/v1/patients` | `RECEPTIONIST`, `DOCTOR`, `PHARMACIST`, `ADMIN` | بحث/قائمة المرضى | `?q=&active=true\|false&limit=50` (حد أقصى 100) | مصفوفة `publicPatient` |
| `POST` | `/api/v1/patients` | `RECEPTIONIST` | تسجيل مريض جديد | `{ fullName, phone, age?, dateOfBirth?, gender?, address?, emergencyContact?, medicalNotes? }` | `publicPatient` (`201`) |
| `GET` | `/api/v1/patients/:id` | `RECEPTIONIST`, `DOCTOR`, `PHARMACIST`, `ADMIN` | عرض مريض نشط | `:id` (ObjectId) | `publicPatient` |
| `GET` | `/api/v1/patients/:id/history` | `RECEPTIONIST`, `DOCTOR`, `PHARMACIST`, `ADMIN` | السجل الطبي الكامل (زيارات + روشتات + أشعة) | `:id` (ObjectId) | `{ patient, history: [{ visit, prescription, radiologyRequests }] }` |
| `PATCH` | `/api/v1/patients/:id` | `RECEPTIONIST` | تعديل بيانات مريض | الحقول المسموحة (`fullName`, `age`, `dateOfBirth`, `gender`, `phone`, `address`, `emergencyContact`, `medicalNotes`) | `publicPatient` |
| `DELETE` | `/api/v1/patients/:id` | `RECEPTIONIST` | إلغاء تفعيل مريض (Soft Delete) | `:id` (ObjectId) | `publicPatient` (`active: false`) |
| `POST` | `/api/v1/patients/:id/reactivate` | `RECEPTIONIST` | إعادة تفعيل مريض | `:id` (ObjectId) | `publicPatient` (`active: true`) |

### د) التخصصات (`/api/v1/specialties` — `backend/routes/specialties.js`)
| Method | Path | Auth & Roles | الغرض | Request / Query | Response (`data`) |
|---|---|---|---|---|---|
| `GET` | `/api/v1/specialties` | أي مستخدم مصادق | قائمة التخصصات | `?all=true` (وإلا النشطة فقط) | مصفوفة `publicSpecialty` |
| `GET` | `/api/v1/specialties/:id` | `ADMIN` | تفاصيل تخصص وإحصاءاته | `:id` | `{ ...publicSpecialty, totalVisits, totalPatients }` |
| `POST` | `/api/v1/specialties` | `ADMIN` | إنشاء تخصص | `{ name, code, description? }` | `publicSpecialty` (`201`) |
| `PUT` | `/api/v1/specialties/:id` | `ADMIN` | تعديل تخصص | `{ name?, code?, description? }` | `publicSpecialty` |
| `PATCH` | `/api/v1/specialties/:id/status` | `ADMIN` | تفعيل/تعطيل تخصص | `{ active }` | `publicSpecialty` |

### هـ) الزيارات وقائمة الانتظار (`/api/v1/visits` — `backend/routes/visits.js`)
*(ملاحظة: `/api/v1/queue` في `routes/queue.js` و`/api/v1/dashboard` في `routes/dashboard.js` هما Aliases لنفس دوال `visitController`)*

| Method | Path | Auth & Roles | الغرض | Request / Query | Response (`data`) |
|---|---|---|---|---|---|
| `GET` | `/api/v1/visits/dashboard` (و`/api/v1/dashboard`) | `RECEPTIONIST`, `DOCTOR`, `PHARMACIST` | إحصاءات اليوم حسب الدور | — | `{ totalToday, waiting, called, urgent, ..., currentPatients }` (+ حقول الصيدلية للصيدلي) |
| `GET` | `/api/v1/visits/queue` (و`/api/v1/queue`) | `RECEPTIONIST`, `DOCTOR` | قائمة الانتظار النشطة اليوم | `?specialty=<id>` (للاستقبال فقط) | مصفوفة زيارات populated + `waitingMinutes` |
| `GET` | `/api/v1/visits/today` | `RECEPTIONIST` | كل زيارات اليوم | `?status=&specialty=` | مصفوفة زيارات populated |
| `POST` | `/api/v1/visits` | `RECEPTIONIST` | تسجيل زيارة جديدة | `{ patientId, specialtyId, priority?, receptionistNotes? }` | الزيارة populated (`201`) |
| `POST` | `/api/v1/visits/:id/call` (و`/queue/:id/call`) | `RECEPTIONIST` | نداء مريض (`WAITING` -> `CALLED`) | `:id` | الزيارة المحدثة |
| `PATCH` | `/api/v1/visits/:id/urgent` (و`/queue/:id/urgent`) | `RECEPTIONIST` | تغيير أولوية عاجل | `{ priority: boolean }` | الزيارة المحدثة |
| `PATCH` | `/api/v1/visits/:id/cancel` (و`/queue/:id/cancel`) | `RECEPTIONIST` | إلغاء زيارة | `{ reason? }` | الزيارة المحدثة |
| `POST` | `/api/v1/visits/:id/start` | `DOCTOR` (مالك الزيارة) | بدء الكشف (`IN_CONSULTATION`) | `:id` | الزيارة المحدثة |
| `GET` | `/api/v1/visits/:id` | `RECEPTIONIST`, `DOCTOR` (مالكها), `PHARMACIST` | تفاصيل زيارة + تاريخ المريض + الروشتة | `:id` | `{ visit, history, prescription }` |
| `PATCH` | `/api/v1/visits/:id/consultation` | `DOCTOR` (مالك الزيارة) | إتمام الكشف وإصدار روشتة اختيارية | `{ diagnosis, treatment?, medicalNotes?, nextVisitDate?, items? }` | `{ visit, prescription }` |

### و) الروشتات والصيدلية (`/api/v1/prescriptions` و`/api/v1/pharmacy`)
| Method | Path | Auth & Roles | الغرض | Request / Query | Response (`data`) |
|---|---|---|---|---|---|
| `GET` | `/api/v1/prescriptions` (و`/pharmacy/pending`) | `PHARMACIST`, `DOCTOR` (`/pharmacy` للـ `PHARMACIST` فقط) | الروشتات غير المكتملة | — | مصفوفة روشتات populated |
| `GET` | `/api/v1/prescriptions/patients/search` (و`/pharmacy/search`) | `PHARMACIST` | بحث مرضى بالاسم أو الرقم الطبي | `?q=` | مصفوفة مرضى (`_id`, `serialNumber`, `fullName`, `age`, `gender`, `dateOfBirth`) |
| `GET` | `/api/v1/prescriptions/patients/:patientId` (و`/pharmacy/patients/:patientId`) | `PHARMACIST`, `DOCTOR` (`/pharmacy` للـ `PHARMACIST` فقط) | روشتات مريض محدد | `:patientId` | مصفوفة روشتات populated |
| `GET` | `/api/v1/prescriptions/:id` (و`/pharmacy/:id`) | `PHARMACIST`, `DOCTOR` (`/pharmacy` للـ `PHARMACIST` فقط) | تفاصيل روشتة | `:id` | روشتة populated |
| `PATCH` | `/api/v1/prescriptions/:id/dispense` (و`/pharmacy/:id/dispense`) | `PHARMACIST` | صرف كل الأدوية أو عناصر محددة | `{ itemIds?: string[], pharmacyNotes?: string }` | الروشتة المحدثة populated |

### ز) الأشعة (`/api/v1/radiology` — `backend/routes/radiology.js`)
| Method | Path | Auth & Roles | الغرض | Request / Query | Response (`data`) |
|---|---|---|---|---|---|
| `POST` | `/api/v1/radiology` | `DOCTOR` (أثناء `IN_CONSULTATION` فقط) | إنشاء طلب أشعة | `{ visitId, examType, bodyPart, reason, clinicalNotes?, priority? }` | طلب الأشعة populated (`201`) |
| `GET` | `/api/v1/radiology` | `RADIOLOGY`, `ADMIN` | قائمة طلبات الأشعة | `?status=` | مصفوفة طلبات populated |
| `GET` | `/api/v1/radiology/dashboard` | `RADIOLOGY` | إحصاءات قسم الأشعة | — | `{ requested, accepted, inProgress, completed, cancelled, urgent }` |
| `GET` | `/api/v1/radiology/visit/:visitId` | `DOCTOR`, `RADIOLOGY`, `ADMIN` | طلبات الأشعة لزيارة | `:visitId` | مصفوفة طلبات populated |
| `GET` | `/api/v1/radiology/patient/:patientId` | `DOCTOR`, `RADIOLOGY`, `ADMIN`, `RECEPTIONIST` | طلبات الأشعة لمريض | `:patientId` | مصفوفة طلبات populated |
| `PATCH` | `/api/v1/radiology/:id/accept` | `RADIOLOGY` | قبول طلب (`REQUESTED` -> `ACCEPTED`) | `:id` | الطلب المحدث |
| `PATCH` | `/api/v1/radiology/:id/start` | `RADIOLOGY` | بدء الفحص (`ACCEPTED` -> `IN_PROGRESS`) | `:id` | الطلب المحدث |
| `PATCH` | `/api/v1/radiology/:id/complete` | `RADIOLOGY` | إدخال النتيجة وإكمال الفحص | `{ result }` | الطلب المحدث |
| `PATCH` | `/api/v1/radiology/:id/cancel` | `RADIOLOGY`, `DOCTOR` (صاحب الطلب) | إلغاء طلب (`REQUESTED`/`ACCEPTED` فقط) | `:id` | الطلب المحدث |

### ح) الإدارة والمستخدمون (`/api/v1/admin` و`/api/v1/users`)
جميع المسارات التالية تتطلب دور `ADMIN` فقط:

| Method | Path | الغرض | Request / Query | Response (`data`) |
|---|---|---|---|---|
| `GET` | `/api/v1/admin/dashboard` | إحصاءات المركز اللحظية واليومية | — | `{ totalPatients, totalVisits, todaysPatients, todaysVisits, waiting, completed, cancelled, urgent, totalDoctors, activeDoctors, totalSpecialties, totalPrescriptions, totalRadiologyRequests }` |
| `GET` | `/api/v1/admin/analytics` | ملخص عام ضمن نطاق زمني | `?range=today\|7d\|month` أو `?from=&to=` | `{ range, visits, newPatients, prescriptions, radiologyRequests }` |
| `GET` | `/api/v1/admin/analytics/patients` | تحليلات المرضى | نفس معاملات التاريخ | `{ range, totalPatients, newToday, newThisWeek, newThisMonth, returningPatients, urgentInRange, completedInRange, perSpecialty, perDoctor }` |
| `GET` | `/api/v1/admin/analytics/visits` | تحليلات الزيارات | نفس معاملات التاريخ | `{ range, totalVisits, byStatus, bySpecialty, byDoctor, perDay }` |
| `GET` | `/api/v1/admin/analytics/doctors` | تحليلات عبء عمل الأطباء | نفس معاملات التاريخ | `{ range, totalDoctors, activeDoctors, doctors: [...] }` |
| `GET` | `/api/v1/admin/analytics/specialties` | ملخص التخصصات | نفس معاملات التاريخ | `{ range, specialties: [...] }` |
| `GET` | `/api/v1/admin/analytics/radiology` | تحليلات الأشعة | نفس معاملات التاريخ | `{ range, total, urgent, byStatus, bySpecialty, byDoctor, mostRequestedExamTypes }` |
| `GET` | `/api/v1/admin/analytics/pharmacy` | تحليلات الصيدلية | نفس معاملات التاريخ | `{ range, total, pending, dispensed, byDoctor, mostPrescribedMedications }` |
| `GET` | `/api/v1/admin/doctors` | قائمة الأطباء | `?specialty=&active=` | مصفوفة `publicUser` |
| `POST` | `/api/v1/admin/doctors` | إضافة طبيب | `{ name, email, password, specialty }` | `publicUser` (`201`) |
| `GET` | `/api/v1/admin/doctors/:id` | تفاصيل طبيب وإحصاءاته | `:id` | `{ ...publicUser, totalVisits, todaysVisits, waiting }` |
| `PUT` | `/api/v1/admin/doctors/:id` | تعديل بيانات الطبيب | `{ name?, email?, specialty? }` | `publicUser` |
| `PATCH` | `/api/v1/admin/doctors/:id/status` | تفعيل/تعطيل طبيب | `{ active }` | `publicUser` |
| `PATCH` | `/api/v1/admin/doctors/:id/reset-password` | إعادة تعيين كلمة مرور طبيب | `{ password }` | `publicUser` |
| `DELETE` | `/api/v1/admin/doctors/:id` | حذف طبيب (فقط إذا لم يكن له زيارات) | `:id` | `{ id }` |
| `GET` | `/api/v1/admin/users` (و`/api/v1/users`) | قائمة الموظفين | `?role=` | مصفوفة `publicUser` |
| `POST` | `/api/v1/users` | إنشاء مستخدم جديد *(ملاحظة: غير مربوط على `/api/v1/admin/users`!)* | `{ name, email, password, role, specialty? }` | `publicUser` (`201`) |
| `PATCH` | `/api/v1/admin/users/:id/status` (و`/api/v1/users/:id/status`) | تفعيل/تعطيل مستخدم | `{ active }` | `publicUser` |
| `PATCH` | `/api/v1/admin/users/:id/reset-password` (و`/api/v1/users/:id/reset-password`) | إعادة تعيين كلمة مرور مستخدم | `{ password }` | `publicUser` |

---

## 7. المصادقة والصلاحيات

### آلية تسجيل الدخول والتحقق (`authController.js`, `middleware/auth.js`)
1. يرسل العميل `email` و`password` إلى `POST /api/v1/auth/login`.
2. يبحث الخادم عن مستخدم مطابق بالبريد الإلكتروني (حالة الأحرف صغيرة) و`active: true` مع جلب حقل `password` (`select('+password')`).
3. يتحقق من كلمة المرور عبر `bcrypt.compare`.
4. يصدر JWT موقّعًا بـ `process.env.JWT_SECRET` يحتوي `{ _id, role, name }` بمدة صلاحية `8h`.
5. في كل طلب محمي، يقوم middleware `authenticate` بفك التوكن والتحقق من `User.findById(payload._id)` للتأكد من أن المستخدم ما زال موجودًا و`active: true` — ما يضمن إبطال صلاحية التوكن فور تعطيل الحساب.
6. في الواجهة الأمامية (`frontend/src/lib/api.js`)، يُخزّن التوكن في `localStorage` (`clinicToken`) مع بيانات المستخدم (`clinicUser`) وتُقيّد الصفحات مبدئيًا عبر `requireRole(...)`.

### مصفوفة الأدوار والصلاحيات (كما هي مطبقة فعليًا في الكود)

| الدور | الصلاحيات المفروضة في الـ Backend |
|---|---|
| `ADMIN` | كامل مسارات `/api/v1/admin/*` و`/api/v1/users/*` و`POST/PUT/PATCH /api/v1/specialties/*`، وقراءة المرضى وسجلاتهم (`/patients`, `/patients/:id/history`)، وقراءة طلبات الأشعة (`/radiology`, `/radiology/visit/:visitId`, `/radiology/patient/:patientId`). لا يملك صلاحية تسجيل الزيارات أو الكشف أو الصرف أو تعديل نتائج الأشعة. |
| `RECEPTIONIST` | إنشاء وتعديل وإلغاء/إعادة تفعيل المرضى، قراءة سجلهم الطبي، تسجيل الزيارات، عرض قائمة الانتظار وزيارات اليوم، نداء المريض، تعليم كعاجل، إلغاء زيارة (`WAITING`/`CALLED`)، عرض تفاصيل الزيارة، وعرض طلبات أشعة المريض. |
| `DOCTOR` | قراءة المرضى وسجلاتهم، عرض قائمة انتظاره هو فقط، بدء الكشف وإكماله وكتابة الروشتة لزياراته المملوكة له (`assertOwnedByDoctor`)، طلب أشعة أثناء `IN_CONSULTATION` وإلغاء طلباته قبل البدء، وقراءة الروشتات وطلبات الأشعة. |
| `PHARMACIST` | قراءة المرضى وسجلاتهم، البحث عن المرضى في الصيدلية، عرض الروشتات وتفاصيل الزيارة، وصرف الأدوية كليًا أو جزئيًا (`PATCH .../dispense`). |
| `RADIOLOGY` | عرض لوحة الأشعة وقائمة الطلبات وطلبات الزيارة/المريض، وقبول وبدء وإكمال (مع نتيجة) وإلغاء طلبات الأشعة. |

> **تباين موثّق بين الكود الفعلي و`README.md`:** يذكر `README.md` (القسم 13) أن `RECEPTIONIST` لا يستطيع الاطلاع على التشخيص ونتائج الأشعة، بينما في الكود الفعلي تسمح مسارات `GET /api/v1/patients/:id/history` و`GET /api/v1/visits/:id` و`GET /api/v1/radiology/patient/:patientId` لدور `RECEPTIONIST` بالوصول إليها، وتعرض شاشة الاستقبال (`frontend/src/app/reception/page.jsx` سطر 298–303) تشخيص الروشتة ونتيجة الأشعة صراحةً داخل نافذة السجل الطبي. كما أن مسارات `GET /api/v1/radiology/visit/:visitId` و`GET /api/v1/prescriptions/:id` لا تفرض التحقق من ملكية الطبيب للزيارة/المريض (`assertOwnedByDoctor`).

---

## 8. الوحدات والميزات (Modules / Features)

| الوحدة | الوظيفة الفعلية | الملفات المرتبطة | الحالة | الملاحظات / السبب |
|---|---|---|---|---|
| **المصادقة (Auth)** | تسجيل الدخول بـ JWT والتحقق من الحساب النشط | `backend/controllers/authController.js`, `backend/routes/auth.js`, `backend/middleware/auth.js`, `frontend/src/lib/api.js`, `frontend/src/app/login/page.jsx` | **مكتملة** (مع ملاحظات) | لا يوجد endpoint لتسجيل الخروج أو تغيير كلمة المرور ذاتيًا؛ الواجهة لا تعالج انتهاء صلاحية `401` تلقائيًا. |
| **إدارة المرضى (Patients)** | إنشاء مريض برقم متسلسل، بحث، تعديل، تعطيل/إعادة تفعيل، سجل طبي كامل | `backend/models/Patient.js`, `backend/controllers/patientController.js`, `backend/routes/patients.js`, `backend/utils/serial.js`, `frontend/src/app/reception/page.jsx` | **جزئية** | الواجهة الخلفية تدعم `dateOfBirth` و`emergencyContact` و`reactivate`، لكن واجهة الاستقبال لا تعرض حقول `dateOfBirth` أو `emergencyContact` ولا تدعم عرض/إعادة تفعيل المرضى المعطلين. |
| **الزيارات وقائمة الانتظار (Visits & Queue)** | تسجيل زيارة، تعيين طبيب تلقائيًا، ترتيب الأولوية، نداء، إلغاء، إحصاءات اليوم | `backend/models/Visit.js`, `backend/controllers/visitController.js`, `backend/routes/visits.js`, `backend/routes/queue.js`, `backend/routes/dashboard.js`, `frontend/src/app/reception/page.jsx` | **بها أخطاء** | عدم تصفية `visitDate >= today()` عند فحص الزيارة النشطة قد يعلق المريض في أيام لاحقة؛ توليد `queueNumber` غير ذري؛ حالة `DOCTOR_COMPLETED` غير مستخدمة فعليًا. |
| **الكشف الطبي والروشتات (Consultation)** | بدء الكشف، التشخيص، العلاج، إضافة أدوية متعددة أو إنهاء بدون دواء | `backend/controllers/visitController.js`, `backend/models/Prescription.js`, `frontend/src/app/doctor/page.jsx` | **بها أخطاء** | واجهة الطبيب تستبعد `IN_CONSULTATION` من القائمة (`filter(v => v.status !== 'IN_CONSULTATION')`)، فإذا أعاد الطبيب تحميل الصفحة يختفي المريض قيد الكشف ولا يمكن استئنافه! كما أن حقل `quantity` في الدواء غير موجود في نموذج الواجهة. |
| **الصيدلية (Pharmacy)** | قائمة الروشتات المعلقة، بحث عن مريض، صرف كلي أو جزئي بالأدوية | `backend/controllers/prescriptionController.js`, `backend/routes/prescriptions.js`, `backend/routes/pharmacy.js`, `frontend/src/app/pharmacy/page.jsx` | **جزئية / بها ملاحظة** | البحث عن المريض يفتح أحدث روشتة تلقائيًا (`list[0]`) حتى لو كانت `COMPLETED` ولا يعرض قائمة روشتات المريض للاختيار. |
| **الأشعة (Radiology)** | طلب فحص أثناء الكشف، قبول، بدء، إدخال نتيجة، إلغاء، إحصاءات | `backend/models/RadiologyRequest.js`, `backend/controllers/radiologyController.js`, `backend/routes/radiology.js`, `frontend/src/app/radiology/page.jsx` | **مكتملة** | تعمل دورة الحالة كاملة، مع ملاحظة غياب فحص ملكية الطبيب في `requestsForVisit`. |
| **التخصصات (Specialties)** | إضافة وتعديل وتفعيل/تعطيل التخصصات | `backend/models/Specialty.js`, `backend/controllers/specialtyController.js`, `backend/routes/specialties.js`, `frontend/src/app/admin/specialties/page.jsx` | **مكتملة** | — |
| **إدارة الأطباء (Admin Doctors)** | CRUD للأطباء، تفعيل/تعطيل، إعادة تعيين كلمة مرور، منع حذف ذوي السجل التاريخي | `backend/controllers/adminController.js`, `backend/routes/admin.js`, `frontend/src/app/admin/doctors/page.jsx` | **مكتملة** | — |
| **إدارة المستخدمين (Admin Users)** | قائمة المستخدمين، إنشاء مستخدم، تفعيل/تعطيل، إعادة تعيين كلمة المرور | `backend/controllers/userController.js`, `backend/routes/users.js`, `backend/routes/admin.js`, `frontend/src/app/admin/users/page.jsx` | **بها أخطاء** | زر "إضافة المستخدم" في الواجهة يرسل `POST /api/v1/admin/users` وهذا المسار غير معرف في `backend/routes/admin.js` (معرّف فقط على `POST /api/v1/users`) فينتج `404`! كما لا يوجد تعديل بيانات المستخدم. |
| **لوحة الإدارة والتحليلات (Analytics)** | لوحة ملخص لحظية + 7 نقاط نهاية للتحليلات بنطاقات تاريخية ورسوم بيانية | `backend/controllers/adminController.js`, `backend/utils/dateRange.js`, `frontend/src/app/admin/dashboard/page.jsx`, `frontend/src/app/admin/analytics/page.jsx` | **جزئية** | الواجهة تعرض `visits`, `doctors`, `specialties`, `radiology`, `pharmacy` لكنها لا تستخدم `/admin/analytics` ولا `/admin/analytics/patients`؛ بعض الدوال تستخدم استعلامات N+1. |
| **سجل التدقيق (Audit Log)** | تسجيل الأحداث المهمة في قاعدة البيانات | `backend/models/AuditLog.js`, `backend/utils/audit.js` | **غير مكتملة** | يتم الكتابة في `AuditLog` فقط؛ لا توجد أي API أو واجهة لعرض السجلات أو البحث فيها. |

---

## 9. الواجهات (UI)

### قائمة الشاشات والمسارات (Next.js App Router)

| المسار (Route) | الملف | الدور المسموح | الوظيفة |
|---|---|---|---|
| `/` | `frontend/src/app/page.js` | عام | شاشة ترحيبية بعنوان "نظام عيادة الحياة" ورابط لصفحة الدخول |
| `/login` | `frontend/src/app/login/page.jsx` | عام | تسجيل دخول الموظفين والتوجيه التلقائي حسب `ROLE_HOME` |
| `/reception` | `frontend/src/app/reception/page.jsx` | `RECEPTIONIST` | 3 تبويبات (المرضى، قائمة الانتظار، زيارات اليوم) + بطاقات إحصاءات + نوافذ منبثقة (تسجيل زيارة، تعديل مريض، السجل الطبي) |
| `/doctor` | `frontend/src/app/doctor/page.jsx` | `DOCTOR` | عمودان: قائمة انتظار الطبيب + لوحة الكشف الطبي، عرض التاريخ وطلبات الأشعة، نموذج طلب أشعة، ونموذج الروشتة المتعددة الأدوية |
| `/pharmacy` | `frontend/src/app/pharmacy/page.jsx` | `PHARMACIST` | شريط بحث عن مريض + قائمة الروشتات الواردة + تفاصيل الروشتة (التشخيص وملاحظات الطبيب للقراءة فقط، تحديد الأدوية المصروفة) |
| `/radiology` | `frontend/src/app/radiology/page.jsx` | `RADIOLOGY` | بطاقات إحصاءات + تبويبات الحالات الخمس + أزرار قبول/بدء/إدخال نتيجة/إلغاء |
| `/admin/dashboard` | `frontend/src/app/admin/dashboard/page.jsx` | `ADMIN` | بطاقات إحصائيات عامة وإحصائيات الطاقم الطبي |
| `/admin/doctors` | `frontend/src/app/admin/doctors/page.jsx` | `ADMIN` | إضافة/تعديل/حذف/تفعيل-تعطيل طبيب وإعادة تعيين كلمة المرور |
| `/admin/specialties` | `frontend/src/app/admin/specialties/page.jsx` | `ADMIN` | إضافة وتعديل وتفعيل/تعطيل التخصصات الطبية |
| `/admin/users` | `frontend/src/app/admin/users/page.jsx` | `ADMIN` | إضافة مستخدم (غير الأطباء)، تصفية حسب الدور، تفعيل/تعطيل، وإعادة تعيين كلمة المرور |
| `/admin/analytics` | `frontend/src/app/admin/analytics/page.jsx` | `ADMIN` | فلترة بالنطاق الزمني + LineChart وBarChart وPieChart عبر `recharts` + جدول ملخص التخصصات وجدول الأدوية الأكثر وصفًا |

### المكونات المشتركة ونظام التصميم ودعم RTL
- **المكونات المشتركة:**
  - `frontend/src/app/components/Navbar.jsx`: شريط تنقل علوي يعرض الروابط حسب `user.role` المخزّن في `localStorage` واسم المستخدم وزر تسجيل الخروج.
  - `frontend/src/app/admin/components/AdminNav.jsx`: تبويبات التنقل الفرعية بين صفحات `/admin/*`.
- **التصميم والتنسيق:** CSS تقليدي عبر كلاسات موحدة في `frontend/src/app/globals.css` (`.container`, `.card`, `.btn`, `.stat-grid`, `.stat-card`, `.tabs`, `.tab`, `.badge`, `.form-group`) ممزوج مع inline styles داخل الصفحات.
- **دعم RTL واللغة:**
  - الواجهة عربية بالكامل (مع بقاء أسماء التخصصات الافتراضية في `seed.js` وقيم الحالات في `PieChart` في صفحة التحليلات بالإنجليزية).
  - مضبوطة في `frontend/src/app/layout.js` عبر `<html lang="ar" dir="rtl">` وفي `globals.css` عبر `direction: rtl;` وخط `Cairo`.

---

## 10. منطق العمل (Business Rules)

1. **توليد الرقم الطبي للمريض (`backend/utils/serial.js`)**: رقم تسلسلي فريد يُولّد ذريًا عبر collection `Counter` بصيغة `CL-000001` (6 خانات مسبوقة بأصفار).
2. **التخصص يتبع الزيارة وليس المريض (`backend/models/Visit.js`)**: يستطيع المريض زيارة تخصصات مختلفة في زيارات متعددة.
3. **التعيين التلقائي للطبيب (`visitController.createVisit`)**: لا يختار موظف الاستقبال الطبيب يدويًا؛ يبحث النظام عن طبيب نشط في التخصص المختار (`User.findOne({ role: 'DOCTOR', specialty: specialty._id, active: true })`). إذا لم يوجد طبيب نشط يُرجع `409`.
4. **منع تكرار الزيارة النشطة (`visitController.createVisit`)**: يُمنع تسجيل زيارة جديدة لمريض لديه زيارة في حالة `WAITING` أو `CALLED` أو `IN_CONSULTATION` (`409`).
5. **ترقيم الانتظار وترتيب القائمة (`visitController.createVisit`, `queue`)**: يتزايد `queueNumber` لكل تخصص يوميًا بدءًا من `1`؛ وتُرتّب قائمة الانتظار بـ `priority: -1, queueNumber: 1` (الحالات العاجلة أولًا ثم حسب الدور)، مع حساب `waitingMinutes` ديناميكيًا.
6. **آلة حالات الزيارة (`Visit` State Machine)**:
   - `WAITING` → `CALLED` (عبر الاستقبال) أو `IN_CONSULTATION` مباشرة (عبر الطبيب) أو `CANCELLED` (عبر الاستقبال).
   - `CALLED` → `IN_CONSULTATION` (عبر الطبيب) أو `CANCELLED` (عبر الاستقبال).
   - تعديل `priority` مسموح فقط في `WAITING` أو `CALLED`.
   - `IN_CONSULTATION` → عند الإكمال (`completeConsultation`): يشترط وجود `diagnosis`، فإذا وُجدت أدوية (`items.length > 0`) تنتقل الزيارة إلى `PHARMACY_PENDING` وتُنشأ `Prescription` بحالة `PENDING`؛ وإذا لم توجد أدوية تنتقل الزيارة مباشرة إلى `COMPLETED`.
   - عند الصرف في الصيدلية (`dispense`): تصبح حالة الزيارة `PHARMACY_COMPLETED` (صرف جزئي) أو `COMPLETED` (صرف كل الأدوية)، ولا يمكن الصرف إلا إذا كانت الزيارة في `PHARMACY_PENDING` أو `PHARMACY_COMPLETED`.
7. **آلة حالات الأشعة (`RadiologyRequest` State Machine)**:
   - لا يمكن للطبيب طلب أشعة إلا لزيارة حالتها `IN_CONSULTATION` ومملوكة له.
   - `REQUESTED` → `ACCEPTED` → `IN_PROGRESS` → `COMPLETED` (يتطلب إدخال `result`).
   - الإلغاء (`CANCELLED`) مسموح في `REQUESTED` أو `ACCEPTED` فقط (من قِبل الأشعة أو الطبيب الطالب).
8. **حماية البيانات التاريخية (`patientController`, `specialtyController`, `adminController`)**:
   - المرضى: Soft Delete فقط (`active: false`).
   - التخصصات: لا تُحذف أبدًا، فقط تفعيل/تعطيل.
   - الأطباء: يُمنع حذف الطبيب (`409`) إذا كان له أي سجل في `Visit`، ويُسمح بحذفه نهائيًا فقط إذا لم يعالج أي زيارة.
   - المستخدمون: يُمنع المدير من تغيير حالة `active` لحسابه الشخصي (`400`).

---

## 11. الإعدادات والبيئة

### ملفات الإعداد
- `backend/.env.example` (نموذج لإعداد `backend/.env`)
- `frontend/.env.example` (نموذج لإعداد `frontend/.env.local`)
- `frontend/next.config.mjs` (فارغ)
- `frontend/jsconfig.json` (تحديد alias `@/*`)
- `frontend/eslint.config.mjs`

### متغيرات البيئة المطلوبة (الأسماء فقط)

| الملف | المتغير | مطلوب؟ | الوصف / القيمة الافتراضية في الكود |
|---|---|---|---|
| `backend/.env` | `MONGO_URI` | نعم | رابط الاتصال بقاعدة بيانات MongoDB |
| `backend/.env` | `JWT_SECRET` | نعم | مفتاح توقيع JWT (مُلزم بطول ≥ 32 حرفًا عند `NODE_ENV=production`) |
| `backend/.env` | `FRONTEND_URL` | نعم عمليًا | روابط CORS المسموحة مفصولة بفاصلة (افتراضيًا `http://localhost:3000`) |
| `backend/.env` | `PORT` | لا | منفذ الخادم (افتراضيًا `5000`) |
| `backend/.env` | `NODE_ENV` | لا | `development` أو `production` أو `test` |
| `backend/.env` | `SEED_PASSWORD` | لا | كلمة مرور الحسابات التجريبية عند تشغيل `seed` (افتراضيًا `ChangeMe123!`) |
| `frontend/.env.local` | `NEXT_PUBLIC_API_URL` | نعم عمليًا | الرابط الأساسي للـ API متضمنًا `/api/v1` (افتراضيًا `http://localhost:5000/api/v1`) |

### خطوات التشغيل والبناء والنشر

#### 1) التشغيل المحلي (Local Development)
**Backend:**
```bash
cd backend
npm install
# إنشاء backend/.env انطلاقاً من backend/.env.example وتعبئة القيم
npm run seed          # تهيئة التخصصات والأطباء وحسابات الطاقم التجريبية
npm run dev           # تشغيل عبر node --watch server.js (أو npm start)
```
*(لإضافة حساب منفرد لاحقًا: `npm run seed:user -- "<Name>" <email> <password> <ROLE> [SPECIALTY_CODE]`)*

**Frontend:**
```bash
cd frontend
npm install
# إنشاء frontend/.env.local انطلاقاً من frontend/.env.example
npm run dev           # يعمل على http://localhost:3000
```

#### 2) البناء والإنتاج (Build & Deployment)
- **Backend (مجهز لـ Render حسب `README.md` و`server.js`):**
  - Build command: `npm install`
  - Start command: `npm start` (`node server.js`)
  - الخادم مهيأ بـ `app.set('trust proxy', 1)`، ويفحص `JWT_SECRET` في الإنتاج، ويدعم Graceful Shutdown على `SIGTERM` و`SIGINT`، ويوفر `/health` و`/ready`.
- **Frontend (Vercel أو Render أو أي خادم Node):**
  - Build command: `npm run build` (`next build`)
  - Start command: `npm start` (`next start`)
  - يجب ضبط `NEXT_PUBLIC_API_URL` وقت البناء ليشير إلى رابط الـ Backend المنشور مع `/api/v1`.

---

## 12. الاختبارات

- **حالة الاختبارات الحالية:** **لا توجد أي ملفات اختبارات آلية (Unit / Integration / E2E)** في المشروع، ولا يوجد أي سكربت `test` في `backend/package.json` أو `frontend/package.json`.
- **نسبة التغطية التقريبية:** **0%** (لا توجد اختبارات آلية قابلة للتشغيل).
- **فحص الـ Linting:** عند تشغيل `npm run lint` في `frontend/` يفشل الخروج غير التفاعلي برمز `1` ويعرض معالج إعداد تفاعلي (`? How would you like to configure ESLint?`) لأن `eslint` و`eslint-config-next` غير مثبتين في `frontend/package.json` ولا يوجد `.eslintrc.*` متوافق مع Next 14.
- **ملاحظة من `README.md`:** تم التحقق من صيغة الوحدات سابقًا دون تشغيل فعلي ضد قاعدة MongoDB حية؛ ولم يتم تشغيل اختبارات تكامل شاملة في هذه الجلسة لعدم وجود بيئة اختبارات.

---

## 13. جودة الكود

### الاصطلاحات والهيكلية
- **التسمية:** استخدام `camelCase` للدوال والمتغيرات، `PascalCase` لمكونات React، و`UPPER_SNAKE_CASE` للثوابت (`USER_ROLES`, `VISIT_STATUS`, `STATUS_LABELS`).
- **الأسلوب:** الـ Backend منظم، مقروء، يستخدم `async/await` مع `asyncHandler` و`ApiError` و`validateObjectId` بشكل متسق.
- **التعليقات:** تحتوي ملفات الـ Backend على تعليقات توضيحية مفيدة تشرح "لماذا" اتُخذت قرارات التصميم (مثل التحقق من الملكية وSoft Delete وسبب عدم استخدام `findOneAndUpdate` في `createUser.js`).

### الـ Linting والتكرار والديون التقنية (Technical Debt)
1. **إعداد ESLint معطّل في `frontend/`:** وجود `eslint.config.mjs` (صيغة ESLint 9) مع غياب `eslint` و`eslint-config-next` من `frontend/package.json`.
2. **تكرار في الواجهة الأمامية:**
   - نمط `overlayStyle` للـ Modals، ودوال `flash`/`fail`، وحالة `error`/`notice` مكررة في `reception/page.jsx` و`admin/doctors/page.jsx` و`admin/specialties/page.jsx` و`admin/users/page.jsx` و`radiology/page.jsx`.
   - دالة `today()` مكررة حرفيًا في `backend/controllers/visitController.js` و`backend/controllers/adminController.js`.
3. **عدم توحيد شكل معرف السجل (`id` vs `_id`):**
   - `publicPatient` و`publicUser` و`publicSpecialty` تحوّل `_id` إلى `id`.
   - بينما `prescriptionController.searchPatients` و`visitController` و`radiologyController` تُرجع مستندات Mongoose الخام بـ `_id`؛ مما يجبر الواجهة على استخدام `patient.id` في `reception` و`patient._id` في `pharmacy`.
4. **استخدام `window.confirm` و`window.prompt` و`window.location.href`:** بدلًا من مكونات React Modals وتوجيه Next.js (`useRouter`).
5. **غياب التحقق من مخططات الإدخال بمكتبة متخصصة (مثل Zod/Joi):** الاعتماد على شروط يدوية في الـ Controllers وMongoose validators.
6. **تضخم `reception/page.jsx` و`admin/analytics/page.jsx`:** كل صفحة في ملف واحد مع inline styles بدل تقسيمها إلى components فرعية وملفات CSS.

---

## 14. المشاكل المعروفة

> تم البحث في كامل الكود المصدري (`*.js`, `*.jsx`, `*.mjs`) عن تعليقات `TODO` / `FIXME` / `HACK` / `BUG` / `XXX` ولم يُعثر على أي تعليقات من هذا النوع.

### أخطاء برمجية فعلية مكتشفة في الكود
1. **فشل إنشاء مستخدم جديد من لوحة الإدارة (`404`):**
   - في `frontend/src/app/admin/users/page.jsx` (سطر 28)، ترسل الواجهة `POST /api/v1/admin/users`.
   - في `backend/routes/admin.js` (سطور 33–35)، لا يوجد route لـ `POST /users` (موجود فقط `GET /users`, `PATCH /users/:id/status`, `PATCH /users/:id/reset-password`)، بينما `createUser` مربوط فقط على `POST /api/v1/users` في `backend/routes/users.js`.
2. **اختفاء المريض قيد الكشف عند تحديث صفحة الطبيب:**
   - في `frontend/src/app/doctor/page.jsx` (سطر 23)، يتم استبعاد الزيارات التي حالتها `IN_CONSULTATION` من قائمة الانتظار (`list.filter((v) => v.status !== 'IN_CONSULTATION')`).
   - إذا بدأ الطبيب الكشف ثم حدّث المتصفح، تختفي الزيارة من قائمته ولا توجد أي واجهة لاستئنافها، كما لا يستطيع الاستقبال إلغاءها لأن الإلغاء مقصور على `WAITING`/`CALLED`، ويظل المريض محجوزًا ولا يمكن تسجيل زيارة جديدة له!
3. **قيد الزيارة النشطة قد يحجب المريض لأيام لاحقة (`visitController.createVisit`):**
   - في `backend/controllers/visitController.js` (سطر 56)، يتحقق `Visit.exists({ patient: patientId, status: { $in: ACTIVE_QUEUE_STATUSES } })` دون تقييد `visitDate: { $gte: today() }`. أي زيارة قديمة من يوم سابق بقيت بحالة نشطة تمنع تسجيل زيارة جديدة للمريض للأبد وتكون مخفية من قوائم اليوم.
4. **احتمال تضارب `queueNumber` عند التزامن (`visitController.createVisit`):**
   - حساب `(last?.queueNumber || 0) + 1` بقراءة ثم كتابة منفصلة (سطور 59–67) دون transaction أو عداد ذري قد ينتج أرقام دور مكررة عند إرسال طلبين متزامنين لنفس التخصص.
5. **فتح أحدث روشتة فقط في بحث الصيدلية:**
   - في `frontend/src/app/pharmacy/page.jsx` (سطر 36)، عند اختيار مريض من البحث يتم فتح `list[0]` فقط مباشرة، حتى لو كانت مكتملة أو كان للمريض روشتة أخرى معلقة.
6. **حالة `DOCTOR_COMPLETED` غير مستخدمة فعليًا:**
   - موجودة في `VISIT_STATUS` و`visitController.dashboard` و`reception/page.jsx`، لكن `completeConsultation` ينتقل فقط إلى `PHARMACY_PENDING` أو `COMPLETED`.
7. **حقل `quantity` في الروشتة مفقود من واجهة الطبيب:**
   - معرف في `Prescription.js` و`emptyMedication()` في `doctor/page.jsx`، لكنه غير موجود في مدخلات نموذج الأدوية.

### ثغرات وملاحظات أمنية محتملة
1. **كشف البيانات الطبية لغير المخوّلين وفق مواصفات `README.md`:**
   - يمكن لدور `RECEPTIONIST` قراءة التشخيص ونتائج الأشعة عبر `GET /api/v1/patients/:id/history` و`GET /api/v1/visits/:id` و`GET /api/v1/radiology/patient/:patientId`.
   - يمكن لأي `DOCTOR` قراءة روشتات وطلبات أشعة زيارات أو مرضى لا يخصونه عبر `GET /api/v1/radiology/visit/:visitId` و`GET /api/v1/prescriptions/:id` و`GET /api/v1/prescriptions/patients/:patientId` لعدم تطبيق `assertOwnedByDoctor` عليها.
2. **تخزين JWT في `localStorage`:** عرضة للوصول إذا وُجدت ثغرة XSS مستقبلًا (يفضل `HttpOnly` Cookies).
3. **عدم التحقق من `JWT_SECRET` خارج `NODE_ENV=production`:** إذا نُسي `JWT_SECRET` في بيئة التطوير، يقلع الخادم ثم يفشل `login` بخطأ `500`.
4. **معالجة `FRONTEND_URL` الفارغة في `server.js`:** إذا كانت `FRONTEND_URL=""`، فإن التعبير `process.env.FRONTEND_URL?.split(...) || 'http://localhost:3000'` يرجع `['']` بدلًا من الرجوع للقيمة الافتراضية.
5. **ثغرات الاعتماديات المذكورة في `README.md`:** `Next.js` مثبت على `14.2.35` و`Express` على `4.x` (لم يتم تشغيل `npm audit` في هذه الجلسة؛ المعلومة موثقة في `README.md` سطور 240–241).

### مشاكل الأداء
1. **استعلامات N+1 في تحليلات الإدارة (`adminController.js`):**
   - `doctorAnalytics` تنفذ 4 استعلامات لكل طبيب، و`specialtyAnalytics` تنفذ 8 استعلامات لكل تخصص داخل `Promise.all` بدلًا من Aggregation واحدة.
2. **استعلامات متكررة في الواجهة عند التحميل:**
   - في `reception/page.jsx` (سطور 33–34)، يتم استدعاء `loadQueue()` مرتين عند فتح الصفحة (مرة من `refreshAll()` ومرة من `useEffect` المرتبط بـ `queueSpecialty`).
3. **غياب الترقيم (Pagination):** في قوائم الزيارات، الروشتات، طلبات الأشعة، وسجل المريض (فقط `listPatients` يدعم `limit` بحد أقصى 100 دون `page`/`skip`).

### أجزاء غير مكتملة
- صفحة `admin/analytics/page.jsx` لا تستدعي `GET /api/v1/admin/analytics` ولا `GET /api/v1/admin/analytics/patients`.
- مسارات `GET /api/v1/specialties/:id` و`GET /api/v1/admin/doctors/:id` و`POST /api/v1/patients/:id/reactivate` موجودة في الـ Backend لكن لا تستخدمها الواجهة.
- بيانات `dateOfBirth` و`emergencyContact` للمريض غير ظاهرة في واجهة الاستقبال.
- `AuditLog` يُكتب فيه ولا يُقرأ في أي مكان.

---

## 15. ما هو مفقود

فيما يلي ميزات متوقعة في نظام إدارة عيادة متكامل غير موجودة حاليًا في الكود:
1. **إدارة المواعيد المجدولة (Appointments / Calendar):** النظام يعتمد فقط على قائمة الانتظار الفورية لنفس اليوم (`Walk-in queue`) دون حجز مواعيد مستقبلية أو جدول دوام للأطباء (باستثناء حقل نصي/تاريخ `nextVisitDate` في `Prescription` غير مرتبط بجدولة).
2. **الفوترة والمدفوعات والتأمين الطبي (Billing, Invoices & Insurance):** لا توجد أسعار كشوفات، فواتير، مدفوعات، خصومات، أو مطالبات تأمين.
3. **إدارة المختبر والتحاليل الطبية (Laboratory Module):** يوجد قسم أشعة فقط، ولا توجد طلبات أو نتائج تحاليل معملية.
4. **إدارة مخزون الصيدلية (Pharmacy Inventory):** الصيدلية تصرف أسماء أدوية مكتوبة نصيًا حرًا (`String`) دون قاعدة بيانات أدوية أو كميات مخزون أو تواريخ صلاحية أو تفاعلات دوائية.
5. **إدارة الملفات والمرفقات الطبية (File Uploads / DICOM / PDF):** نتائج الأشعة تُكتب كنص فقط (`result: String`) ولا يوجد رفع صور أشعة أو تقارير PDF.
6. **تعيين عدة أطباء في نفس التخصص بذكاء:** `createVisit` يستخدم `User.findOne(...)` فيلتقط دائمًا نفس الطبيب الأول في التخصص دون موازنة أحمال أو اختيار الطبيب.
7. **التحديثات الفورية (Real-time Updates / WebSockets / Polling):** قوائم الانتظار وطلبات الأشعة والروشتات لا تتحدث تلقائيًا عند المستخدمين الآخرين إلا بعد إعادة التحميل أو تنفيذ إجراء.
8. **طباعة الوصفات والتقارير (Printing / Export):** لا توجد قوالب طباعة للروشتة أو بطاقة المريض أو تقارير التحليلات (PDF/CSV).
9. **عرض سجل التدقيق (Audit Log Viewer)** في لوحة الإدارة.
10. **الاختبارات الآلية (Automated Testing)** وبيئة CI/CD.

---

## 16. ملخص تنفيذي (أهم 10 نقاط لأي مطوّر جديد)

1. **مشروعان منفصلان بدون TypeScript:** مجلد `backend/` (Express 4 + Mongoose 8، ESM) ومجلد `frontend/` (Next.js 14 App Router، React 18، CSS مخصص وRTL عربي).
2. **الأطباء هم مستخدمون (`User`):** لا يوجد Model باسم `Doctor`؛ الطبيب هو `User` يملك `role: 'DOCTOR'` وحقل `specialty`.
3. **التخصص يتبع الزيارة (`Visit`) لا المريض (`Patient`):** والطبيب يُعيّن تلقائيًا عند إنشاء الزيارة بناءً على التخصص.
4. **المرضى لا يسجلون دخولًا:** حسابات النظام لطاقم العمل فقط (`ADMIN`, `RECEPTIONIST`, `DOCTOR`, `PHARMACIST`, `RADIOLOGY`)، ولكل مريض رقم تسلسلي فريد `CL-000001`.
5. **نقطة خطأ حرجة يجب إصلاحها فورًا:** إنشاء المستخدم في `frontend/src/app/admin/users/page.jsx` يستدعي `POST /api/v1/admin/users` غير الموجود في `backend/routes/admin.js` (موجود فقط على `POST /api/v1/users`).
6. **نقطة خطأ حرجة في شاشة الطبيب:** `doctor/page.jsx` يفلتر `IN_CONSULTATION` من قائمة الانتظار، مما يجعل المريض قيد الكشف غير قابل للاستئناف بعد تحديث الصفحة.
7. **الأمان الفعلي vs الموثّق:** `authenticate` يعيد التحقق من `active` في MongoDB عند كل طلب (ممتاز)، لكن بعض مسارات القراءة (`getPatientHistory`, `visitDetails`, `requestsForVisit`, `prescriptions/:id`) تكشف بيانات طبية لأدوار أوسع مما يذكره `README.md`.
8. **عدم توحيد `id` و`_id`:** دوال `sanitize.js` ترجع `id`، بينما استعلامات `Visit` و`Prescription` و`RadiologyRequest` و`searchPatients` ترجع `_id`.
9. **غياب الاختبارات وESLint المعطل:** نسبة الاختبارات `0%`، و`npm run lint` في الواجهة يفشل لعدم تثبيت `eslint` وتضارب صيغة `eslint.config.mjs`.
10. **البيانات الأولية والتشغيل السريع:** يبدأ الإعداد بتعبئة `.env` و`.env.local` ثم تشغيل `npm run seed` داخل `backend/` لإنشاء 5 تخصصات و5 أطباء و4 حسابات إدارية وطبية.
