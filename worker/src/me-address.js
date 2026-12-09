const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const GENERATORS = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

function polymod(values) {
  let checksum = 1;
  for (const value of values) {
    const top = checksum >>> 25;
    checksum = ((checksum & 0x1ffffff) << 5) ^ value;
    for (let i = 0; i < 5; i++) {
      if ((top >>> i) & 1) checksum ^= GENERATORS[i];
    }
  }
  return checksum >>> 0;
}

function expandHrp(hrp) {
  const high = [];
  const low = [];
  for (const char of hrp) {
    const code = char.charCodeAt(0);
    high.push(code >>> 5);
    low.push(code & 31);
  }
  return [...high, 0, ...low];
}

/** Validate a lowercase Cosmos/ME Hub Bech32 address including its checksum. */
export function isValidMeBech32Address(value) {
  if (typeof value !== "string" || value.length < 8 || value.length > 90) return false;
  if (value !== value.toLowerCase()) return false;
  const separator = value.lastIndexOf("1");
  if (separator !== 2 || value.slice(0, separator) !== "me") return false;
  const encoded = value.slice(separator + 1);
  if (encoded.length < 6) return false;
  const data = [];
  for (const char of encoded) {
    const index = CHARSET.indexOf(char);
    if (index < 0) return false;
    data.push(index);
  }
  return polymod([...expandHrp("me"), ...data]) === 1;
}
