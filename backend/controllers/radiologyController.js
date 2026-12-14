import RadiologyRequest from '../models/RadiologyRequest.js';
import { createDepartmentController } from './departmentRequestController.js';

export const { list: listRequests, dashboard: radiologyDashboard, start: startExamination, complete: completeExamination, requestsForVisit, requestsForPatient } =
  createDepartmentController({
    Model: RadiologyRequest,
    event: 'radiology.changed',
    auditPrefix: 'RADIOLOGY',
    resultDocType: 'RADIOLOGY',
    resultTitle: (r) => `نتيجة أشعة — ${r.serviceName || r.examType}${r.bodyPart ? ` (${r.bodyPart})` : ''}`,
    notStartedMessage: 'لا يمكن بدء الفحص: الطلب غير مدفوع أو ليس بحالة «مدفوع»',
  });
