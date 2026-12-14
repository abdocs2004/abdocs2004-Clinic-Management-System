import { FINDING_LABELS } from '../../../components/dental/teethData';

export function composeDentalSummary(entries = []) {
  const diagParts = [];
  const treatParts = [];

  for (const e of entries) {
    const fdi = e.fdi;
    const fLabels = (e.findings || []).map((f) => FINDING_LABELS[f] || f);
    const complaintStr = [e.complaint, fLabels.length ? fLabels.join('، ') : ''].filter(Boolean).join(' - ');
    if (complaintStr) {
      diagParts.push(`السن ${fdi}: ${complaintStr}`);
    }
    if (e.procedureName) {
      const sess = e.sessionNo > 1 ? ` (الجلسة ${e.sessionNo})` : '';
      const more = e.needsMoreSessions && !e.abandonedAt ? ' — تحتاج جلسات أخرى' : '';
      treatParts.push(`السن ${fdi}: ${e.procedureName}${sess}${more}`);
    }
  }

  return {
    diagnosis: diagParts.join('\n'),
    treatment: treatParts.join('\n'),
  };
}
