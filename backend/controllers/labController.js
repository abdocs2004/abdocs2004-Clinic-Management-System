import LabRequest from '../models/LabRequest.js';
import { createDepartmentController } from './departmentRequestController.js';

export const { list: listRequests, dashboard: labDashboard, start: startTest, complete: completeTest, requestsForVisit, requestsForPatient } =
  createDepartmentController({
    Model: LabRequest,
    event: 'lab.changed',
    auditPrefix: 'LAB',
    resultDocType: 'LAB',
    resultTitle: (r) => `نتيجة تحاليل — ${r.serviceName || r.testType}`,
    notStartedMessage: 'لا يمكن بدء التحليل: الطلب غير مدفوع أو ليس بحالة «مدفوع»',
  });
