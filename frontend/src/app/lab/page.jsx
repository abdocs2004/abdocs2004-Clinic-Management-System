'use client';
import ResultsDesk from '../components/ResultsDesk';

export default function LabPage() {
  return (
    <ResultsDesk
      role="LAB"
      basePath="/lab"
      event="lab.changed"
      title="لوحة تحكم المختبر"
      itemField="testType"
      inProgressText="قيد التحليل"
      startText={{ label: 'بدء التحليل', done: 'تم بدء التحليل' }}
      resultLabel="نتيجة التحليل"
    />
  );
}
