import Setting from '../models/Setting.js';

export async function getSetting(key, defaultValue = null) {
  const doc = await Setting.findOne({ key }).select('value');
  return doc ? doc.value : defaultValue;
}

export async function setSetting(key, value, user = null) {
  const doc = await Setting.findOneAndUpdate(
    { key },
    { key, value, ...(user?._id ? { updatedBy: user._id } : {}) },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  return doc.value;
}
