# مصفوفة الصلاحيات وقواعد الملكية (RBAC)

تُدار جميع صلاحيات النظام مركزيًا من ملف `backend/config/permissions.js` عبر الـ Middleware `can('resource:action')` في `backend/middleware/can.js`.

## 1. جدول الصلاحيات (الدور × الصلاحية)

| الصلاحية | `ADMIN` | `RECEPTIONIST` | `DOCTOR` | `PHARMACIST` | `RADIOLOGY` | `ACCOUNTANT` | `LAB` |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `patients:create` / `update` / `deactivate` / `reactivate` | — | ✓ | — | — | — | — | — |
| `patients:read` | ✓ | ✓ | ✓ (مرضاه فقط) | ✓ | — | — | — |
| `patients:history` | ✓ | — | ✓ (مرضاه فقط) | — | — | — | — |
| `patients:history-summary` | — | ✓ | — | — | — | — | — |
| `patients:clinical-read` | ✓ | — | ✓ (مرضاه فقط) | — | — | — | — |
| `patients:safety-read` | — | — | — | ✓ (الحساسية والأدوية المستمرة) | — | — | — |
| `patients:clinical-update` | — | — | ✓ (مرضاه فقط) | — | — | — | — |
| `patients:timeline` | ✓ | ✓ (زيارات فقط) | ✓ (مرضاه فقط) | — | — | — | — |
| `timeline:clinical` | ✓ | — | ✓ (مرضاه فقط) | — | — | — | — |
| `attachments:upload` | ✓ | — | ✓ (مرضاه فقط) | — | — | — | — |
| `attachments:read` | ✓ | — | ✓ (مرضاه فقط) | — | — | — | — |
| `attachments:remove` | ✓ | — | — | — | — | — | — |
| `visits:create` / `urgent` / `cancel` / `today` | — | ✓ | — | — | — | — | — |
| `visits:call` / `recall` / `postpone` | — | ✓ | ✓ (مالك الزيارة) | — | — | — | — |
| `visits:call-next` / `draft` | — | — | ✓ (مالك الزيارة) | — | — | — | — |
| `visits:reassign` | ✓ | ✓ | — | — | — | — | — |
| `rooms:read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `rooms:write` | ✓ | — | — | — | — | — | — |
| `visits:queue` | — | ✓ | ✓ (زياراته فقط) | — | — | — | — |
| `visits:dashboard` | — | ✓ | ✓ | ✓ | — | — | — |
| `visits:start` / `visits:consult` | — | — | ✓ (مالك الزيارة) | — | — | — | — |
| `visits:read` | — | ✓ (بلا محتوى طبي) | ✓ (مالك الزيارة) | ✓ (الزيارة + الروشتة) | — | — | — |
| `prescriptions:list` / `prescriptions:read` | — | — | ✓ (روشتاته فقط) | ✓ | — | — | — |
| `prescriptions:patient-list` | — | — | ✓ (مرضاه فقط) | ✓ | — | — | — |
| `prescriptions:search-patients` / `dispense` | — | — | — | ✓ | — | — | — |
| `radiology:create` | — | — | ✓ (أثناء الكشف) | — | — | — | — |
| `radiology:list` | ✓ | — | — | — | ✓ | — | — |
| `radiology:dashboard` / `process` | — | — | — | — | ✓ | — | — |
| `radiology:read-visit` | ✓ | — | ✓ (مالك الزيارة) | — | ✓ | — | — |
| `radiology:read-patient` | ✓ | — | ✓ (مرضاه فقط) | — | ✓ | — | — |
| `radiology:cancel` | — | — | ✓ (صاحب الطلب) | — | ✓ | — | — |
| `specialties:read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `specialties:write` | ✓ | — | — | — | — | — | — |
| `admin:manage` / `users:manage` | ✓ | — | — | — | — | — | — |
| `audit:read` | ✓ | — | — | — | — | — | — |
| `visits:force-close` | ✓ | — | — | — | — | — | — |
| `events:subscribe` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `settings:display` | ✓ | — | — | — | — | — | — |
| `backups:read` / `run` / `configure` / `download` | ✓ | — | — | — | — | — | — |
| `dental:read` | ✓ | — | ✓ (مرضاه فقط) | — | — | — | — |
| `dental:write` | — | — | ✓ (مالك الزيارة) | — | — | — | — |
| `dental:void-admin` | ✓ | — | — | — | — | — | — |
| `dental-procedures:read` | ✓ | — | ✓ | — | — | — | — |
| `dental-procedures:write` | ✓ | — | — | — | — | — | — |
| `dental-plan:read` | ✓ | — | ✓ (مرضاه فقط) | — | — | — | — |
| `dental-plan:write` | — | — | ✓ (مرضاه فقط) | — | — | — | — |
| `dental:print` | ✓ | — | ✓ (مرضاه فقط) | — | — | — | — |
| `dental:open-treatments` | ✓ | — | ✓ (حالاته فقط) | — | — | — | — |
| `clinic:read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `clinic:write` | ✓ | — | — | — | — | — | — |
| `services:read` | ✓ | ✓ | ✓ | — | — | — | ✓ |
| `services:write` | ✓ | — | — | — | — | — | ✓ |
| `invoices:read` / `create` / `edit` | ✓ | ✓ | — | — | — | — | ✓ |
| `invoices:override-price` / `approve-discount` / `void` | ✓ | — | — | — | — | — | ✓ |
| `payments:create` | ✓ | ✓ | — | — | — | — | ✓ |
| `payments:refund` | ✓ | — | — | — | — | — | ✓ |
| `shifts:own` | ✓ | ✓ | — | — | — | — | ✓ |
| `shifts:manage` | ✓ | — | — | — | — | — | ✓ |
| `billing:status` | ✓ | ✓ | — | — | — | — | ✓ |
| `shifts:review` / `closing:read` / `closing:close` | ✓ | — | — | — | — | — | ✓ |
| `closing:reopen` | ✓ | — | — | — | — | — | — |
| `reports:finance` / `accounting:alerts` | ✓ | — | — | — | — | — | ✓ |
| `billing:config-read` | ✓ | ✓ | — | — | — | — | ✓ |
| `billing:config-write` | ✓ | — | — | — | — | — | ✓ |

## 2. قواعد الملكية على مستوى السجل (`backend/utils/access.js`)
- **`assertOwnsVisit(visit, user)`**: يتحقق من أن الطبيب هو نفسه `visit.doctor` وأن تخصصه يطابق `visit.specialty`؛ وإلا يُرجع `403`.
- **`assertTreatingDoctor(patientId, user)`**: يتحقق من وجود زيارة واحدة على الأقل بين الطبيب والمريض (`Visit.exists({ patient, doctor })`) قبل السماح بقراءة بيانات المريض أو تاريخه أو روشتاته أو أشعته؛ وإلا يُرجع `403`.
