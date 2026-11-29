// Arma el documento a renderizar a partir de la fuente factual, el maestro y, si hay, la variante.
import {
  type Claim, type ExperienceItem, type Fact, type Facts, type Lang, type Master, type Preset, type Selection, type Variant,
  CvError, allText, checkClaim, factStrings, hasTerm, isBacked, norm, pick, validateFacts, vocabulary,
} from "./model";

export interface Entry {
  title: string;
  meta?: string;
  intro?: string;
  bullets: string[];
  blocks?: { title: string; bullets: string[] }[];
}
export interface Section {
  id: string;
  title: string;
  paragraphs?: string[];
  skills?: { label: string; items: string }[];
  entries?: Entry[];
  compact?: { label: string; text: string }[];
}
export interface Doc {
  lang: Lang;
  name: string;
  headline: string;
  contact: string[];
  sections: Section[];
}

const TITLES: Record<Lang, Record<string, string>> = {
  es: { summary: "Resumen", skills: "Habilidades", experience: "Experiencia", earlier: "Experiencia anterior", education: "Educación", certifications: "Certificaciones", languages: "Idiomas" },
  en: { summary: "Summary", skills: "Core skills", experience: "Experience", earlier: "Earlier experience", education: "Education", certifications: "Certifications", languages: "Languages" },
};
const MONTHS: Record<Lang, string[]> = {
  es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};

export function formatDate(d: string, lang: Lang): string {
  const [y, m] = d.split("-");
  return m ? `${MONTHS[lang][Number(m) - 1]} ${y}` : y;
}
export const period = (f: Fact, lang: Lang) =>
  `${formatDate(f.start!, lang)} – ${f.end ? formatDate(f.end, lang) : lang === "es" ? "actualidad" : "Present"}`;

export interface Offer {
  company?: string;
  role: string;
  language: Lang;
  text: string;
}

/** Qué pide la oferta de entre el vocabulario conocido, y si hay un hecho confirmado que lo respalde. */
export function matchOffer(offer: Offer, facts: Facts, preset?: Preset) {
  const found: string[] = [];
  const missing: string[] = [];
  const terms: string[] = [];
  const topics = new Map<string, string[]>();
  const seen = new Set<string>();
  for (const aliases of vocabulary(facts, preset)) {
    const used = aliases.find((a) => hasTerm(`${offer.role}\n${offer.text}`, a));
    if (!used || aliases.some((a) => seen.has(norm(a)))) continue;
    aliases.forEach((a) => seen.add(norm(a)));
    if (isBacked(aliases, facts)) {
      found.push(used);
      terms.push(...aliases);
      // El tema es el área del preset a la que pertenece el término; fuera del preset, el término mismo.
      const area = preset?.areas.find((x) => x.terms.some((t) => t.some((a) => norm(a) === norm(used))));
      const key = area?.id ?? norm(used);
      topics.set(key, [...(topics.get(key) ?? []), ...aliases]);
    } else missing.push(used);
  }
  return { found, missing, terms, topics };
}

/** Cuántos temas de la oferta toca un hecho, por etiqueta de área o por término. Contar temas evita que sinónimos pesen doble. */
const score = (f: Fact, topics: Map<string, string[]>) => {
  const hay = factStrings(f);
  return [...topics].filter(([key, aliases]) => f.tags?.includes(key) || aliases.some((t) => hay.some((s) => hasTerm(s, t)))).length;
};
const byScore = <T>(items: T[], s: (t: T) => number) => items.map((t, i) => [t, i] as const).sort((a, b) => s(b[0]) - s(a[0]) || a[1] - b[1]).map(([t]) => t);

export function compose(facts: Facts, master: Master, opts: { variant?: Variant; offer?: Offer; preset?: Preset } = {}): Doc {
  const { variant, offer, preset } = opts;
  const lang = variant?.lang ?? master.lang;
  const problems = validateFacts(facts);
  if (problems.length) throw new CvError(problems);

  // En otro idioma no se reutiliza texto libre del maestro: la variante o master.<idioma>.json lo aportan.
  const foreign = master.lang !== lang;
  const headline = variant?.headline ?? (foreign ? undefined : master.headline);
  const summary = variant?.summary ?? (foreign ? undefined : master.summary);
  if (!headline) problems.push(`falta el titular en "${lang}": escribe cv/base/master.${lang}.json o añade headline a la variante`);
  if (!summary) problems.push(`falta el resumen en "${lang}": escribe cv/base/master.${lang}.json o añade summary a la variante`);

  const sel: Selection = {
    headline: headline ?? { text: "", facts: [] },
    summary: summary ?? [],
    skill_groups: variant?.skill_groups ?? master.skill_groups ?? [],
    experience: variant?.experience ?? master.experience ?? [],
    earlier: variant?.earlier ?? master.earlier ?? [],
    include: { languages: true, education: false, certifications: false, ...master.include, ...variant?.include },
  };

  const byId = new Map(facts.facts.map((f) => [f.id, f]));
  const use = (id: string, kind: Fact["kind"], where: string): Fact | undefined => {
    const f = byId.get(id);
    if (!f) problems.push(`${where}: el hecho ${id} no existe`);
    else if (f.kind !== kind) problems.push(`${where}: ${id} es ${f.kind}, se esperaba ${kind}`);
    else if (f.status !== "confirmed") problems.push(`${where}: ${id} está ${f.status}, solo valen los confirmed`);
    else return f;
    return undefined;
  };
  const need = (t: Fact["text"], where: string) => {
    const v = pick(t, lang);
    if (!v?.trim()) problems.push(`${where}: falta el texto en "${lang}" (traduce y confirma con el dueño)`);
    return v ?? "";
  };
  const opt = (t: Fact["text"], where: string) => (t === undefined ? undefined : need(t, where));
  const claim = (c: Claim, where: string) => {
    problems.push(...checkClaim(where, c, facts, preset));
    return c.text;
  };

  const topics = offer ? matchOffer(offer, facts, preset).topics : new Map<string, string[]>();
  const maxBullets = variant?.max_bullets ?? (variant ? 4 : Infinity);
  const sections: Section[] = [];
  const push = (id: string, s: Omit<Section, "id" | "title">) => sections.push({ id, title: TITLES[lang][id], ...s });

  const paragraphs = sel.summary.map((c, i) => claim(c, `resumen ${i + 1}`));
  if (paragraphs.length) push("summary", { paragraphs });

  // Habilidades: una línea por grupo; con oferta, primero lo que la oferta nombra.
  const groups = sel.skill_groups.map((g) => {
    const items = facts.facts.filter((f) => f.kind === "skill" && f.group === g && f.status === "confirmed");
    const ordered = byScore(items, (f) => score(f, topics));
    const label = pick(facts.skill_groups?.[g] ?? preset?.skill_groups[g], lang);
    if (items.length && !label) problems.push(`grupo de habilidades "${g}": falta la etiqueta en "${lang}" (skill_groups)`);
    return { label: label ?? g, items: ordered.map((f) => need(f.name, f.id)).join(", "), weight: items.reduce((n, f) => n + score(f, topics), 0), n: items.length };
  });
  const lines = byScore(groups.filter((g) => g.n), (g) => g.weight).map(({ label, items }) => ({ label, items }));
  if (lines.length) push("skills", { skills: lines });

  // Experiencia: siempre de lo actual a lo anterior; la oferta solo reordena viñetas dentro de cada rol.
  const recency = (a: Fact, b: Fact) => (b.end ?? "9999").localeCompare(a.end ?? "9999") || b.start!.localeCompare(a.start!);
  const items = sel.experience
    .map((x: ExperienceItem) => ({ x, role: use(x.role, "role", "experiencia") }))
    .filter((i): i is { x: ExperienceItem; role: Fact } => Boolean(i.role))
    .sort((a, b) => recency(a.role, b.role));
  const entries = items.map(({ x, role }): Entry => {
    // max_bullets vale por lista: la principal y cada subbloque.
    const choose = (ids: string[]) => {
      let found = ids
        .map((id) => {
          const f = use(id, "achievement", x.role);
          if (f && f.role !== x.role) problems.push(`${id} pertenece a ${f.role}, no a ${x.role}`);
          return f;
        })
        .filter((f): f is Fact => Boolean(f));
      if (offer) found = byScore(found, (f) => score(f, topics));
      return found.slice(0, maxBullets).map((f) => need(f.text, f.id));
    };
    return {
      title: `${role.org} · ${need(role.title, role.id)}`,
      meta: [opt(role.location, role.id), opt(role.modality, role.id), opt(role.contract, role.id), period(role, lang)].filter(Boolean).join(" · "),
      intro: x.intro ? claim(x.intro, `intro de ${x.role}`) : undefined,
      bullets: choose(x.bullets),
      blocks: x.blocks?.map((b) => ({ title: claim(b.title, `subbloque de ${x.role}`), bullets: choose(b.bullets) })),
    };
  });
  if (entries.length) push("experience", { entries });

  const compact = (sel.earlier ?? [])
    .map((id) => use(id, "role", "experiencia anterior"))
    .filter((f): f is Fact => Boolean(f))
    .sort(recency)
    .map((r) => ({
      label: `${r.org} · ${need(r.title, r.id)} · ${period(r, lang)}`,
      text: facts.facts.filter((f) => f.kind === "achievement" && f.role === r.id && f.status === "confirmed").slice(0, 1).map((f) => need(f.text, f.id)).join(""),
    }));
  if (compact.length) push("earlier", { compact });

  for (const [kind, id] of [["education", "education"], ["certification", "certifications"]] as const) {
    if (!sel.include![id]) continue;
    const list = facts.facts.filter((f) => f.kind === kind && f.status === "confirmed");
    if (list.length) push(id, { paragraphs: list.map((f) => [need(f.title, f.id), f.issuer, f.date && formatDate(f.date, lang)].filter(Boolean).join(" · ")) });
  }
  const langs = facts.facts.filter((f) => f.kind === "language" && f.status === "confirmed");
  if (sel.include!.languages && langs.length) push("languages", { paragraphs: [langs.map((f) => `${need(f.name, f.id)} (${need(f.level, f.id)})`).join(" · ")] });

  const id = facts.identity;
  if (!id.name?.trim()) problems.push("identity.name está vacío");
  if (!id.email?.trim() && !id.links?.length) problems.push("identity necesita al menos email o un link de contacto");
  const place = [pick(id.location, lang), id.timezone && `(${id.timezone})`].filter(Boolean).join(" ");
  const doc: Doc = {
    lang,
    name: id.name,
    headline: claim(sel.headline, "titular"),
    contact: [place, pick(id.modality, lang), id.email, ...(id.links ?? []), id.phone].filter((v): v is string => Boolean(v?.trim())),
    sections,
  };

  const body = norm(docStrings(doc).join("\n"));
  for (const banned of facts.never_include ?? []) if (banned.trim() && body.includes(norm(banned))) problems.push(`el CV contiene un dato de never_include: "${banned}"`);
  if (!entries.length && !compact.length) problems.push("el CV no tiene ninguna experiencia confirmada");
  if (problems.length) throw new CvError([...new Set(problems)]);
  return doc;
}

export function docStrings(doc: Doc): string[] {
  return [
    doc.name, doc.headline, ...doc.contact,
    ...doc.sections.flatMap((s) => [
      s.title, ...(s.paragraphs ?? []), ...(s.skills ?? []).flatMap((k) => [k.label, k.items]),
      ...(s.entries ?? []).flatMap((e) => [e.title, e.meta ?? "", e.intro ?? "", ...e.bullets, ...(e.blocks ?? []).flatMap((b) => [b.title, ...b.bullets])]),
      ...(s.compact ?? []).flatMap((c) => [c.label, c.text]),
    ]),
  ].filter(Boolean);
}

/** Maestro inicial: toda la experiencia confirmada; titular y resumen quedan por escribir con sus hechos. */
export function draftMaster(facts: Facts, lang: Lang): Master {
  const ok = facts.facts.filter((f) => f.status === "confirmed");
  const roles = ok.filter((f) => f.kind === "role").sort((a, b) => (b.end ?? "9999").localeCompare(a.end ?? "9999") || b.start!.localeCompare(a.start!));
  return {
    lang,
    headline: { text: "", facts: [] },
    summary: [{ text: "", facts: [] }],
    skill_groups: [...new Set(ok.filter((f) => f.kind === "skill").map((f) => f.group!))],
    experience: roles.map((r) => ({ role: r.id, bullets: ok.filter((f) => f.kind === "achievement" && f.role === r.id && allText(f.text).length).map((f) => f.id) })),
    earlier: [],
    include: { languages: true, education: false, certifications: false },
  };
}
