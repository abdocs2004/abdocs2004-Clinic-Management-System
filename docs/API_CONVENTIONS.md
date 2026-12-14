# اصطلاحات الـ API وأدوات المنصة (API Conventions)

## 1. شكل الاستجابة والأخطاء
- **استجابة النجاح:**
  ```json
  { "success": true, "data": { ... } }
  ```
- **استجابة النجاح مع Pagination:**
  ```json
  { "success": true, "data": [ ... ], "meta": { "page": 1, "limit": 50, "total": 120, "pages": 3 } }
  ```
- **استجابة الخطأ:**
  ```json
  { "success": false, "error": "رسالة الخطأ بالعربية" }
  ```
  تُمرر الأخطاء عبر `throw new ApiError(statusCode, message)` وتُعالج مركزيًا في `backend/middleware/errorHandler.js`.

---

## 2. التحقق من المدخلات بـ Zod
- يُستخدم الـ Middleware `validate({ body, query, params })` من `backend/middleware/validate.js`.
- عند فشل التحقق، يُحوّل أول خطأ Zod إلى `ApiError(400, 'خطأ في الحقل (<field>): <message>')` ويحذف الحقول غير المعرفة تلقائيًا (strip).
- **لإضافة مخطط جديد:** أنشئ أو حدّث ملفًا في `backend/validators/` ثم مرّره في ملف المسار `backend/routes/*.js` قبل الـ Controller.

---

## 3. الترقيم الموحد (Pagination)
- يُستخدم `parsePagination(query, { defaultLimit: 50, maxLimit: 100 })` و`buildMeta({ page, limit, total })` من `backend/utils/pagination.js`.
- لتفعيل الترقيم دون كسر التوافق القديم، افحص `hasPagination` (يكون `true` فقط عند تمرير `page` أو `limit`)، وأرجع `meta` فقط عند التفعيل (باستثناء `audit-logs` المرقّم دائمًا).

---

## 4. نمط طبقة الخدمات (`backend/services/`)
- يوضع منطق الأعمال الجديد والمعقد في `backend/services/` (مثل `auditService.js` و`visitService.js`) لتبقى الـ Controllers رقيقة مسؤولة عن قراءة الطلب وإرجاع الاستجابة فقط.

---

## 5. سجل التدقيق (AuditLog)
- تُسجّل الأحداث عبر `audit(req, action, entity, entityId, metadata)` من `backend/utils/audit.js`.
- **قواعد صارمة:** يُمنع منعًا باتًا تخزين كلمات المرور أو التوكنات أو الـ Hashes داخل `metadata`.
- يُتاح الاستعلام عن السجل فقط للمدير (`ADMIN`) عبر `GET /api/v1/admin/audit-logs` و`GET /api/v1/admin/audit-logs/actions` بصلاحية `audit:read`، ولا يوجد أي مسار لتعديل أو حذف السجلات.

---

## 6. سجل مزودي الخط الزمني (`timelineService`)
لإضافة مزوّد جديد (مثل الفواتير أو التحاليل):
1. أنشئ ملفًا تحت `backend/services/timeline/` يصدّر كائنًا: `{ key: 'billing', requires: 'billing:read', async fetch(patientId, { limit }) { ... } }` (يجلب بحد أقصى `200` حدث).
2. أرجع عناصر بالشكل: `{ id, type, at, title, summary, status, refs: { ... } }`.
3. سجّله في `backend/services/timelineService.js` عبر `registerTimelineProvider(billingProvider)`.
4. أضف الصلاحية إلى `backend/config/permissions.js` ومرشّحًا اختياريًا في `frontend/src/app/components/patient-file/PatientFile.jsx`.

---

## 7. رفع الملفات والمرفقات (`multipart/form-data`)
- يُستخدم `multer` بـ `memoryStorage()` للتحقق من بصمة الملف الفعلية (Magic Bytes: PDF, JPEG, PNG, WEBP) قبل كتابته على القرص في `UPLOADS_DIR`.
- أخطاء الرفع القياسية: `413` عند تجاوز `MAX_UPLOAD_MB`، `415` عند عدم تطابق بصمة الملف، و`400` عند نقص الحقول.
- تُبثّ الملفات عبر مسار التنزيل المحمي بالصلاحيات فقط مع `X-Content-Type-Options: nosniff` و`Cache-Control: private, no-store`، ولا يُقدّم مجلد الرفع عبر `express.static`.

---

## 8. إدارة الطابور والغرف ومسودة الكشف
- **الترتيب:** يُرتّب الطابور بـ `{ priority: -1, queuedAt: 1, queueNumber: 1 }`، ويُضاف `queueCode` (`<prefix>-<000>`) دون المساس بـ `queueNumber`.
- **النداء الذري:** `POST /visits/call-next` يرفض بـ `409 ALREADY_CALLED` إن وُجدت زيارة `CALLED` لم تبدأ بعد، وإلا ينادي أعلى زيارة `WAITING` ذريًا.
- **مسودة الكشف:** `PUT/GET /visits/:id/consultation-draft` (بحد 20KB) تُحفظ أثناء `IN_CONSULTATION` فقط وتُمسح عند الإكمال أو الإلغاء، ولا تُرجع في أي استجابة أخرى (`select: false`).

---

## 9. التحديث اللحظي (SSE) وشاشة العرض
- **بث الموظفين (`GET /api/v1/events/stream`):** يتطلب مصادقة (`events:subscribe`) بحد أقصى 5 اتصالات متزامنة لكل مستخدم (`429` عند التجاوز). الأحداث المنشورة:
  - `queue.updated` (`{ reason, specialtyId, doctorId, visitId }`)
  - `visit.called` (`{ visitId, doctorId, specialtyId, roomName, code, recall }`)
  - `visit.status` (`{ visitId, status, doctorId }`)
  - `pharmacy.updated` (`{ visitId }`)
  - `radiology.updated` (`{ visitId, requestId }`)
- **شاشة الانتظار العامة (`GET /api/v1/display/state` و`GET /api/v1/display/stream`):** محمية بمفتاح الشاشة (`?key=...` أو `X-Display-Key`، مقارنة `timingSafeEqual` + حد 120 طلب/دقيقة).
- **القائمة البيضاء لشاشة العرض (بدون أي بيانات شخصية للمرضى):**
  - `GET /display/state`: `{ clinicName, serverTime, calls: [{ announceId, code, roomName, specialtyName, calledAt }], waiting: [{ specialtyName, count }] }`
  - `display.call`: `{ announceId, code, roomName, specialtyName, calledAt, recall }`
  - `display.state_changed`: `{}` (يُطلق إعادة جلب `/display/state`)
- **إعدادات الشاشة (للمدير فقط `settings:display`):** `GET /api/v1/admin/display/settings`، `POST /api/v1/admin/display/key` (تدوير المفتاح)، `PATCH /api/v1/admin/display/settings` (`clinicName`).

---

## 10. النسخ الاحتياطي التلقائي
- **الحالات (`status`):** `RUNNING`، `OK`، `FAILED`، `VERIFY_FAILED`.
- **المحفّزات (`trigger`):** `SCHEDULED`، `CATCHUP`، `MANUAL`، `CLI`، `PRE_UPDATE`.
- **التشغيل غير المتزامن:** `POST /api/v1/admin/backups/run` يرجع `202` فورًا وينفّذ النسخ في عملية فرعية؛ الطلب المتزامن الثاني يرجع `409`.
- **التنزيل:** `GET /api/v1/admin/backups/:id/download` يبث الأرشيف لسجل `OK` فقط مع `X-Content-Type-Options: nosniff` و`Cache-Control: private, no-store`، ويضيف `X-Backup-Unencrypted-Warning: true` إن كان غير مشفر. ولا يوجد أي endpoint للاستعادة.

---

## 11. وسائط شاشة النداء العامة
- **مسارات المدير (`settings:display`):** `GET/POST /api/v1/admin/display-media`، `PATCH/DELETE /api/v1/admin/display-media/:id`، `PUT /api/v1/admin/display-media/order`، `PUT /api/v1/admin/display-config`.
- **مسارات الشاشة العامة (بمفتاح `?key=` عبر قائمة بيضاء خالية من أي أسماء ملفات أصلية أو مسارات أو بيانات مرضى):**
  - `GET /api/v1/display/media/playlist`: `{ items, playlistVersion, config }`
  - `GET/HEAD /api/v1/display/media/file/:id`: بث بدعم `Range` كاملًا (`200`، `206 Partial Content`، `416`) مع `Accept-Ranges: bytes` و`X-Content-Type-Options: nosniff` و`Cache-Control: public, max-age=31536000, immutable`.
- **البث اللحظي:** عند أي تغيير في الوسائط أو المظهر، يُنشر حدث `{ type: 'media-changed', version }` على `/api/v1/display/stream` ويُحدَّث `mediaVersion` في `GET /api/v1/display/state`.

---

## 12. طب الأسنان (Dental Chart & Entries)
- **المخطط والسجل:** `GET /api/v1/patients/:id/dental/chart`، `PUT /api/v1/patients/:id/dental/dentition`، `GET /api/v1/patients/:id/dental/teeth/:fdi/history`.
- **مدخلات الزيارة:** `GET/POST /api/v1/visits/:visitId/dental-entries`، `PATCH/DELETE /api/v1/visits/:visitId/dental-entries/:entryId`، و`POST /api/v1/dental-entries/:id/void` (للمدير بعد الإكمال).
- **أكواد التعارض القياسية:** `409 OPEN_TREATMENT` (وجود علاج مفتوح دون `continuesEntryId` أو `abandonOpen`)، و`409 SESSION_CONFLICT` (تعارض متابعة نفس الجلسة).
- **خطة العلاج والعلاجات المفتوحة:** `GET/POST /api/v1/patients/:id/dental/plan`، `PATCH /api/v1/patients/:id/dental/plan/:itemId`، `POST .../cancel`، `GET /api/v1/dental/open-treatments`، `POST /api/v1/patients/:id/dental/print-log`، و`GET /api/v1/clinic/profile` + `PATCH /api/v1/admin/clinic/profile`.

---

## 13. الفوترة والصندوق
- **الحسابات المالية:** جميع المبالغ تُحسب بأعداد صحيحة (`cents`) عبر `backend/utils/money.js`، ويدعم `COUNTER_NAMESPACE_OVERRIDE` فصل عدّادات الاختبار.
- **المسارات:** `/api/v1/services`، `/api/v1/invoices`، `/api/v1/invoices/:id/payments`، `/api/v1/invoices/:id/refunds`، `/api/v1/shifts`، `/api/v1/billing/visit-status`.
- **اللحظي:** يُنشر حدث `billing.changed` عند أي تغيير في الفواتير أو المدفوعات.
- **المحاسبة والتقارير:** `/api/v1/shifts/:id/review`، `/api/v1/closing/*`، `/api/v1/accounting/alerts|dashboard`، `/api/v1/billing/config`، و`/api/v1/reports/*` (مدى أقصى 366 يومًا مع دعم `?format=csv` محمي من CSV injection).
