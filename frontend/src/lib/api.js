const API_URL = process.env.NEXT_PUBLIC_API_URL || '/api/v1';

export function getToken() {
  return typeof window === 'undefined' ? null : localStorage.getItem('clinicToken');
}

export function getUser() {
  if (typeof window === 'undefined') return null;
  try { return JSON.parse(localStorage.getItem('clinicUser') || 'null'); } catch { return null; }
}

async function requestJson(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}), ...options.headers }
    });
  } catch {
    throw new Error('تعذّر الاتصال بالخادم، تحقق من الشبكة');
  }
  const payload = await response.json().catch(() => ({}));
  if (response.status === 401 && path !== '/auth/login' && typeof window !== 'undefined') {
    localStorage.removeItem('clinicToken');
    localStorage.removeItem('clinicUser');
    if (!window.location.pathname.startsWith('/login')) {
      window.location.href = '/login?expired=1';
    }
    throw new Error('انتهت الجلسة، يرجى تسجيل الدخول من جديد');
  }
  if (!response.ok) {
    const error = new Error(payload.error || 'حدث خطأ أثناء الاتصال بالخادم');
    if (payload.code) error.code = payload.code;
    if (payload.details !== undefined) error.details = payload.details;
    throw error;
  }
  return payload;
}

export async function api(path, options = {}) {
  const payload = await requestJson(path, options);
  return payload.data;
}

export async function apiPaginated(path, options = {}) {
  const payload = await requestJson(path, options);
  return { data: payload.data, meta: payload.meta };
}

export const ROLE_HOME = {
  ADMIN: '/admin/dashboard',
  RECEPTIONIST: '/reception',
  DOCTOR: '/doctor',
  PHARMACIST: '/pharmacy',
  RADIOLOGY: '/radiology',
  ACCOUNTANT: '/accounting',
  LAB: '/lab'
};

export async function login(email, password) {
  const data = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  const userWithPermissions = { ...data.user, permissions: data.permissions || [] };
  localStorage.setItem('clinicToken', data.token);
  localStorage.setItem('clinicUser', JSON.stringify(userWithPermissions));
  return userWithPermissions;
}

export function can(user, perm) {
  return Array.isArray(user?.permissions) && user.permissions.includes(perm);
}

export function logout() {
  localStorage.removeItem('clinicToken');
  localStorage.removeItem('clinicUser');
  window.location.href = '/login';
}

export function requireRole(...roles) {
  const user = getUser();
  if (!user) { window.location.href = '/login'; return null; }
  if (roles.length && !roles.includes(user.role)) { window.location.href = '/login'; return null; }
  return user;
}

export function requireAuth() {
  return requireRole();
}

export function setToken(token) {
  if (typeof window !== 'undefined') localStorage.setItem('clinicToken', token);
}

export function apiUploadWithProgress(path, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const base = process.env.NEXT_PUBLIC_API_URL || '/api/v1';
    xhr.open('POST', `${base}${path}`);
    const token = getToken();
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status === 401) {
        if (typeof window !== 'undefined') {
          localStorage.removeItem('clinicToken');
          localStorage.removeItem('clinicUser');
          window.location.href = '/login';
        }
        reject(new Error('انتهت صلاحية الجلسة'));
        return;
      }
      let json = null;
      try { json = JSON.parse(xhr.responseText); } catch {}
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(json?.data ?? json);
      } else {
        reject(new Error(json?.error || `فشل الرفع (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error('حدث خطأ في الشبكة أثناء الرفع'));
    xhr.onabort = () => reject(new Error('تم إلغاء الرفع'));
    xhr.send(formData);
  });
}

export function updateClinicalProfile(patientId, payload) {
  return api(`/patients/${patientId}/clinical-profile`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export function getPatientTimeline(patientId, { page = 1, limit = 30, types = '' } = {}) {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (types) params.set('types', types);
  return apiPaginated(`/patients/${patientId}/timeline?${params.toString()}`);
}

export async function apiUpload(path, formData) {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}) },
      body: formData
    });
  } catch {
    throw new Error('تعذّر الاتصال بالخادم، تحقق من الشبكة');
  }
  const payload = await response.json().catch(() => ({}));
  if (response.status === 401 && typeof window !== 'undefined') {
    localStorage.removeItem('clinicToken');
    localStorage.removeItem('clinicUser');
    if (!window.location.pathname.startsWith('/login')) {
      window.location.href = '/login?expired=1';
    }
    throw new Error('انتهت الجلسة، يرجى تسجيل الدخول من جديد');
  }
  if (!response.ok) {
    const error = new Error(payload.error || 'حدث خطأ أثناء رفع الملف');
    if (payload.code) error.code = payload.code;
    throw error;
  }
  return payload.data;
}

export async function apiBlob(path) {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      headers: { ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}) }
    });
  } catch {
    throw new Error('تعذّر الاتصال بالخادم، تحقق من الشبكة');
  }
  if (response.status === 401 && typeof window !== 'undefined') {
    localStorage.removeItem('clinicToken');
    localStorage.removeItem('clinicUser');
    if (!window.location.pathname.startsWith('/login')) {
      window.location.href = '/login?expired=1';
    }
    throw new Error('انتهت الجلسة، يرجى تسجيل الدخول من جديد');
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || 'تعذّر تحميل الملف');
  }
  return response.blob();
}

export function getDoctorsLoad(specialtyId) {
  return api(`/visits/doctors-load${specialtyId ? `?specialty=${specialtyId}` : ''}`);
}

export function recallVisit(visitId) {
  return api(`/visits/${visitId}/recall`, { method: 'POST' });
}

export function postponeVisit(visitId) {
  return api(`/visits/${visitId}/postpone`, { method: 'POST' });
}

export function reassignVisit(visitId, doctorId) {
  return api(`/visits/${visitId}/reassign`, { method: 'PATCH', body: JSON.stringify({ doctorId }) });
}

export function callNextPatient() {
  return api('/visits/call-next', { method: 'POST' });
}

export function saveConsultationDraft(visitId, draft) {
  return api(`/visits/${visitId}/consultation-draft`, { method: 'PUT', body: JSON.stringify(draft) });
}

export function getConsultationDraft(visitId) {
  return api(`/visits/${visitId}/consultation-draft`);
}

/** Multipart request with any method (e.g. PATCH for radiology/lab completion). */
export async function apiMultipart(path, formData, method = 'POST') {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: { ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}) },
      body: formData
    });
  } catch {
    throw new Error('تعذّر الاتصال بالخادم، تحقق من الشبكة');
  }
  const payload = await response.json().catch(() => ({}));
  if (response.status === 401 && typeof window !== 'undefined') {
    localStorage.removeItem('clinicToken');
    localStorage.removeItem('clinicUser');
    window.location.href = '/login?expired=1';
    throw new Error('انتهت الجلسة، يرجى تسجيل الدخول من جديد');
  }
  if (!response.ok) {
    const error = new Error(payload.error || 'حدث خطأ أثناء رفع الملف');
    if (payload.code) error.code = payload.code;
    throw error;
  }
  return payload.data;
}

/**
 * Fetches a protected PDF (with the auth header) and opens it in a new tab.
 * Call it directly from a click handler so the popup is not blocked.
 */
export async function openPdf(path, { download = false, filename = 'document.pdf' } = {}) {
  const win = download ? null : window.open('', '_blank');
  try {
    const blob = await apiBlob(path);
    const url = URL.createObjectURL(blob);
    if (download) {
      const a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
    } else if (win) {
      win.location.href = url;
    } else {
      window.location.href = url;
    }
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
  } catch (err) {
    if (win) win.close();
    throw err;
  }
}
