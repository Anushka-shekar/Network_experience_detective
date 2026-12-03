const dns = require("node:dns/promises");
const ipaddr = require("ipaddr.js");

const PRIVATE_RANGES = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
  ["2001:db8::", 32]
].map(([range, bits]) => [ipaddr.parse(range), bits]);

function isPublicIp(address) {
  if (!ipaddr.isValid(address)) return false;

  let parsed = ipaddr.parse(address);

  if (parsed.kind() === "ipv6" && parsed.isIPv4MappedAddress()) {
    parsed = parsed.toIPv4Address();
  }

  return !PRIVATE_RANGES.some(([range, bits]) => {
    const comparable = range.kind() === parsed.kind()
      ? range
      : range.kind() === "ipv6" && range.isIPv4MappedAddress()
        ? range.toIPv4Address()
        : range;

    return comparable.kind() === parsed.kind() && parsed.match(comparable, bits);
  });
}

function validateTargetUrl(input) {
  if (typeof input !== "string" || input.length > 2048) {
    throw new Error("Provide a URL no longer than 2048 characters.");
  }

  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error("Enter a valid absolute URL.");
  }

  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Only HTTP and HTTPS URLs are supported.");
  }

  if (url.username || url.password) {
    throw new Error("URLs containing credentials are not supported.");
  }

  if (!url.hostname) {
    throw new Error("The URL must include a hostname.");
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new Error("Local and internal hostnames are blocked.");
  }

  if (ipaddr.isValid(hostname) && !isPublicIp(hostname)) {
    throw new Error("Private, local, and reserved IP addresses are blocked.");
  }

  return { url, hostname };
}

async function resolvePublicTarget(hostname) {
  let records;

  if (ipaddr.isValid(hostname)) {
    records = [{ address: hostname, family: ipaddr.parse(hostname).kind() === "ipv4" ? 4 : 6 }];
  } else {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  }

  if (!records.length) {
    throw new Error("The hostname did not resolve to an IP address.");
  }

  // Reject the whole answer if any returned address could reach an internal host.
  const unsafe = records.find((record) => !isPublicIp(record.address));
  if (unsafe) {
    throw new Error("The hostname resolved to a private or reserved IP address.");
  }

  const ipv4 = records.find((record) => record.family === 4);
  return {
    records,
    selected: ipv4 || records[0]
  };
}

module.exports = {
  isPublicIp,
  resolvePublicTarget,
  validateTargetUrl
};