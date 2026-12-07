// Deliberately coarse, ordinary interests. Never infer topics from prose,
// identities, school email, exact location, or potentially sensitive hashtags.
const categories: Readonly<Record<string, string>> = {
  art: "arts", arts: "arts", theater: "arts", theatre: "arts", music: "arts", concerts: "arts", film: "arts",
  sports: "sports", football: "sports", basketball: "sports", soccer: "sports", volleyball: "sports",
  food: "food", coffee: "food", cafes: "food", dining: "food", cooking: "food",
  career: "career", internships: "career", careers: "career", networking: "career",
  volunteering: "volunteering", volunteer: "volunteering", communityservice: "volunteering",
  outdoors: "outdoors", hiking: "outdoors", cycling: "outdoors",
  technology: "technology", tech: "technology", coding: "technology", hackathon: "technology",
  study: "study", studying: "study", tutoring: "study", studygroup: "study",
};

export function featuredTopics(hashtags: readonly string[]): string[] {
  return [...new Set(hashtags.map(tag => categories[tag.trim().replace(/^#/, "").toLowerCase()])
    .filter((topic): topic is string => typeof topic === "string"))].slice(0, 4);
}

export function pickFeatured(
  candidates: readonly { id: string; hashtags: readonly string[] }[],
  approvedIDs: ReadonlySet<string>,
  signals: readonly { topics: readonly string[]; weight: number; updated_at: string }[],
  now: number,
): string | null {
  const weights = new Map<string, number>();
  const cutoff = now - 30 * 86_400_000;
  for (const signal of signals) {
    const at = Date.parse(signal.updated_at);
    if (!Number.isFinite(at) || at < cutoff || at > now || !Number.isFinite(signal.weight) || signal.weight <= 0) continue;
    for (const category of new Set(signal.topics)) {
      if (!Object.values(categories).includes(category)) continue;
      weights.set(category, Math.min(10, (weights.get(category) ?? 0) + Math.min(4, signal.weight) * 2 ** (-(now - at) / (7 * 86_400_000))));
    }
  }
  let best: string | null = null, bestScore = 0;
  for (const post of candidates) {
    if (!approvedIDs.has(post.id)) continue;
    const score = Math.max(0, ...featuredTopics(post.hashtags).map(topic => weights.get(topic) ?? 0));
    if (score > bestScore) { bestScore = score; best = post.id; }
  }
  return best;
}
