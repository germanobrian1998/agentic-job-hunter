// Capas del CV: fuente factual (facts.json) -> CV maestro (master.<idioma>.json) -> variante por vacante.
// Nada llega a un CV si no sale de un hecho confirmado de la fuente factual.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const LANGS = ["es", "en"] as const;
export type Lang = (typeof LANGS)[number];
export const SOURCE_TYPES = ["owner_statement", "previous_cv", "linkedin_profile", "repository", "certificate", "public_link", "other"] as const;
export const STATUSES = ["confirmed", "unverified", "excluded"] as const;
export const KINDS = ["role", "achievement", "skill", "statement", "language", "education", "certification"] as const;

export type Text = string | Partial<Record<Lang, string>>;

export interface Source {
  id: string;
  type: (typeof SOURCE_TYPES)[number];
  ref: string;
}
export interface Fact {
  id: string;
  kind: (typeof KINDS)[number];
  status: (typeof STATUSES)[number];
  sources?: string[];
  tags?: string[];
  // role
  org?: string;
  title?: Text;
  start?: string;
  end?: string | null;
  location?: Text;
  modality?: Text;
  contract?: Text;
  // achievement, statement
  role?: string;
  text?: Text;
  // skill, language
  name?: Text;
  group?: string;
  level?: Text;
  // education, certification
  issuer?: string;
  date?: string;
}
export interface Facts {
  version: 1;
  preset?: string;
  language: Lang;
  identity: {
    name: string;
    location?: Text;
    timezone?: string;
    modality?: Text;
    email?: string;
    phone?: string;
    links?: string[];
  };
  skill_groups?: Record<string, Text>;
  sources: Source[];
  facts: Fact[];
  areas: Record<string, { answer: "yes" | "no" | "pending"; note?: string }>;
  never_include?: string[];
}

export interface Claim {
  text: string;
  facts: string[];
}
export interface ExperienceItem {
  role: string;
  intro?: Claim;
  bullets: string[];
  /** Subbloques con título dentro de un rol (por ejemplo, dos líneas de trabajo del mismo puesto). */
  blocks?: { title: Claim; bullets: string[] }[];
}
export interface Selection {
  headline: Claim;
  summary: Claim[];
  skill_groups: string[];
  experience: ExperienceItem[];
  earlier?: string[];
  include?: { languages?: boolean; education?: boolean; certifications?: boolean };
}
export interface Master extends Selection {
  lang: Lang;
}
export interface Variant extends Partial<Selection> {
  lang: Lang;
  base: Lang;
  offer: string;
  max_bullets?: number;
}

export interface Preset {
  id: string;
  title: string;
  description: string;
  skill_groups: Record<string, Record<Lang, string>>;
  areas: { id: string; group: string; question: string; evidence: string; terms: string[][] }[];
}

export class CvError extends Error {
  constructor(public problems: string[]) {
    super(problems.map((p) => `- ${p}`).join("\n"));
  }
}

export const root = join(import.meta.dir, "../..");
export const cvDir = () => process.env.JOBHUNTER_CV_DIR ?? join(root, "cv");
export const factsPath = () => join(cvDir(), "base/facts.json");
export const masterPath = (lang: Lang) => join(cvDir(), `base/master.${lang}.json`);
export const variantDir = (slug: string) => join(cvDir(), "applications", slug);

export function isLang(s: string): s is Lang {
  return (LANGS as readonly string[]).includes(s);
}

export function readJson<T>(path: string): T {
  if (!existsSync(path)) throw new CvError([`no existe ${path}`]);
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch (e) {
    throw new CvError([`JSON inválido en ${path}: ${(e as Error).message}`]);
  }
}

export function listPresets(): string[] {
  return readdirSync(join(root, "presets"))
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.slice(0, -5));
}
export function loadPreset(id?: string): Preset | undefined {
  if (!id) return undefined;
  if (!listPresets().includes(id)) throw new CvError([`preset desconocido: ${id}. Disponibles: ${listPresets().join(", ")}`]);
  return readJson<Preset>(join(root, "presets", `${id}.json`));
}

export const loadFacts = (path = factsPath()) => readJson<Facts>(path);

/** Texto en el idioma pedido. Un string vale para todos (nombres propios y de herramientas). */
export function pick(t: Text | undefined, lang: Lang): string | undefined {
  if (t === undefined) return undefined;
  if (typeof t === "string") return t;
  return t[lang];
}
export const allText = (t: Text | undefined): string[] => (t === undefined ? [] : typeof t === "string" ? [t] : Object.values(t));

export const norm = (s: string) => s.normalize("NFKC").toLowerCase();

/** Coincidencia por palabra completa, también con tildes y con términos como "ci/cd" o "c#". */
export function hasTerm(haystack: string, term: string): boolean {
  const t = norm(term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${t}(?![\\p{L}\\p{N}])`, "u").test(norm(haystack));
}

// Cifras sueltas: "30%", "10k" o "2021" cuentan; los dígitos de "e2e" o "k6" no.
const numbers = (s: string) => (s.match(/(?<![\p{L}\d.,])\d+(?:[.,]\d+)*/gu) ?? []).map((n) => n.replace(/[.,]/g, ""));

export function factStrings(f: Fact): string[] {
  return [f.title, f.text, f.name, f.level, f.location, f.modality, f.contract]
    .flatMap(allText)
    .concat(f.org ?? [], f.issuer ?? [], f.tags ?? []);
}

/** Años completos desde el inicio del primer rol confirmado. */
export function experienceYears(facts: Facts, now = new Date()): number {
  const starts = facts.facts.filter((f) => f.kind === "role" && f.status === "confirmed" && f.start).map((f) => f.start!);
  if (!starts.length) return 0;
  const [y, m = "01"] = starts.sort()[0].split("-");
  const months = (now.getFullYear() - Number(y)) * 12 + (now.getMonth() + 1 - Number(m));
  return Math.floor(months / 12);
}

const DATE = /^\d{4}(-(0[1-9]|1[0-2]))?$/;

export function validateFacts(facts: Facts): string[] {
  const out: string[] = [];
  if (facts.version !== 1) out.push("facts.json: version debe ser 1");
  if (!isLang(facts.language)) out.push(`facts.json: language debe ser ${LANGS.join(" o ")}`);
  if (!facts.identity || !Array.isArray(facts.facts) || !Array.isArray(facts.sources)) return [...out, "facts.json: faltan identity, sources o facts"];
  const sources = new Set<string>();
  for (const s of facts.sources) {
    if (sources.has(s.id)) out.push(`fuente repetida: ${s.id}`);
    sources.add(s.id);
    if (!(SOURCE_TYPES as readonly string[]).includes(s.type)) out.push(`fuente ${s.id}: tipo inválido ${s.type}`);
    if (!s.ref?.trim()) out.push(`fuente ${s.id}: falta ref (dónde se comprueba)`);
  }
  const byId = new Map<string, Fact>();
  for (const f of facts.facts) {
    if (!f.id) out.push("hay un hecho sin id");
    if (byId.has(f.id)) out.push(`hecho repetido: ${f.id}`);
    byId.set(f.id, f);
  }
  for (const f of facts.facts) {
    const e = (m: string) => out.push(`${f.id}: ${m}`);
    if (!(KINDS as readonly string[]).includes(f.kind)) e(`kind inválido ${f.kind}`);
    if (!(STATUSES as readonly string[]).includes(f.status)) e(`status inválido ${f.status}`);
    for (const s of f.sources ?? []) if (!sources.has(s)) e(`fuente desconocida ${s}`);
    if (f.status === "confirmed" && !f.sources?.length) e("un hecho confirmed necesita al menos una fuente");
    if (f.kind === "role") {
      if (!f.org?.trim() || !allText(f.title).join("").trim()) e("un rol necesita org y title");
      if (!f.start || !DATE.test(f.start)) e("start debe ser AAAA o AAAA-MM");
      if (f.end && !DATE.test(f.end)) e("end debe ser AAAA, AAAA-MM o null");
      if (f.start && f.end && f.end < f.start.slice(0, f.end.length)) e("end es anterior a start");
    }
    if (f.kind === "achievement") {
      if (byId.get(f.role ?? "")?.kind !== "role") e("un logro necesita role con el id de un rol");
      if (!allText(f.text).join("").trim()) e("falta text");
      // Una traducción no puede cambiar las cifras.
      if (f.text && typeof f.text === "object") {
        const sets = Object.values(f.text).map((t) => numbers(t).sort().join(","));
        if (new Set(sets).size > 1) e("las cifras no coinciden entre idiomas");
      }
    }
    if (f.kind === "skill" && (!allText(f.name).join("").trim() || !f.group)) e("una aptitud necesita name y group");
    if (f.kind === "statement" && !allText(f.text).join("").trim()) e("falta text");
    if (f.kind === "language" && (!allText(f.name).length || !allText(f.level).length)) e("un idioma necesita name y level");
    if ((f.kind === "education" || f.kind === "certification") && !allText(f.title).length) e("falta title");
  }
  return out;
}

/** Términos que, si aparecen en texto libre, tienen que estar respaldados por un hecho confirmado. */
export function vocabulary(facts: Facts, preset?: Preset): string[][] {
  const fromPreset = preset?.areas.flatMap((a) => a.terms) ?? [];
  const fromSkills = facts.facts.filter((f) => f.kind === "skill").map((f) => allText(f.name));
  return [...fromPreset, ...fromSkills];
}

/** Un término (con sus alias) está respaldado si algún hecho confirmado lo nombra. */
export function isBacked(aliases: string[], facts: Facts): boolean {
  const confirmed = facts.facts.filter((f) => f.status === "confirmed").flatMap(factStrings);
  // La etiqueta "api-testing" de un hecho confirmado respalda el término "API testing".
  const spaced = (s: string) => s.replaceAll("-", " ");
  return aliases.some((a) => confirmed.some((s) => hasTerm(s, a) || hasTerm(spaced(s), spaced(a))));
}

/** Texto libre (titular, resumen, intro, borrador de perfil): cita hechos confirmados y no agrega cifras ni herramientas. */
export function checkClaim(where: string, claim: Claim | undefined, facts: Facts, preset?: Preset, now = new Date()): string[] {
  if (!claim?.text?.trim()) return [`${where}: falta el texto`];
  const out: string[] = [];
  const byId = new Map(facts.facts.map((f) => [f.id, f]));
  if (!claim.facts?.length) out.push(`${where}: no cita ningún hecho`);
  const cited: Fact[] = [];
  for (const id of claim.facts ?? []) {
    const f = byId.get(id);
    if (!f) out.push(`${where}: el hecho ${id} no existe`);
    else if (f.status !== "confirmed") out.push(`${where}: el hecho ${id} está ${f.status}, solo valen los confirmed`);
    else cited.push(f);
  }
  const allowed = new Set(cited.flatMap((f) => [...factStrings(f), f.start ?? "", f.end ?? "", f.date ?? ""]).flatMap((s) => numbers(s.replace(/-/g, " "))));
  const years = experienceYears(facts, now);
  // "N años" o "N+ years" se admite si N no supera los años que suman los roles confirmados.
  const rest = claim.text.replace(/(\d+)\s*\+?\s*(?:años|years)/giu, (m, n) => (Number(n) <= years ? " " : m));
  for (const n of numbers(rest)) if (!allowed.has(n)) out.push(`${where}: la cifra ${n} no está en los hechos citados`);
  for (const aliases of vocabulary(facts, preset)) {
    const used = aliases.find((a) => hasTerm(claim.text, a));
    if (used && !isBacked(aliases, facts))
      out.push(`${where}: "${used}" no está respaldado por ningún hecho confirmado. Si el dueño lo hizo, regístralo como aptitud confirmada con su fuente; si no, quítalo. No cambies sus palabras para pasar este control`);
  }
  return [...new Set(out)];
}
