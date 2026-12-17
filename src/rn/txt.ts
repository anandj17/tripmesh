/** Shared Bonjour TXT / Multipeer discovery-info encoding: d = deviceId, t0..tn = album tags. */
const TAGS_PER_ENTRY = 14; // 14 * 17 chars stays under the 255-byte TXT entry limit

export function buildPeerInfo(deviceId: string, tags: string[], maxTags = Infinity): Record<string, string> {
  const info: Record<string, string> = { d: deviceId, v: '1' };
  const list = tags.slice(0, maxTags);
  for (let i = 0; i * TAGS_PER_ENTRY < list.length; i++) {
    info[`t${i}`] = list.slice(i * TAGS_PER_ENTRY, (i + 1) * TAGS_PER_ENTRY).join(',');
  }
  return info;
}

export function parsePeerTags(info: Record<string, unknown>): string[] {
  const tags: string[] = [];
  for (let i = 0; info[`t${i}`] !== undefined; i++) {
    tags.push(...String(info[`t${i}`]).split(',').filter(Boolean));
  }
  return tags;
}
