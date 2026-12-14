// Escapes user-supplied search text before it is used inside a RegExp,
// and guarantees the value is a plain string (Express can parse ?q[]=...
// as an array/object, which would otherwise reach `new RegExp()` unsanitized).
export function safeSearchRegex(value, maxLength = 100) {
  const text = Array.isArray(value) ? value[0] : value;
  const str = typeof text === 'string' ? text : '';
  const trimmed = str.slice(0, maxLength);
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(escaped, 'i');
}
