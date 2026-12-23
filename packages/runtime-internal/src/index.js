/** @type {typeof import('./types.d.ts').evaluateInstrument} */
export async function evaluateInstrument(bundle) {
  return await new Function(`return ${bundle}`)();
}

/** @type {typeof import('./types.d.ts').encodeUnicodeToBase64} */
export function encodeUnicodeToBase64(s) {
  const utf8Bytes = new TextEncoder().encode(s);

  let binaryString = '';
  for (const byte of utf8Bytes) {
    binaryString += String.fromCharCode(byte);
  }

  return btoa(binaryString);
}

/** @type {typeof import('./types.d.ts').decodeBase64ToUnicode} */
export function decodeBase64ToUnicode(s) {
  const binaryString = atob(s);
  const bytes = Uint8Array.from(binaryString, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** @type {typeof import('./types.d.ts').removeSubjectIdScope} */
export function removeSubjectIdScope(id) {
  // the scope is a group name, which may itself contain a $
  return id.slice(id.lastIndexOf('$') + 1);
}
