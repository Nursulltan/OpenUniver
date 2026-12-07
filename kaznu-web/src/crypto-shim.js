// В браузере вместо модуля Node 'crypto' — встроенный WebCrypto.
export const webcrypto = globalThis.crypto;
export default { webcrypto };
