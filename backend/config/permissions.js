import { USER_ROLES } from '../models/User.js';

export const PERMISSIONS = {
  'patients:create': ['RECEPTIONIST', 'ADMIN'],
  'patients:update': ['RECEPTIONIST', 'ADMIN'],
  'patients:deactivate': ['RECEPTIONIST', 'ADMIN'],
  'patients:reactivate': ['RECEPTIONIST', 'ADMIN'],
  'patients:discount': ['ADMIN'],
  'patients:export': ['ADMIN'],
  'patients:delete': ['ADMIN'],
  'patients:staff-relative': ['RECEPTIONIST', 'ADMIN', 'LAB', 'RADIOLOGY', 'PHARMACIST'],
  'patients:read': ['RECEPTIONIST', 'DOCTOR', 'PHARMACIST', 'ADMIN'],
  'patients:history': ['DOCTOR', 'ADMIN'],
  'patients:history-summary': ['RECEPTIONIST'],
  'patients:clinical-read': ['DOCTOR', 'ADMIN'],
  'patients:safety-read': ['PHARMACIST'],
  'patients:clinical-update': ['DOCTOR'],
  'patients:timeline': ['RECEPTIONIST', 'DOCTOR', 'ADMIN'],
  'timeline:clinical': ['DOCTOR', 'ADMIN'],

  'attachments:upload': ['DOCTOR', 'ADMIN'],
  'attachments:read': ['DOCTOR', 'ADMIN'],
  'attachments:remove': ['ADMIN'],

  'visits:create': ['RECEPTIONIST'],
  'visits:pricing': ['RECEPTIONIST'],
  'visits:call': ['RECEPTIONIST', 'DOCTOR'],
  'visits:recall': ['RECEPTIONIST', 'DOCTOR'],
  'visits:postpone': ['RECEPTIONIST', 'DOCTOR'],
  'visits:call-next': ['DOCTOR'],
  'visits:reassign': ['RECEPTIONIST', 'ADMIN'],
  'visits:draft': ['DOCTOR'],
  'visits:urgent': ['RECEPTIONIST'],
  'visits:cancel': ['RECEPTIONIST'],
  'visits:today': ['RECEPTIONIST'],
  'visits:queue': ['RECEPTIONIST', 'DOCTOR'],
  'visits:dashboard': ['RECEPTIONIST', 'DOCTOR', 'PHARMACIST'],
  'visits:start': ['DOCTOR'],
  'visits:consult': ['DOCTOR'],
  'visits:read': ['RECEPTIONIST', 'DOCTOR', 'PHARMACIST'],

  'rooms:read': [...USER_ROLES],
  'rooms:write': ['ADMIN'],

  'prescriptions:list': ['PHARMACIST', 'DOCTOR'],
  'prescriptions:read': ['PHARMACIST', 'DOCTOR'],
  'prescriptions:patient-list': ['PHARMACIST', 'DOCTOR'],
  'prescriptions:search-patients': ['PHARMACIST'],
  'prescriptions:dispense': ['PHARMACIST'],

  'radiology:list': ['RADIOLOGY', 'ADMIN'],
  'radiology:dashboard': ['RADIOLOGY'],
  'radiology:process': ['RADIOLOGY'],
  'radiology:read-visit': ['DOCTOR', 'RADIOLOGY', 'ADMIN'],
  'radiology:read-patient': ['DOCTOR', 'RADIOLOGY', 'ADMIN'],

  'lab:list': ['LAB', 'ADMIN'],
  'lab:dashboard': ['LAB'],
  'lab:process': ['LAB'],
  'lab:read-visit': ['DOCTOR', 'LAB', 'ADMIN'],
  'lab:read-patient': ['DOCTOR', 'LAB', 'ADMIN'],

  // كتالوج خدمات المعمل والأشعة (الإدارة تتحكم؛ غيرها يقرأ النشط فقط)
  'medicalCatalog:read': ['ADMIN', 'DOCTOR', 'RECEPTIONIST', 'ACCOUNTANT', 'LAB', 'RADIOLOGY'],
  'medicalCatalog:write': ['ADMIN'],

  // طلبات الخدمات الطبية: الدكتور يطلب، الاستقبال يفوتر، الإلغاء بصلاحية معتمدة
  'medicalOrders:draft': ['DOCTOR'],
  'medicalOrders:read-visit': ['DOCTOR', 'RECEPTIONIST', 'ADMIN', 'ACCOUNTANT'],
  'medicalOrders:pending': ['RECEPTIONIST', 'ADMIN', 'ACCOUNTANT'],
  'medicalOrders:invoice': ['RECEPTIONIST', 'ADMIN'],
  'medicalOrders:cancel': ['ADMIN', 'ACCOUNTANT'],

  // مستندات PDF: تقارير الدكتور والوصفات ونتائج الأشعة والتحاليل والفواتير
  'documents:read': ['RECEPTIONIST', 'DOCTOR', 'ADMIN', 'LAB', 'RADIOLOGY'],
  'documents:print': ['RECEPTIONIST'],
  'documents:regenerate': ['RECEPTIONIST', 'DOCTOR'],
  'reports:create': ['DOCTOR'],
  'reports:read': ['DOCTOR', 'RECEPTIONIST', 'ADMIN'],

  // توصية أقارب الدكتور
  'referrals:own': ['DOCTOR', 'LAB', 'RADIOLOGY', 'PHARMACIST'],
  'referrals:lookup': ['RECEPTIONIST', 'ADMIN'],

  // موظفو الاستقبال والمدفوعات
  'payments:list': ['RECEPTIONIST', 'ACCOUNTANT', 'ADMIN'],

  'specialties:read': [...USER_ROLES],
  'specialties:write': ['ADMIN'],

  'admin:manage': ['ADMIN'],
  'users:manage': ['ADMIN'],
  'audit:read': ['ADMIN'],
  'visits:force-close': ['ADMIN'],
  'backups:read': ['ADMIN'],
  'backups:run': ['ADMIN'],
  'backups:configure': ['ADMIN'],
  'backups:download': ['ADMIN'],
  'dental:read': ['DOCTOR', 'ADMIN'],
  'dental:write': ['DOCTOR'],
  'dental:void-admin': ['ADMIN'],
  'dental-procedures:read': ['DOCTOR', 'ADMIN'],
  'dental-procedures:write': ['ADMIN'],
  'dental-plan:read': ['DOCTOR', 'ADMIN'],
  'dental-plan:write': ['DOCTOR'],
  'dental:print': ['DOCTOR', 'ADMIN'],
  'dental:open-treatments': ['DOCTOR', 'ADMIN'],
  'clinic:read': [...USER_ROLES],
  'clinic:write': ['ADMIN'],
  'services:read': ['RECEPTIONIST', 'ACCOUNTANT', 'ADMIN', 'DOCTOR'],
  'services:write': ['ACCOUNTANT', 'ADMIN'],
  'invoices:read': ['RECEPTIONIST', 'ACCOUNTANT', 'ADMIN'],
  'invoices:create': ['RECEPTIONIST', 'ACCOUNTANT', 'ADMIN'],
  'invoices:edit': ['RECEPTIONIST', 'ACCOUNTANT', 'ADMIN'],
  'invoices:override-price': ['ACCOUNTANT', 'ADMIN'],
  'invoices:approve-discount': ['ACCOUNTANT', 'ADMIN'],
  'invoices:void': ['ACCOUNTANT', 'ADMIN'],
  'payments:create': ['RECEPTIONIST', 'ACCOUNTANT', 'ADMIN'],
  'payments:refund': ['ACCOUNTANT', 'ADMIN'],
  'shifts:own': ['RECEPTIONIST', 'ACCOUNTANT', 'ADMIN'],
  'shifts:manage': ['ACCOUNTANT', 'ADMIN'],
  'billing:status': ['RECEPTIONIST', 'ACCOUNTANT', 'ADMIN'],
  'shifts:review': ['ACCOUNTANT', 'ADMIN'],
  'closing:read': ['ACCOUNTANT', 'ADMIN'],
  'closing:close': ['ACCOUNTANT', 'ADMIN'],
  'closing:reopen': ['ADMIN'],
  'reports:finance': ['ACCOUNTANT', 'ADMIN'],
  'accounting:alerts': ['ACCOUNTANT', 'ADMIN'],

  // Payroll (Phase 5 - Part 1)
  'payroll:profile-read': ['ADMIN', 'ACCOUNTANT'],
  'payroll:profile-write': ['ADMIN', 'ACCOUNTANT'],
  'payroll:calc': ['ADMIN', 'ACCOUNTANT'],
  'payroll:close': ['ADMIN', 'ACCOUNTANT'],
  'payroll:reopen': ['ADMIN'],
  'payroll:own-read': ['DOCTOR'],
  'payroll:pay': ['ADMIN', 'ACCOUNTANT'],
  'billing:config-read': ['RECEPTIONIST', 'ACCOUNTANT', 'ADMIN'],
  'billing:config-write': ['ACCOUNTANT', 'ADMIN'],
  'events:subscribe': [...USER_ROLES],
  'settings:display': ['ADMIN']
};

export function permissionsForRole(role) {
  return Object.entries(PERMISSIONS)
    .filter(([, roles]) => roles.includes(role))
    .map(([permission]) => permission);
}
