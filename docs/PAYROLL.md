# وحدة رواتب وعمولات الأطباء (Payroll)

## 1. نموذج التعويضات (`CompensationProfile`)
- لكل طبيب ملف تعويضات مرتبط بتاريخ سريان `effectiveFrom` (لا يتأثر الحساب بأي تعديل مستقبلي لتاريخ لاحق).
- يشمل:
  - `baseSalaryCents`: الراتب الأساسي الشهري بالسنتات.
  - `rules[]`: `{ category, percentBp (0–10000), basis: NET | GROSS, attribution: PERFORMER | REQUESTER }`.
  - `supplyDeduction`: `{ type: NONE | PERCENT_OF_REVENUE | FIXED_PER_VISIT, value }`.
  - `commissionTrigger`: `ISSUED` أو `PAID`.

## 2. محرك الحساب والفترات (`PayrollPeriod` & `PayrollStatement`)
- يستبعد الفواتير الملغاة (`VOID`) والمسودات (`DRAFT`).
- يخصم الاستردادات (`REFUND_CLAWBACK`) في الفترة التي حدث فيها الاسترداد موزعًا نسبيًا عبر `allocateProportionally`.
- يدعم التعديلات اليدوية (`PayrollAdjustment`: `ADVANCE`, `PENALTY`, `BONUS`) قبل الإقفال فقط.
- عند الإقفال (`POST /api/v1/payroll/periods/:month/close`) تُحفظ لقطة ثابتة (`PayrollStatement`) لا تتغير لاحقًا.
- إعادة الفتح (`POST /api/v1/payroll/periods/:month/reopen`) مقصورة على `ADMIN` بسبب موثق وترفع رقم الإصدار `revision`.

## 3. الصرف المرتبط بالصندوق (`CashShift` & `CashMovement`)
- لا يُسجَّل صرف (`POST /api/v1/payroll/statements/:id/pay`) إلا لكشف معتمد في فترة مقفلة (`CLOSED`) مع وجود وردية نقدية مفتوحة (`CashShift OPEN`) للمستخدم.
- يُنشأ `CashMovement` من نوع `CASH_OUT` يدخل في معادلة `expectedCash` وتقارير الورديات.
- يدعم الصرف الجزئي (`PARTIAL`) والكامل (`PAID`) مع منع الصرف الزائد ومنع التكرار عبر `idempotencyKey`.

## 4. الصلاحيات
- `payroll:profile-read`: `ADMIN`, `ACCOUNTANT`
- `payroll:profile-write`: `ADMIN`
- `payroll:calc`: `ADMIN`, `ACCOUNTANT`
- `payroll:close`: `ADMIN`, `ACCOUNTANT`
- `payroll:reopen`: `ADMIN`
- `payroll:pay`: `ADMIN`, `ACCOUNTANT`
- `payroll:own-read`: `DOCTOR` (للقراءة فقط لكشوفه المعتمدة)
