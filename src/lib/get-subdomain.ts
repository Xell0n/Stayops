export function getSubdomain() {
  const hostname = window.location.hostname;

  if (hostname === "localhost") return null;
  if (hostname === "stayops.co.uk") return null;
  if (hostname === "www.stayops.co.uk") return null;

  const parts = hostname.split(".");

  if (parts.length < 3) return null;

  return parts[0];
}