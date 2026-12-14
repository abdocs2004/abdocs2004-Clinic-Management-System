# التغييرات منذ النقطة المرجعية (`v0.14.0-billing-b`)

## ملخص تنفيذي
| البند | القيمة |
|---|---|
| النقطة المرجعية | `v0.14.0-billing-b` |
| عدد الـ commits بعد المرجع (على جميع الفروع) | 24 commit |
| الملفات غير المرتكبة (`git status`) | 0 (النسخة العاملة نظيفة) |
| الفروع غير المدموجة في `main` | `feat/phase-1-display-sound`, `feat/phase-2-msa-arabic`, `feat/phase-3-mobile-responsive`, `feat/phase-5-payroll-profiles`, `feat/phase-6-payroll-calc`, `feat/phase-7-payroll-closing`, `feat/phase-8-payroll-payout` |
| حالة المرحلة 9-أ (المشتريات والمصروفات والمخزون) | **غير منفذة** |
| حالة المرحلة 10-أ (الرواتب) | **منفذة جزئيًا / بنسخة مخصصة لرواتب وعمولات الأطباء (المراحل 5 و6 و7 و8 على فروع مستقلة)** |

### أهم 10 تغييرات بعد المرجع
1. `dbc7911` (`main`): إصلاح شريط التنقل في `frontend/src/app/accounting/services/page.jsx` لاستخدام `AccountingNav`.
2. `5457ff9` + `3de05b1` (`feat/phase-1-display-sound`): جعل صوت النداء ونغمته وصوت المتصفح العربي وقوالب النطق في `/display` قابلة للضبط من `/admin/display`.
3. `61367de` (`feat/phase-2-msa-arabic`): إنشاء `docs/GLOSSARY_AR.md` و`frontend/src/lib/format.js` وتوحيد الفصحى المبسطة (استبدال «روشتة» بـ «وصفة طبية»).
4. `ea5d722`..`53daead` (`feat/phase-3-mobile-responsive`): تأسيس التجاوب مع الموبايل (`globals.css`, `Navbar`, `ResponsiveModal`, `ResponsiveTable`, `ScrollTabs`, لوحة الطبيب والمحاسب والصيدلية والأشعة والمختبر).
5. `b52ddbe`..`a386477` (`feat/phase-5-payroll-profiles`): نموذج `CompensationProfile` وواجهات CRUD لإعداد ملفات تعويضات الأطباء وصلاحيات `payroll:profile-read/write` وشاشة `/admin/payroll-profiles`.
6. `d45b29c`..`6cba6ed` (`feat/phase-6-payroll-calc`): محرك حساب راتب الطبيب (`payrollService.js`) و`GET /api/v1/payroll/preview` وشاشة `/accounting/payroll` واختبارات وحدة.
7. `cd37c8e` + `b13db65` (`feat/phase-7-payroll-closing`): نماذج `PayrollPeriod` و`PayrollAdjustment` و`PayrollStatement` وإقفال الفترة وإعادة الفتح وتصدير CSV وشاشة `/doctor/payroll` و`/print/payroll-statement`.
8. `398dc77` (`feat/phase-8-payroll-payout`): صرف الرواتب المرتبط بالصندوق (`CashShift` / `CashMovement` `CASH_OUT`) وتقارير الرواتب CSV وتوثيق `docs/PAYROLL.md`.
9. `935ff8a` + `bc98734` + `d710154` + `2e99b95` (`feat/phase-8-payroll-payout`): تعميم التجاوب على الموبايل لجميع صفحات المدير والطبيب والمحاسب والصيدلية.

---

## حالة Git
- `git status`: نظيف (لا ملفات معدلة أو غير متتبعة).
- `git stash list`: فارغ.
- الوسوم الموجودة: `v0.2.0-phase1a` حتى `v0.14.0-billing-b`. لا توجد وسوم `v0.15.0-purchasing-a` أو `v0.16.0-payroll-a`.
- الفرع الحالي (`HEAD`): `feat/phase-8-payroll-payout` (`2e99b95`).

---

## فحص تنفيذ 9-أ و10-أ
- **9-أ (المشتريات والمصروفات والمخزون): غير منفذة**
  - لا توجد نماذج `Supplier` أو `Item` أو `StockBatch` أو `PurchaseInvoice` أو `Expense` في `backend/models/`.
  - لا يوجد `backend/services/purchasingService.js`.
- **10-أ (الرواتب): منفذة بنسخة مخصصة لرواتب وعمولات الأطباء (على الفروع `feat/phase-5` حتى `feat/phase-8` غير المدموجة في `main`)**
  - الموجودة: `CompensationProfile.js`, `PayrollPeriod.js`, `PayrollAdjustment.js`, `PayrollStatement.js`، وخدمات `payrollProfileService.js`, `payrollService.js`, `payrollPeriodService.js`, `payrollPayoutService.js`، و`docs/PAYROLL.md`.
  - غير الموجودة: نموذج `Employee` العام لبقية الموظفين، والحقل `Invoice.fullyPaidAt`، والحقل `Service.defaultPerformedBy` (تم الاعتماد على `performedBy` و`orderedBy` الموجودين مسبقًا في `Invoice.lines`).

---

## تفاصيل التغييرات حسب المجال
### 1. الإدارة وشاشة العرض (`feat/phase-1-display-sound`)
- **الملفات**: `backend/services/displayMediaService.js`, `backend/validators/adminValidators.js`, `backend/controllers/displayController.js`, `frontend/src/lib/announcer.js`, `frontend/src/app/display/page.jsx`, `frontend/src/app/admin/display/page.jsx`.
- **الأثر**: توسيع `display.config` في `Setting` بحقول الصوت الاختيارية دون بيانات مرضى في `GET /api/v1/display/state`.

### 2. اللغة والتنسيق (`feat/phase-2-msa-arabic`)
- **الملفات**: `docs/GLOSSARY_AR.md`, `frontend/src/lib/format.js`, وتحديث نصوص «روشتة» إلى «وصفة طبية» في 8 ملفات.

### 3. التجاوب مع الموبايل (`feat/phase-3-mobile-responsive` + `feat/phase-8-payroll-payout`)
- **الملفات**: `frontend/src/app/globals.css`, `Navbar.jsx`, `AdminNav.jsx`, `AccountingNav.jsx`, `ResponsiveModal.jsx`, `ResponsiveTable.jsx`, `ScrollTabs.jsx`، وصفحات `/admin/*` و`/doctor/*` و`/accounting/*` و`/pharmacy`.

### 4. رواتب وعمولات الأطباء (`feat/phase-5` .. `feat/phase-8`)
- **النماذج الجديدة**: `CompensationProfile`, `PayrollPeriod`, `PayrollAdjustment`, `PayrollStatement`.
- **المسارات الجديدة**: `/api/v1/payroll/*` (`profiles`, `doctors`, `preview`, `periods/:month`, `adjustments`, `statements`, `my-statements`, `reports`).
- **الصلاحيات الجديدة**: `payroll:profile-read`, `payroll:profile-write`, `payroll:calc`, `payroll:close`, `payroll:reopen`, `payroll:own-read`, `payroll:pay`.
- **الاختبارات**: `backend/tests/payrollService.test.js`, `payrollPeriod.test.js`, `payrollPayout.test.js` (8 اختبارات وحدة ناجحة).
