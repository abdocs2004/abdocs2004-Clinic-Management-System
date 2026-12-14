# دليل النشر والتشغيل — نظام إدارة العيادة

يشرح هذا الدليل خطوات نشر وتشغيل النظام في بيئة شبكة داخلية (LAN) أو على دومين خارجي باستخدام نفس الكود المصدري عبر ضبط متغيرات البيئة فقط.

---

## 1. المتطلبات الأساسية
- **Node.js**: الإصدار 18 أو أحدث (مُختبر على v22).
- **MongoDB**: قاعدة بيانات محلية (MongoDB Community Server) أو سحابية (MongoDB Atlas).
- **المنافذ (Ports)**:
  - `3000`: واجهة Next.js (نقطة الدخول للمستخدمين، وتمرّر طلبات `/api/v1/*` داخليًا إلى الخادم الخلفي).
  - `5000`: خادم Express الخلفي (Backend API).

> [!CAUTION]
> **تنبيه أمني مهم:**
> - **لا تعرّض MongoDB للإنترنت أبدًا** (اجعلها تستمع على `127.0.0.1` فقط أو خلف جدار حماية).
> - **لا تفتح المنفذ `5000` للشبكة** إذا كانت الواجهة على المنفذ `3000` تمرّر الطلبات عبر Next.js rewrites.
> - **المرفقات الطبية (`UPLOADS_DIR`):** لا تكشف مجلد الرفع عبر أي خادم ويب (Nginx/Apache/express.static) أبدًا؛ تُقدّم الملفات فقط عبر الـ API المحمي بالصلاحيات. تأكد من توفر مساحة قرص كافية، مع العلم أن `npm run backup` يشمل نسخ هذا المجلد تلقائيًا.

---

## 2. السيناريو أ: جهاز واحد في العيادة يعمل كخادم (Windows LAN)

في هذا السيناريو يعمل جهاز واحد كخادم للنظام، وتدخل بقية أجهزة الاستقبال والأطباء والصيدلية والأشعة من المتصفح عبر الشبكة المحلية.

### 1) معرفة وتثبيت عنوان IP للخادم
- افتح موجه الأوامر (`cmd`) ونفّذ:
  ```cmd
  ipconfig
  ```
  ابحث عن `IPv4 Address` (مثال: `192.168.1.50`).
- **تثبيت الـ IP:** يُنصح بربط عنوان MAC الخاص بجهاز الخادم بـ IP ثابت من إعدادات الراوتر (DHCP Reservation) أو ضبط Static IP من إعدادات شبكة Windows حتى لا يتغير العنوان بعد إعادة التشغيل.

### 2) فتح المنفذ 3000 في جدار حماية Windows
نفّذ الأمر التالي في `cmd` أو `PowerShell` بصلاحيات المسؤول (Administrator):
```cmd
netsh advfirewall firewall add rule name="Clinic System Frontend (3000)" dir=in action=allow protocol=TCP localport=3000
```
*(لا تفتح المنفذ `5000` لأن الواجهة تمرّر الطلبات داخليًا عبر `127.0.0.1:5000`.)*

### 3) إعداد ملفات البيئة
**`backend/.env`:**
```env
NODE_ENV=production
HOST=0.0.0.0
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/clinic
JWT_SECRET=replace-with-a-very-long-random-secret-at-least-32-chars
FRONTEND_URL=http://192.168.1.50:3000,http://localhost:3000
TRUST_PROXY=false
CLINIC_TIMEZONE=Africa/Cairo
```

**`frontend/.env.local`:**
```env
BACKEND_INTERNAL_URL=http://127.0.0.1:5000
# اترك NEXT_PUBLIC_API_URL غير مضبوط لتستخدم الواجهة المسار النسبي /api/v1 تلقائيًا
```

### 4) البناء والتشغيل التلقائي عند إقلاع الجهاز (PM2)
```cmd
cd backend
npm install --omit=dev
npm run seed
npm run backfill:phones -- --dry-run   # معاينة توحيد أرقام الهواتف على قاعدة بيانات قائمة
npm run backfill:phones                # تطبيق التوحيد مرة واحدة بعد التحديث

cd ..\frontend
npm install
npm run build
```
لتشغيل الخدمتين تلقائيًا عبر `pm2`:
```cmd
npm install -g pm2
cd backend
pm2 start server.js --name clinic-backend
cd ..\frontend
pm2 start npm --name clinic-frontend -- start
pm2 save
```
*(على Windows يمكن استخدام `pm2-windows-startup` أو جدولة `pm2 resurrect` في Task Scheduler عند بدء التشغيل.)*

---

## 3. السيناريو ب: MongoDB محلية والنسخ الاحتياطي

### رابط الاتصال المحلي
```env
MONGO_URI=mongodb://127.0.0.1:27017/clinic
```

### النسخ الاحتياطي اليدوي (`mongodump`)
```cmd
mongodump --uri="mongodb://127.0.0.1:27017/clinic" --out="C:\Backups\clinic\%DATE:~-4,4%-%DATE:~-10,2%-%DATE:~-7,2%"
```

### جدولة النسخ الاحتياطي يوميًا عبر Windows Task Scheduler
1. احفظ أمر `mongodump` في ملف `C:\Backups\backup-clinic.bat`.
2. أنشئ مهمة مجدولة يوميًا (مثلًا الساعة 2:00 صباحًا) عبر:
   ```cmd
   schtasks /create /tn "ClinicMongoBackup" /tr "C:\Backups\backup-clinic.bat" /sc daily /st 02:00 /ru SYSTEM
   ```

---

## 4. السيناريو ج: دومين خارجي أو استضافة سحابية

### 1) خادم خاص مع Reverse Proxy وHTTPS (مثال Caddy)
```caddyfile
clinic.example.com {
    reverse_proxy 127.0.0.1:3000
}
```
أو عبر **Nginx**:
```nginx
server {
    listen 443 ssl;
    server_name clinic.example.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
في هذه الحالة اضبط في `backend/.env`:
```env
TRUST_PROXY=1
FRONTEND_URL=https://clinic.example.com
```

### 2) الاستضافة السحابية (Render / Vercel + MongoDB Atlas)
- **Backend (Render):** الجذر `backend/`، أمر البناء `npm install`، أمر التشغيل `npm start`، مع ضبط `MONGO_URI`، `JWT_SECRET` (≥ 32 حرفًا)، `FRONTEND_URL`، `TRUST_PROXY=1`، `CLINIC_TIMEZONE=Africa/Cairo`، `NODE_ENV=production`.
- **Frontend (Vercel أو Render):** الجذر `frontend/`، مع ضبط `NEXT_PUBLIC_API_URL=https://your-backend.onrender.com/api/v1` (أو `BACKEND_INTERNAL_URL` إذا كانا على نفس الشبكة الداخلية).

---

## 5. جدول متغيرات البيئة

| المكون | المتغير | مطلوب؟ | القيمة الافتراضية | الوصف |
|---|---|---|---|---|
| Backend | `MONGO_URI` | نعم | — | رابط الاتصال بـ MongoDB |
| Backend | `JWT_SECRET` | نعم | — | مفتاح توقيع JWT (≥ 32 حرفًا في الإنتاج) |
| Backend | `HOST` | لا | `0.0.0.0` | عنوان الاستماع للشبكة |
| Backend | `PORT` | لا | `5000` | منفذ الخادم الخلفي |
| Backend | `NODE_ENV` | لا | `development` | بيئة التشغيل (`development` \| `production` \| `test`) |
| Backend | `FRONTEND_URL` | لا | `http://localhost:3000` | النطاقات المسموحة في CORS مفصولة بفاصلة |
| Backend | `TRUST_PROXY` | لا | `false` | تفعيل الثقة في ترويسات البروكسي (`1` أو `true` خلف Nginx/Caddy/Render) |
| Backend | `CLINIC_TIMEZONE` | لا | `Africa/Cairo` | المنطقة الزمنية للعيادة لحساب اليوم والطوابير |
| Backend | `DEFAULT_COUNTRY_CODE` | لا | `20` | رمز الدولة الافتراضي لتوحيد أرقام الهواتف المحلية |
| Backend | `UPLOADS_DIR` | لا | `backend/uploads` | مجلد حفظ المرفقات الطبية (يُحوّل لمسار مطلق) |
| Backend | `MAX_UPLOAD_MB` | لا | `10` | الحد الأقصى لحجم المرفق المرفوع بالميجابايت |
| Backend | `SEED_PASSWORD` | لا | `ChangeMe123!` | كلمة مرور الحسابات التجريبية عند تشغيل `seed` |
| Backend | `BACKUP_DIR` | لا | `backend/backups` | مجلد حفظ النسخ الاحتياطية |
| Backend | `BACKUP_PASSPHRASE` | لا | — | كلمة سر تشفير النسخ الاحتياطية (AES-256-GCM) |
| Backend | `BACKUP_TIMES` | لا | `22:00` | أوقات النسخ الافتراضية بتوقيت العيادة |
| Backend | `MAX_DISPLAY_IMAGE_MB` | لا | `10` | الحد الأقصى لحجم صورة شاشة العرض (MB) |
| Backend | `MAX_DISPLAY_VIDEO_MB` | لا | `200` | الحد الأقصى لحجم فيديو شاشة العرض (MB) |
| Backend | `MAX_DISPLAY_MEDIA_TOTAL_MB` | لا | `2048` | الحد الإجمالي لوسائط شاشة العرض (MB) |
| Backend | `MAX_DISPLAY_MEDIA_ITEMS` | لا | `100` | الحد الأقصى لعدد عناصر وسائط العرض |
| Backend | `REQUEST_TIMEOUT_MS` | لا | `900000` | مهلة طلبات الخادم لرفع الفيديوهات الكبيرة |
| Frontend | `BACKEND_INTERNAL_URL` | لا | `http://127.0.0.1:5000` | عنوان الباك إند الداخلي لـ Next.js rewrites (يُقرأ وقت `next build`) |
| Frontend | `NEXT_PUBLIC_API_URL` | لا | `/api/v1` | عنوان API خارجي بديل عند فصل الدومين |

---

## 6. استكشاف الأخطاء (Troubleshooting)

- **لا أستطيع الدخول من جهاز آخر على الشبكة:**
  - تأكد من فتح المنفذ `3000` في Windows Firewall، وأنك تستخدم عنوان IP الصحيح للخادم (`http://<IP>:3000`).
- **رسالة خطأ CORS في المتصفح:**
  - تأكد أن `FRONTEND_URL` في `backend/.env` يحتوي على نفس البروتوكول والعنوان والمنفذ الذي تفتح منه المتصفح (مثال: `http://192.168.1.50:3000`).
- **الخط العربي لا يظهر أو يتأخر بدون إنترنت:**
  - تأكد من بناء الواجهة عبر `npm run build` مع اتصال إنترنت مرة واحدة ليُضمّن `next/font/google` خط `Cairo` محليًا، وفي حال عدم توفره ستعمل الواجهة تلقائيًا بالخطوط الاحتياطية (`Tahoma, 'Segoe UI', sans-serif`).
- **الأدوار أو بداية اليوم تتصرف بتوقيت خاطئ:**
  - افحص نقطة `/api/health` للتأكد من قيمة `timezone` وتأكد من ضبط `CLINIC_TIMEZONE=Africa/Cairo` في `backend/.env`.

---

## 7. شاشة الانتظار والتحديث اللحظي (SSE)

- **المنفذ والبروكسي:** تُفتح شاشة الانتظار على المنفذ `3000` فقط عبر Next.js (`/display?key=<DISPLAY_KEY>`)، ولا يُكشف منفذ الباك إند (`5000`) على الشبكة.
- **عملية واحدة للباك إند:** يعمل `realtimeHub` في الذاكرة المحلية للعملية؛ لذلك يجب تشغيل الباك إند كعملية واحدة فقط (عدم استخدام وضع `cluster` في PM2).
- **إعداد Nginx (إن وُجد):** عطّل التخزين المؤقت للبث (`proxy_buffering off;`) واضبط مهلة قراءة طويلة (`proxy_read_timeout 3600s;`) لمساري `/api/v1/events/stream` و`/api/v1/display/stream`.
- **إعداد Caddy (إن وُجد):** أضف `flush_interval -1` في كتلة `reverse_proxy` لضمان تمرير أحداث SSE فورًا.
- **الصوت العربي على جهاز العرض:** استخدم Chrome أو Edge مع تفعيل حزمة الصوت العربي في النظام (`ar-EG` أو `ar-SA`). عند تعذر وجود صوت عربي في المتصفح، يعمل النظام تلقائيًا بنغمة تنبيه مزدوجة عبر WebAudio دون الحاجة لملفات صوتية أو إنترنت.

---

## 8. وسائط شاشة النداء (صور وفيديو)

- **الحدود والمواصفات الموصى بها:** صور JPG/PNG/WEBP حتى `10MB` وفيديو MP4 (H.264) أو WEBM حتى `200MB` (الافتراضي)، بدقة أفقية `1920×1080` وبحجم معقول لضمان سرعة التحميل على الشبكة المحلية.
- **الاعتماد على الشبكة الداخلية:** تُبث الوسائط مباشرة من الخادم عبر `/api/v1/display/media/file/:id` بدعم `Range` (`206`) وتخزين مؤقت طويل (`immutable`) لأن الرابط يحمل بصمة المحتوى `v`.
- **أثر الحجم على النسخ الاحتياطي:** تُستثنى وسائط الشاشة من النسخ الاحتياطي افتراضيًا (`includeDisplayMedia: false`) لتفادي تضخم الأرشيف، ويمكن تفعيل تضمينها من صفحة النسخ الاحتياطي.
- **مهلة الرفع:** يُضبط `server.requestTimeout` بقيمة `REQUEST_TIMEOUT_MS` (الافتراضي 15 دقيقة) لدعم رفع الفيديوهات الكبيرة دون التأثير على بث SSE.
- **تشخيص شاشة العرض (`?debug=1`):** عند فتح `/display?key=<KEY>&debug=1` تظهر لوحة تشخيص صغيرة في زاوية الشاشة تعرض: عدد عناصر القائمة، الفهرس الحالي، نوع العنصر وعنوانه، حالة HTTP، `naturalWidth` للصورة أو `readyState` و`errorCode` للفيديو، وآخر خطأ. يُنصح دائمًا بتصدير الفيديو بصيغة MP4 بترميز H.264 لضمان عمله على جميع المتصفحات.
- **بيانات العيادة والطباعة:** تُضبط بيانات العيادة (الاسم والهاتف والعنوان والعملة) من `/admin/clinic`. عند الطباعة من المتصفح (`/print/dental-record` و`/print/treatment-plan`) يُنصح باختيار ورق `A4` وإلغاء خيار "الرأس والتذييل" (Headers & Footers)، ويمكن حفظها كـ PDF مباشرة من نافذة الطباعة.
- **طباعة الإيصالات والفواتير:** إيصال الدفع (`/print/receipt`) مصمم لورق الكاشير الحراري `80mm`، والفاتورة (`/print/invoice`) لورق `A4`. يُستحسن إيقاف الرأس والتذييل في المتصفح.
- **طباعة الإقفال والوردية:** `/print/day-closing` و`/print/shift` مصممان لورق `A4` مع إخفاء أزرار التحكم عند الطباعة.
