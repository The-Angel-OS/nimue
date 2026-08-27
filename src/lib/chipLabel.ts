/** Chapter titles are author data and some are a whole paragraph — WDEG has 14 of
 *  them over 60 chars, one at 474, because the ingest promoted body prose to a
 *  title. A nav chip must stay a chip whatever the data does. */
export function chipLabel(s: string, max = 40): string {
  const t = (s ?? '').replace(/\s+/g, ' ').trim()
  return t.length <= max ? t : t.slice(0, max - 1).trimEnd() + '…'
}
