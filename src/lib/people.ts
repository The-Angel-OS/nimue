export type Person = { id: string; name: string; slug: string; known: boolean };
const id = (v: unknown) =>
  /^[1-9]\d*$/.test(String(v)) && Number.isSafeInteger(Number(v));
export function people(data: any): Person[] {
  if (!id(data?.owner) || !id(data?.tenantId) || !Array.isArray(data.roster))
    throw Error();
  const seen = new Set<string>();
  const list: Person[] = [];
  for (const r of data.roster) {
    const other = String(r?.userId);
    if (
      !id(other) ||
      other === String(data.owner) ||
      r.isLeo ||
      seen.has(other)
    )
      continue;
    const slug = "dm-" + [String(data.owner), other].sort().join("-");
    if (r.dmSlug !== slug) continue;
    seen.add(other);
    list.push({
      id: other,
      name:
        typeof r.name === "string" && r.name.trim() && !r.name.includes("@")
          ? r.name.trim()
          : "Member " + other,
      slug,
      known: r.hasChannel === true,
    });
  }
  return list.sort(
    (a, b) => Number(b.known) - Number(a.known) || a.name.localeCompare(b.name),
  );
}
export function conversation(p: Person, response: any, voice: boolean) {
  if (
    !id(response?.dmSpaceId) ||
    response?.channel?.type !== "dm" ||
    response.channel.slug !== p.slug
  )
    throw Error();
  const q = new URLSearchParams({
    space: String(response.dmSpaceId),
    channel: p.slug,
    name: p.name,
    space_name: "People",
  });
  if (voice)
    q.set(
      "draft",
      "Can we talk? Tap Join voice in this conversation when you are ready.",
    );
  return "/chat?" + q.toString();
}
