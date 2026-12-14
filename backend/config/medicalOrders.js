// ثوابت طلبات الخدمات الطبية (معمل / أشعة) المشتركة بين النماذج والخدمات.
export const DEPARTMENTS = ['LAB', 'RADIOLOGY'];

// دورة حالة الطلب:
// PENDING_PAYMENT → PAID → IN_PROGRESS → COMPLETED   (CANCELLED من أي حالة قبل التنفيذ)
export const ORDER_ITEM_STATUS = ['PENDING_PAYMENT', 'PAID', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];

// الحالات المسموح لموظفي المعمل/الأشعة برؤيتها: لا شيء غير مدفوع.
export const WORKABLE_STATUS = ['PAID', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
export const OPEN_STATUS = ['PENDING_PAYMENT', 'PAID', 'IN_PROGRESS'];

export const ORDER_STATUS = ['DRAFT', 'SUBMITTED', 'INVOICED', 'PAID', 'CANCELLED'];

export const CONTRAST_OPTIONS = ['NONE', 'WITH', 'WITHOUT', 'BOTH'];

export const DEFAULT_CATEGORIES = {
  LAB: [
    ['CBC', 'تحاليل صورة الدم (CBC / Hematology)'],
    ['LFT', 'تحاليل وظائف الكبد (Liver Function)'],
    ['KFT', 'تحاليل وظائف الكلى (Kidney Function)'],
    ['DIABETES', 'تحاليل السكر (Diabetes)'],
    ['LIPID', 'تحاليل الدهون (Lipid Profile)'],
    ['HORMONES', 'تحاليل الهرمونات (Hormones)'],
    ['IMMUNO', 'تحاليل المناعة (Immunology)'],
    ['VIRO', 'تحاليل الفيروسات (Virology)'],
  ],
  RADIOLOGY: [
    ['XRAY', 'أشعة سينية (X-Ray)'],
    ['US', 'سونار (Ultrasound)'],
    ['CT', 'أشعة مقطعية (CT Scan)'],
    ['MRI', 'رنين مغناطيسي (MRI)'],
    ['DOPPLER', 'دوبلر (Doppler)'],
    ['ECHO', 'إيكو القلب (Echocardiography)'],
  ],
};
