// Cambios del propio perfil de LinkedIn: observado -> borrador -> preview -> aprobación por cambio -> verificación.
// Este módulo no abre el navegador ni escribe en LinkedIn: registra y bloquea.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { stateDir } from "./db";
import { allText, checkClaim, factsPath, loadFacts, loadPreset, norm } from "./cv/model";

export const SECTIONS = ["headline", "about", "experience", "education", "skills", "photo", "banner"] as const;
export type Section = (typeof SECTIONS)[number];
const IMAGE: Section[] = ["photo", "banner"];
const LIMITS: Partial<Record<Section, number>> = { headline: 220, about: 2600, experience: 2000 };

export type Status = "draft" | "approved" | "rejected" | "superseded" | "verified" | "mismatch";
export interface Change {
  id: string;
  key: string;
  section: Section;
  before: string;
  after: string;
  facts: string[];
  why: string;
  token: string;
  status: Status;
  history: { at: string; status: Status; note?: string }[];
}
export interface Observed {
  value: string;
  at: string;
}

export const profileDir = () => join(stateDir(), "profile");
const file = (name: string) => join(profileDir(), name);
const load = <T>(name: string, empty: T): T => (existsSync(file(name)) ? (JSON.parse(readFileSync(file(name), "utf8")) as T) : empty);
function save(name: string, data: unknown) {
  mkdirSync(profileDir(), { recursive: true, mode: 0o700 });
  const tmp = file(`${name}.tmp`);
  writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", { mode: 0o600 });
  renameSync(tmp, file(name));
}
export const observed = () => load<Record<string, Observed>>("current.json", {});
export const changes = () => load<Change[]>("changes.json", []);

/** Compara texto ignorando espacios repetidos y la forma de los saltos de línea. */
export const same = (a: string, b: string) => {
  const n = (s: string) => s.normalize("NFC").replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{2,}/g, "\n").trim();
  return n(a) === n(b);
};

export function sectionOf(key: string): Section {
  const s = key.split(":")[0] as Section;
  if (!(SECTIONS as readonly string[]).includes(s)) throw new Error(`sección inválida: ${key}. Usa ${SECTIONS.join(", ")} (experience:<id> para una entrada)`);
  return s;
}

function imageRef(path: string): string {
  const abs = resolve(path);
  if (!existsSync(abs)) throw new Error(`no existe la imagen ${path}`);
  const bytes = readFileSync(abs);
  const png = bytes.subarray(0, 4).toString("hex") === "89504e47";
  const jpg = bytes.subarray(0, 2).toString("hex") === "ffd8";
  if (!png && !jpg) throw new Error("la imagen debe ser PNG o JPG");
  return `${abs}#sha256=${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}`;
}

const tokenOf = (key: string, before: string, after: string) => createHash("sha256").update(JSON.stringify([key, before, after])).digest("hex").slice(0, 8);

export function record(key: string, value: string) {
  const section = sectionOf(key);
  const all = observed();
  all[key] = { value: IMAGE.includes(section) ? value.trim() : value, at: new Date().toISOString() };
  save("current.json", all);
  return all[key];
}

export function draft(key: string, value: string, opts: { facts?: string[]; why?: string } = {}): Change {
  const section = sectionOf(key);
  const cur = observed()[key];
  if (!cur) throw new Error(`primero registra lo que hay hoy: bun run profile record ${key} --file <texto> (usa un archivo vacío si la entrada no existe)`);
  let after = value.trim();
  const facts = opts.facts ?? [];
  if (IMAGE.includes(section)) after = imageRef(value);
  else {
    if (!after) throw new Error("el borrador está vacío");
    const limit = LIMITS[section];
    if (limit && after.length > limit) throw new Error(`${section} admite hasta ${limit} caracteres y el borrador tiene ${after.length}`);
    if (!existsSync(factsPath())) throw new Error("falta cv/base/facts.json: un borrador solo puede decir lo que está confirmado");
    const source = loadFacts();
    const problems = checkClaim(key, { text: after, facts }, source, loadPreset(source.preset));
    // En aptitudes no basta el vocabulario conocido: cada elemento tiene que ser una aptitud confirmada.
    if (section === "skills") {
      const owned = source.facts.filter((f) => f.kind === "skill" && f.status === "confirmed").flatMap((f) => allText(f.name)).map(norm);
      for (const item of after.split(/[\n,·]+/).map((s) => s.trim()).filter(Boolean))
        if (!owned.includes(norm(item))) problems.push(`${key}: "${item}" no es una aptitud confirmada`);
    }
    for (const n of source.never_include ?? []) if (n.trim() && norm(after).includes(norm(n))) problems.push(`${key}: contiene un dato de never_include: "${n}"`);
    if (problems.length) throw new Error(problems.join("\n"));
  }
  if (same(after, cur.value)) throw new Error("el borrador es igual a lo que ya hay");
  const all = changes();
  const at = new Date().toISOString();
  for (const c of all) if (c.key === key && (c.status === "draft" || c.status === "approved" || c.status === "mismatch")) mark(c, "superseded");
  const change: Change = {
    id: `c${all.length + 1}`, key, section, before: cur.value, after, facts, why: opts.why ?? "",
    token: tokenOf(key, cur.value, after), status: "draft", history: [{ at, status: "draft" }],
  };
  save("changes.json", [...all, change]);
  return change;
}

function mark(c: Change, status: Status, note?: string) {
  c.status = status;
  c.history.push({ at: new Date().toISOString(), status, note });
}
function update(id: string, fn: (c: Change) => void): Change {
  const all = changes();
  const c = all.find((x) => x.id === id);
  if (!c) throw new Error(`no existe el cambio ${id}`);
  fn(c);
  save("changes.json", all);
  return c;
}

export function preview(c: Change): string {
  const block = (s: string) => (s ? s.split("\n").map((l) => `    ${l}`).join("\n") : "    (vacío)");
  return [
    `${c.id} · ${c.key} · ${c.status}`,
    "  Hoy:", block(c.before),
    "  Propuesto:", block(c.after),
    c.why ? `  Motivo: ${c.why}` : "",
    c.facts.length ? `  Hechos: ${c.facts.join(", ")}` : "",
    c.status === "draft" ? `  Nada cambia en LinkedIn hasta que el dueño responda "apruebo ${c.id}". Código de este texto: ${c.token}` : "",
  ].filter(Boolean).join("\n");
}

export function reject(id: string, reason = "") {
  return update(id, (c) => {
    if (c.status === "verified") throw new Error(`${id} ya está aplicado y verificado; para revertirlo crea otro borrador`);
    mark(c, "rejected", reason);
  });
}

export function approve(id: string, token: string) {
  return update(id, (c) => {
    if (c.status !== "draft") throw new Error(`${id} está ${c.status}; solo se aprueba un draft`);
    if (token !== c.token) throw new Error(`el código no corresponde al texto actual de ${id}: vuelve a mostrar el preview`);
    mark(c, "approved");
  });
}

/** Última barrera antes de tocar LinkedIn: aprobado y con el perfil igual a cuando se redactó. */
export function gate(id: string): Change {
  const c = changes().find((x) => x.id === id);
  if (!c) throw new Error(`no existe el cambio ${id}`);
  if (c.status !== "approved") throw new Error(`NO aplicar: ${id} está ${c.status}`);
  if (!same(observed()[c.key]?.value ?? "", c.before)) throw new Error(`NO aplicar: ${c.key} cambió desde el borrador; redacta uno nuevo y pide aprobación otra vez`);
  if (IMAGE.includes(c.section) && imageRef(c.after.split("#")[0]) !== c.after) throw new Error("NO aplicar: la imagen cambió desde la aprobación");
  return c;
}

/** Verificación posterior con lo que se lee al recargar el perfil. */
export function verify(id: string, seen: { text?: string; screenshot?: string; ownerConfirmed?: boolean }) {
  const result = update(id, (c) => {
    if (c.status !== "approved" && c.status !== "mismatch") throw new Error(`${id} está ${c.status}; solo se verifica un cambio aprobado`);
    if (IMAGE.includes(c.section)) {
      if (!seen.screenshot || !existsSync(seen.screenshot) || !seen.ownerConfirmed)
        throw new Error("una imagen se verifica con --screenshot <captura tras recargar> y --owner-confirmed");
      mark(c, "verified", `revisión visual: ${resolve(seen.screenshot)}`);
    } else {
      if (seen.text === undefined) throw new Error("falta el texto leído tras recargar (--observed-file)");
      mark(c, same(seen.text, c.after) ? "verified" : "mismatch");
    }
  });
  const now = IMAGE.includes(result.section) ? result.after : seen.text!;
  record(result.key, now);
  return result;
}
