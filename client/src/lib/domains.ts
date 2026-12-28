/**
 * Turns free-form owner input ("shop.com, https://www.shop.com/about\nlocalhost:3000")
 * into a de-duplicated list of lowercase hosts. The server re-validates every entry.
 */
export function parseDomains(text: string): string[] {
  const hosts = text
    .split(/[\s,]+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .map((item) => {
      if (item.includes("://")) {
        try {
          return new URL(item).host;
        } catch {
          return item;
        }
      }
      return item.replace(/\/.*$/, "");
    })
    .filter(Boolean);
  return [...new Set(hosts)];
}
