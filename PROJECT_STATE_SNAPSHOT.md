# لقطة الوضع الحالي للمشروع (`PROJECT_STATE_SNAPSHOT`)

> الفرع الحالي: `feat/phase-8-payroll-payout` (`2e99b95`)

## 1. النماذج (`backend/models/`)
- `AuditLog.js`, `BackupRun.js`, `BilledSource.js`, `CashMovement.js`, `CashShift.js`, `CompensationProfile.js`, `DayClosing.js`, `DentalChart.js`, `DentalProcedure.js`, `DisplayMedia.js`, `Invoice.js`, `Patient.js`, `PatientAttachment.js`, `Payment.js`, `PayrollAdjustment.js`, `PayrollPeriod.js`, `PayrollStatement.js`, `Prescription.js`, `RadiologyRequest.js`, `Room.js`, `Service.js`, `Setting.js`, `Specialty.js`, `ToothEntry.js`, `TreatmentPlanItem.js`, `User.js`, `Visit.js`.
- `Service.js`: يحتوي على `category` (`CONSULTATION | FOLLOW_UP | ULTRASOUND | LAB | RADIOLOGY | DENTAL | PROCEDURE | OTHER`).
- `Invoice.js`: يحتوي في `lines[]` على `category`, `orderedBy`, `performedBy`, `net`, `lineTotal`.

## 2. مسارات الـ API (`backend/routes/`)
- `accounting.js`, `admin.js`, `attachments.js`, `auth.js`, `billing.js`, `dashboard.js`, `dental.js`, `display.js`, `events.js`, `patients.js`, `payroll.js`, `pharmacy.js`, `prescriptions.js`, `queue.js`, `radiology.js`, `rooms.js`, `specialties.js`, `users.js`, `visits.js`.
- جميع مسارات `/api/v1/payroll` محمية بـ `authenticate` و`can('payroll:*')` و`validate()` بـ Zod.

## 3. الصلاحيات (`backend/config/permissions.js`)
- الأدوار: `ADMIN`, `RECEPTIONIST`, `DOCTOR`, `PHARMACIST`, `RADIOLOGY`, `ACCOUNTANT`, `LAB`.
- صلاحيات الرواتب المفعّلة على الفرع الحالي:
  - `payroll:profile-read`: `ADMIN`, `ACCOUNTANT`
  - `payroll:profile-write`: `ADMIN`
  - `payroll:calc`: `ADMIN`, `ACCOUNTANT`
  - `payroll:close`: `ADMIN`, `ACCOUNTANT`
  - `payroll:reopen`: `ADMIN`
  - `payroll:own-read`: `DOCTOR`
  - `payroll:pay`: `ADMIN`, `ACCOUNTANT`

## 4. الصفحات (`frontend/src/app/`)
- الإدارة: `/admin/dashboard`, `/admin/doctors`, `/admin/rooms`, `/admin/specialties`, `/admin/dental-procedures`, `/admin/clinic`, `/admin/users`, `/admin/patients`, `/admin/analytics`, `/admin/display`, `/admin/backups`, `/admin/audit`, `/admin/payroll-profiles`.
- المحاسبة: `/accounting`, `/accounting/invoices`, `/accounting/shifts`, `/accounting/closing`, `/accounting/reports`, `/accounting/services`, `/accounting/settings`, `/accounting/payroll`.
- الطبيب: `/doctor`, `/doctor/patients`, `/doctor/dental/open-treatments`, `/doctor/payroll`.
- الاستقبال والصيدلية والأشعة والمختبر والعرض والطباعة: `/reception`, `/reception/cashier`, `/pharmacy`, `/radiology`, `/lab`, `/display`, `/print/*` (بما فيها `/print/payroll-statement`).

## 5. الاعتماديات (`package.json`)
- **Backend**: `bcryptjs ^2.4.3`, `cors ^2.8.5`, `dotenv ^16.4.5`, `express ^4.19.2`, `express-mongo-sanitize ^2.2.0`, `express-rate-limit ^7.4.0`, `helmet ^7.1.0`, `jsonwebtoken ^9.0.2`, `mongoose ^8.5.3`, `morgan ^1.10.0`, `multer ^2.5.0`, `tar ^8.1.3`, `zod ^3.24.2`, dev: `supertest ^7.0.0`.
- **Frontend**: `next ^14.2.35`, `react ^18`, `react-dom ^18`, `recharts ^3.10.1`, `@fontsource-variable/cairo ^5.3.0`.

## 6. السكربتات والتوثيق والاختبارات
- `backend/scripts/`: `backfill-billed-sources.js`, `backfill-phone-normalized.js`, `backfill-queue-fields.js`, `backup-db.js`, `backup-runner.js`, `restore-db.js`, `seed-billing.js`, `seed-dental.js`, `test-clock.mjs`, `verify-backup.js`.
- `docs/`: `ACCOUNTING.md`, `API_CONVENTIONS.md`, `BACKUP_RESTORE.md`, `BILLING.md`, `DENTAL.md`, `PAYROLL.md`, `PERMISSIONS.md`.
- `backend/tests/`: `payrollService.test.js`, `payrollPeriod.test.js`, `payrollPayout.test.js`.

## 7. ملاحظات تقنية
- الفروع `feat/phase-1` و`feat/phase-2` و`feat/phase-3` و`feat/phase-5..8` ما زالت غير مدموجة في `main`؛ لذا يُنصح بدمجها بالترتيب أو توحيدها قبل بدء أي مرحلة جديدة.
- تعذر تشغيل استعلام القراءة على MongoDB عبر `node -e` في PowerShell بسبب تفسير علامة `$` في المعاملات (`ReferenceError: dotenv is not defined` عند تمرير السلسلة).
