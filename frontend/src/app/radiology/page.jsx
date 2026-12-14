'use client';
import ResultsDesk from '../components/ResultsDesk';

export default function RadiologyPage() {
  return (
    <ResultsDesk
      role="RADIOLOGY"
      basePath="/radiology"
      event="radiology.changed"
      title="لوحة تحكم الأشعة"
      itemField="examType"
      itemExtra="bodyPart"
      inProgressText="جاري التصوير"
      startText={{ label: 'بدء الفحص', done: 'تم بدء الفحص' }}
      resultLabel="تقرير / نتيجة الأشعة"
    />
  );
}
