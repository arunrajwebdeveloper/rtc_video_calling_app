// Web Crypto API End-to-End Encryption Engine (Free & Native in Browser)

const derivedKeyCache = new Map();

function arrayBufferToBase64(buffer) {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

function base64ToArrayBuffer(base64) {
  const binaryString = window.atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function generateE2eeKeyPair() {
  if (!window.crypto?.subtle) {
    throw new Error(
      "Web Crypto is unavailable. Open the app over HTTPS or localhost."
    );
  }

  const keyPair = await window.crypto.subtle.generateKey(
    {
      name: "ECDH",
      namedCurve: "P-256",
    },
    true,
    ["deriveKey", "deriveBits"]
  );

  const publicKeyJwk = await window.crypto.subtle.exportKey("jwk", keyPair.publicKey);
  const privateKeyJwk = await window.crypto.subtle.exportKey("jwk", keyPair.privateKey);

  return { publicKeyJwk, privateKeyJwk, keyPair };
}

export async function getOrGenerateE2eeKeys(userId) {
  if (!userId) return null;

  const storageKeyPriv = `e2ee_priv_${userId}`;
  const storageKeyPub = `e2ee_pub_${userId}`;

  const savedPriv = localStorage.getItem(storageKeyPriv);
  const savedPub = localStorage.getItem(storageKeyPub);

  if (savedPriv && savedPub) {
    try {
      const privateKeyJwk = JSON.parse(savedPriv);
      const publicKeyJwk = JSON.parse(savedPub);
      const privateKey = await window.crypto.subtle.importKey(
        "jwk",
        privateKeyJwk,
        { name: "ECDH", namedCurve: "P-256" },
        true,
        ["deriveKey", "deriveBits"]
      );
      return { publicKeyJwk, privateKeyJwk, privateKey };
    } catch (e) {
      console.warn("Failed to load existing E2EE keys, generating new pair", e);
    }
  }

  const keys = await generateE2eeKeyPair();
  localStorage.setItem(storageKeyPriv, JSON.stringify(keys.privateKeyJwk));
  localStorage.setItem(storageKeyPub, JSON.stringify(keys.publicKeyJwk));

  return {
    publicKeyJwk: keys.publicKeyJwk,
    privateKeyJwk: keys.privateKeyJwk,
    privateKey: keys.keyPair.privateKey,
  };
}

export async function getDerivedSharedKey(myPrivateKey, peerPublicKeyJwk, peerId) {
  if (!myPrivateKey || !peerPublicKeyJwk) return null;

  const cacheKey = `${peerId}_${peerPublicKeyJwk.x}_${peerPublicKeyJwk.y}`;
  if (derivedKeyCache.has(cacheKey)) {
    return derivedKeyCache.get(cacheKey);
  }

  try {
    const peerPublicKey = await window.crypto.subtle.importKey(
      "jwk",
      peerPublicKeyJwk,
      { name: "ECDH", namedCurve: "P-256" },
      true,
      []
    );

    const derivedAESKey = await window.crypto.subtle.deriveKey(
      {
        name: "ECDH",
        public: peerPublicKey,
      },
      myPrivateKey,
      {
        name: "AES-GCM",
        length: 256,
      },
      false,
      ["encrypt", "decrypt"]
    );

    derivedKeyCache.set(cacheKey, derivedAESKey);
    return derivedAESKey;
  } catch (err) {
    console.error("Error deriving E2EE shared key:", err);
    return null;
  }
}

export async function encryptText(plainText, sharedAESKey) {
  if (!sharedAESKey) {
    throw new Error("Shared encryption key not available.");
  }
  const encoder = new TextEncoder();
  const data = encoder.encode(plainText);
  const iv = window.crypto.getRandomValues(new Uint8Array(12));

  const ciphertextBuffer = await window.crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
    },
    sharedAESKey,
    data
  );

  return {
    ciphertext: arrayBufferToBase64(ciphertextBuffer),
    iv: arrayBufferToBase64(iv),
  };
}

export async function decryptText(ciphertextBase64, ivBase64, sharedAESKey) {
  if (!sharedAESKey) {
    return "[Encrypted Message - Key Unavailable]";
  }
  try {
    const ciphertextBuffer = base64ToArrayBuffer(ciphertextBase64);
    const ivBuffer = base64ToArrayBuffer(ivBase64);

    const decryptedBuffer = await window.crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: new Uint8Array(ivBuffer),
      },
      sharedAESKey,
      ciphertextBuffer
    );

    const decoder = new TextDecoder();
    return decoder.decode(decryptedBuffer);
  } catch (err) {
    console.error("Decryption failed:", err);
    return "[Decryption Error]";
  }
}
