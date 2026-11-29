// Brechas de la entrevista, en el orden en que conviene preguntarlas.
import { type Facts, type Preset, allText, pick, validateFacts } from "./model";

export interface Gap {
  type: "identidad" | "inválido" | "experiencia" | "evidencia" | "área" | "idioma" | "aptitud";
  ref?: string;
  ask: string;
}

export function findGaps(facts: Facts, preset?: Preset): Gap[] {
  const gaps: Gap[] = validateFacts(facts).map((m) => ({ type: "inválido", ask: `Corrige: ${m}` }));
  const id = facts.identity;
  if (!id.name?.trim()) gaps.push({ type: "identidad", ref: "identity.name", ask: "Con qué nombre quieres firmar tu CV?" });
  if (!id.email?.trim()) gaps.push({ type: "identidad", ref: "identity.email", ask: "Qué email de contacto va en el CV?" });
  if (!pick(id.location, facts.language)?.trim()) gaps.push({ type: "identidad", ref: "identity.location", ask: "En qué ciudad y país estás, y en qué zona horaria?" });

  const roles = facts.facts.filter((f) => f.kind === "role" && f.status !== "excluded");
  if (!roles.length) gaps.push({ type: "experiencia", ask: "Cuéntame tus puestos, proyectos o prácticas: dónde, qué cargo y desde cuándo hasta cuándo. Si ya tienes un CV o un perfil, compártelo como fuente." });
  for (const r of roles) {
    const done = facts.facts.filter((f) => f.kind === "achievement" && f.role === r.id && f.status !== "excluded");
    if (!done.length) gaps.push({ type: "experiencia", ref: r.id, ask: `En ${r.org}: qué hiciste tú, con qué herramientas y qué cambió? Dame un ejemplo que puedas explicar en una entrevista.` });
  }
  for (const f of facts.facts.filter((x) => x.status === "unverified")) {
    const label = allText(f.text)[0] ?? allText(f.name)[0] ?? allText(f.title)[0] ?? f.id;
    gaps.push({ type: "evidencia", ref: f.id, ask: `Sin confirmar: "${label}". Es exacto? Dónde se puede comprobar? Si no puedes defenderlo, lo marco como excluded.` });
  }
  for (const a of preset?.areas ?? []) {
    const state = facts.areas?.[a.id]?.answer ?? "pending";
    if (state === "pending") gaps.push({ type: "área", ref: a.id, ask: `${a.question} Evidencia que sirve: ${a.evidence}` });
    else if (state === "yes" && !facts.facts.some((f) => f.status !== "excluded" && f.tags?.includes(a.id)))
      gaps.push({ type: "evidencia", ref: a.id, ask: `Dijiste que sí a "${a.id}" pero ningún hecho tiene esa etiqueta. Dame el caso concreto y dónde fue.` });
  }
  if (!facts.facts.some((f) => f.kind === "skill" && f.status === "confirmed")) gaps.push({ type: "aptitud", ask: "Qué herramientas y técnicas usaste de verdad, y en qué puesto o proyecto cada una?" });
  if (!facts.facts.some((f) => f.kind === "language" && f.status === "confirmed")) gaps.push({ type: "idioma", ask: "Qué idiomas hablas y a qué nivel? Si tienes un certificado, cuál?" });
  return gaps;
}
