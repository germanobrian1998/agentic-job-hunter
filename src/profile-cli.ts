// CLI de cambios del perfil. `bun run profile help`.
import { parseArgs } from "node:util";
import { readFileSync } from "node:fs";
import { SECTIONS, approve, changes, draft, gate, observed, preview, record, reject, verify } from "./profile-changes";

const USAGE = `Uso: bun run profile <comando>
  record <sección> (--file F | --text T)           lo que se ve hoy en tu perfil
  draft <sección> (--file F | --text T | --image I) [--facts a,b] [--why "..."]
  preview [id]                                     antes y después, sin tocar nada
  approve <id> --token <código>                    solo después del "apruebo <id>" del dueño
  reject <id> [--reason "..."]
  gate <id>                                        comprueba que se puede aplicar ese cambio
  verify <id> --observed-file F | --observed T     lo leído tras recargar
  verify <id> --screenshot P --owner-confirmed     foto o banner
  list
Secciones: ${SECTIONS.join(", ")} (experience:<id>, education:<id> para una entrada)`;

export function run(argv: string[]): string {
  const [cmd, ...rest] = argv;
  const { values: f, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      file: { type: "string" }, text: { type: "string" }, image: { type: "string" }, facts: { type: "string" }, why: { type: "string" },
      token: { type: "string" }, reason: { type: "string" }, observed: { type: "string" }, "observed-file": { type: "string" },
      screenshot: { type: "string" }, "owner-confirmed": { type: "boolean" },
    },
  });
  const arg = positionals[0];
  const need = () => {
    if (!arg) throw new Error("falta la sección o el id");
    return arg;
  };
  const value = () => {
    if (f.file) return readFileSync(f.file, "utf8").replace(/\n$/, "");
    if (f.text !== undefined) return f.text;
    throw new Error("falta --file o --text");
  };
  switch (cmd) {
    case "record":
      record(need(), value());
      return `Registrado lo observado en ${arg}.`;
    case "draft":
      return preview(draft(need(), f.image ?? value(), { facts: f.facts?.split(",").map((s) => s.trim()).filter(Boolean), why: f.why }));
    case "preview": {
      const list = changes().filter((c) => (arg ? c.id === arg : c.status === "draft"));
      return list.map(preview).join("\n\n") || "No hay borradores pendientes.";
    }
    case "approve":
      if (!f.token) throw new Error("falta --token (sale en el preview)");
      return `${approve(need(), f.token).id} aprobado. Aplica solo este cambio: bun run profile gate ${arg}`;
    case "reject":
      reject(need(), f.reason);
      return `${arg} rechazado. No se toca LinkedIn.`;
    case "gate": {
      const c = gate(need());
      return `Se puede aplicar ${c.id} (${c.key}). Escribe exactamente esto, recarga y verifica:\n${c.after}`;
    }
    case "verify": {
      const text = f["observed-file"] ? readFileSync(f["observed-file"], "utf8").replace(/\n$/, "") : f.observed;
      const c = verify(need(), { text, screenshot: f.screenshot, ownerConfirmed: f["owner-confirmed"] });
      if (c.status !== "verified") throw new Error(`${c.id}: lo que se ve NO coincide con lo aprobado. No reintentes sin mostrárselo al dueño.`);
      return `${c.id} verificado.`;
    }
    case "list":
      return changes().map((c) => `${c.id}\t${c.status}\t${c.key}`).join("\n") || `Sin cambios. Secciones observadas: ${Object.keys(observed()).join(", ") || "ninguna"}`;
    default:
      return USAGE;
  }
}

if (import.meta.main) {
  try {
    console.log(run(process.argv.slice(2)));
  } catch (e) {
    console.error(`error: ${(e as Error).message}`);
    process.exit(1);
  }
}
