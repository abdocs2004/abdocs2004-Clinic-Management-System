import { getLogoDataUri } from '../config/brand.js';
// قوالب مستندات PDF (HTML عربي RTL). كل النصوص المُدخلة تمر عبر esc().
import { methodLabel } from '../config/paymentMethods.js';

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const multiline = (value) => esc(value).replace(/\n/g, '<br>');

export function fmtDate(value) {
  const d = value ? new Date(value) : new Date();
  return d.toLocaleDateString('ar-EG-u-nu-latn', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: process.env.CLINIC_TIMEZONE || 'Africa/Cairo' });
}

export function fmtDateTime(value) {
  const d = value ? new Date(value) : new Date();
  return d.toLocaleString('ar-EG-u-nu-latn', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    timeZone: process.env.CLINIC_TIMEZONE || 'Africa/Cairo',
  });
}

const STYLE = `
<style>
  * { box-sizing: border-box; }
  body { font-family: 'CairoPdf', sans-serif; color: #0f172a; font-size: 13px; line-height: 1.7; margin: 0; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 12px; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .logo { height: 64px; width: auto; }
  .head h1 { margin: 0; font-size: 20px; }
  .head .meta { font-size: 11px; color: #475569; }
  .doc-title { text-align: left; }
  .doc-title .t { font-size: 17px; font-weight: 700; }
  .doc-title .n { font-size: 12px; color: #475569; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 18px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 12px; margin-bottom: 12px; }
  .grid .k { color: #64748b; font-size: 11px; }
  .grid .v { font-weight: 600; }
  .queue { grid-column: 1 / -1; text-align: center; font-size: 18px; font-weight: 800; border: 2px dashed #0f172a; border-radius: 8px; padding: 4px; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0; }
  th, td { border: 1px solid #cbd5e1; padding: 5px 8px; text-align: right; }
  th { background: #f1f5f9; font-size: 12px; }
  .totals { margin-top: 8px; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; font-weight: 600; }
  .totals .big { font-size: 15px; font-weight: 800; }
  .section { margin: 12px 0; }
  .section h3 { margin: 0 0 4px; font-size: 14px; border-right: 4px solid #0f172a; padding-right: 8px; }
  .box { border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 12px; min-height: 40px; }
  .note { margin-top: 18px; border-top: 1px dashed #94a3b8; padding-top: 8px; font-size: 12px; color: #334155; }
  .sign { margin-top: 36px; display: flex; justify-content: flex-start; }
  .sign div { min-width: 180px; text-align: center; border-top: 1px solid #0f172a; padding-top: 4px; font-size: 12px; }
</style>`;

function header(clinic, title, number, date) {
  return `
  <div class="head">
    <div class="brand">
      ${getLogoDataUri() ? `<img class="logo" src="${getLogoDataUri()}" alt="">` : ''}
      <div>
      <h1>${esc(clinic.name)}</h1>
      <div class="meta">${clinic.address ? esc(clinic.address) : ''}${clinic.address && clinic.phone ? ' — ' : ''}${clinic.phone ? `هاتف: ${esc(clinic.phone)}` : ''}</div>
      </div>
    </div>
    <div class="doc-title">
      <div class="t">${esc(title)}</div>
      ${number ? `<div class="n"><bdi>${esc(number)}</bdi></div>` : ''}
      <div class="n">${esc(fmtDateTime(date))}</div>
    </div>
  </div>`;
}

function patientGrid(patient, rows = []) {
  const cells = [
    ['اسم المريض', patient.fullName],
    ['رقم الموبايل', patient.phone],
    ...rows,
  ];
  return `<div class="grid">${cells
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `<div><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`)
    .join('')}</div>`;
}

const RECEIPT_STYLE = `
<style>
  * { box-sizing: border-box; }
  body { font-family: 'CairoPdf', sans-serif; color: #000; font-size: 11px; line-height: 1.5; margin: 0; }
  .rc { width: 100%; }
  .rc .c { text-align: center; }
  .rc .logo { height: 44px; width: auto; display: block; margin: 0 auto 2px; }
  .rc h1 { margin: 0; font-size: 14px; text-align: center; }
  .rc .sm { font-size: 9.5px; color: #333; text-align: center; }
  .rc hr { border: 0; border-top: 1px dashed #000; margin: 5px 0; }
  .rc .row { display: flex; justify-content: space-between; gap: 6px; }
  .rc .ttl { text-align: center; font-weight: 800; font-size: 13px; }
  .rc .q { text-align: center; font-weight: 800; font-size: 16px; border: 1.5px dashed #000; border-radius: 4px; margin: 4px 0; }
  .rc .it { margin: 3px 0; }
  .rc .it .d { font-weight: 600; }
  .rc .it .n { display: flex; justify-content: space-between; font-size: 10.5px; }
  .rc .tot { font-weight: 800; font-size: 13px; }
  .rc .foot { text-align: center; font-size: 10px; margin-top: 4px; }
</style>`;

export function invoiceHtml({ clinic, invoice, patient, visit, payments = [], footerNote }) {
  const cur = clinic.currency || 'ج.م';
  const logo = getLogoDataUri();
  const items = (invoice.lines || []).map((l) => `
    <div class="it"><div class="d">${esc(l.description)}</div>
    <div class="n"><span>${l.quantity} × ${l.unitPrice}${l.discountAllocated > 0 ? ` (خصم ${l.discountAllocated})` : ''}</span><b>${l.net} ${esc(cur)}</b></div></div>`).join('');
  const pay = payments.filter((p) => p.type === 'PAYMENT')
    .map((p) => `<div class="row"><span>${esc(methodLabel(p.method, p.walletProvider))}${p.reference ? ` (${esc(p.reference)})` : ''}</span><span>${p.amount} ${esc(cur)}</span></div>`).join('');
  const walkIn = visit && ['LAB', 'RADIOLOGY'].includes(visit.visitType);
  const info = [
    ['المريض', patient.fullName],
    ['الهاتف', patient.phone],
    ['التخصص', walkIn ? '' : visit?.specialty?.name],
    ['الدكتور', visit?.doctor?.name ? `د. ${visit.doctor.name}` : ''],
  ].filter(([, v]) => v).map(([k, v]) => `<div class="row"><span>${k}:</span><b>${esc(v)}</b></div>`).join('');
  return `${RECEIPT_STYLE}<div class="rc">
  ${logo ? `<img class="logo" src="${logo}" alt="">` : ''}
  <h1>${esc(clinic.name)}</h1>
  <div class="sm">${esc(clinic.address || '')}${clinic.address && clinic.phone ? ' — ' : ''}${clinic.phone ? `هاتف: ${esc(clinic.phone)}` : ''}</div>
  <hr>
  <div class="ttl">فاتورة <bdi>${esc(invoice.number || 'مسودة')}</bdi></div>
  <div class="sm">${esc(fmtDateTime(invoice.issuedAt || invoice.createdAt))}</div>
  <hr>${info}
  ${visit?.queueCode ? `<div class="q"><bdi>${esc(visit.queueCode)}</bdi></div>` : ''}
  <hr>${items}<hr>
  <div class="row"><span>المجموع</span><span>${invoice.subtotal} ${esc(cur)}</span></div>
  ${invoice.discountTotal > 0 ? `<div class="row"><span>الخصم${invoice.patientDiscount?.label ? ` (${esc(invoice.patientDiscount.label)})` : (invoice.referral?.percent ? ' (توصية)' : '')}</span><span>- ${invoice.discountTotal} ${esc(cur)}</span></div>` : ''}
  <div class="row tot"><span>الإجمالي</span><span>${invoice.total} ${esc(cur)}</span></div>
  <hr>${pay}
  <div class="row"><span>المدفوع</span><b>${invoice.paidTotal} ${esc(cur)}</b></div>
  <div class="row"><span>المتبقي</span><b>${invoice.balance} ${esc(cur)}</b></div>
  ${footerNote ? `<hr><div class="foot">${multiline(footerNote)}</div>` : ''}
  </div>`;
}

export function reportHtml({ clinic, patient, doctor, specialty, report }) {
  return `${STYLE}
  ${header(clinic, report.title || 'تقرير طبي', null, report.createdAt)}
  ${patientGrid(patient, [
    ['الرقم الطبي', patient.serialNumber],
    ['العمر', patient.age !== undefined && patient.age !== null ? `${patient.age} سنة` : ''],
    ['التخصص الطبي', specialty?.name],
    ['اسم الدكتور', doctor?.name ? `د. ${doctor.name}` : ''],
  ])}
  ${report.diagnosis ? `<div class="section"><h3>التشخيص</h3><div class="box">${multiline(report.diagnosis)}</div></div>` : ''}
  <div class="section"><h3>${esc(report.sectionTitle || 'التقرير')}</h3><div class="box">${multiline(report.content)}</div></div>
  ${report.recommendations ? `<div class="section"><h3>التوصيات</h3><div class="box">${multiline(report.recommendations)}</div></div>` : ''}
  <div class="sign"><div>توقيع الدكتور${doctor?.name ? `<br>د. ${esc(doctor.name)}` : ''}</div></div>`;
}

const RX_STYLE = `
<style>
  .rx { font-size: 11.5px; line-height: 1.55; }
  .rx .logo { height: 46px; }
  .rx .head { padding-bottom: 5px; margin-bottom: 7px; }
  .rx .head h1 { font-size: 15px; }
  .rx .doc-title .t { font-size: 14px; }
  .rx .grid { gap: 3px 12px; padding: 5px 9px; margin-bottom: 7px; }
  .rx th, .rx td { padding: 3px 5px; font-size: 11px; }
  .rx .section { margin: 7px 0; }
  .rx .section h3 { font-size: 12px; }
  .rx .box { padding: 5px 9px; min-height: 28px; }
  .rx .sign { margin-top: 22px; }
</style>`;

export function prescriptionHtml({ clinic, patient, doctor, specialty, prescription }) {
  const rows = (prescription.items || [])
    .map((m, i) => `<tr><td>${i + 1}</td><td>${esc(m.medication)}</td><td>${esc(m.dosage)}</td><td>${esc(m.frequency)}</td><td>${esc(m.duration)}</td><td>${esc(m.quantity || '')}${m.instructions ? `<br><small>${esc(m.instructions)}</small>` : ''}</td></tr>`)
    .join('');
  return `${STYLE}${RX_STYLE}<div class="rx">
  ${header(clinic, 'وصفة طبية', null, prescription.createdAt)}
  ${patientGrid(patient, [
    ['الرقم الطبي', patient.serialNumber],
    ['العمر', patient.age !== undefined && patient.age !== null ? `${patient.age} سنة` : ''],
    ['التخصص الطبي', specialty?.name],
    ['اسم الدكتور', doctor?.name ? `د. ${doctor.name}` : ''],
  ])}
  <div class="section"><h3>التشخيص</h3><div class="box">${multiline(prescription.diagnosis)}</div></div>
  <table><thead><tr><th>#</th><th>الدواء</th><th>الجرعة</th><th>التكرار</th><th>المدة</th><th>الكمية / تعليمات</th></tr></thead><tbody>${rows}</tbody></table>
  ${prescription.treatment ? `<div class="section"><h3>العلاج / الإجراء</h3><div class="box">${multiline(prescription.treatment)}</div></div>` : ''}
  ${prescription.medicalNotes ? `<div class="section"><h3>ملاحظات</h3><div class="box">${multiline(prescription.medicalNotes)}</div></div>` : ''}
  ${prescription.nextVisitDate ? `<div class="section"><h3>موعد الزيارة القادمة</h3><div class="box">${esc(fmtDate(prescription.nextVisitDate))}</div></div>` : ''}
  <div class="sign"><div>توقيع الدكتور${doctor?.name ? `<br>د. ${esc(doctor.name)}` : ''}</div></div></div>`;
}
