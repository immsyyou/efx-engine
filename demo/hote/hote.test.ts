/**
 * Vérification automatisée de l'hôte demo/hote-borne.html SANS navigateur réel :
 * le bundle IIFE et le script de la page sont exécutés dans un contexte `vm` avec un
 * DOM minimal simulé. Prouve que la page pilote réellement le moteur et pose/retire
 * les classes d'adaptation ; ne remplace pas un essai dans un vrai navigateur.
 * DONNÉES SYNTHÉTIQUES.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";

const ROOT = join(__dirname, "..");

class ClassList { s = new Set<string>(); toggle(c: string, on?: boolean) { const v = on ?? !this.s.has(c); if (v) this.s.add(c); else this.s.delete(c); return v; } contains(c: string) { return this.s.has(c); } add(c: string) { this.s.add(c); } remove(c: string) { this.s.delete(c); } }
class El { id = ""; textContent = ""; innerHTML = ""; value = ""; title = ""; className = ""; type = ""; min: any; max: any; step: any; classList = new ClassList(); children: El[] = []; attrs: Record<string, string> = {}; onclick: any = null; oninput: any = null; style: any = {};
  appendChild(c: El) { this.children.push(c); return c; } getAttribute(k: string) { return this.attrs[k] ?? null; } click() { this.onclick?.({ target: this }); } }

function page() {
  const html = readFileSync(join(ROOT, "hote-borne.html"), "utf8");
  expect(html).not.toMatch(/https?:\/\//); // aucune ressource réseau
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!).join("\n");
  const ids = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]!);
  const els: Record<string, El> = {};
  for (const id of ids) { els[id] = new El(); els[id]!.id = id; }
  els["vitesse"]!.value = "4"; els["difficulte"]!.value = "0.1";
  const outButtons = [...html.matchAll(/data-out="([^"]+)"/g)].map((m) => { const b = new El(); b.attrs["data-out"] = m[1]!; return b; });
  const lvl = [new El(), new El(), new El()];
  let intervalFn: (() => void) | null = null;
  const raf: Array<() => void> = [];
  let now = 0;
  const ctx: any = {
    document: {
      getElementById: (id: string) => els[id] ?? (els[id] = new El()),
      createElement: () => new El(),
      querySelectorAll: (q: string) => (q.startsWith("#lvl") ? lvl : q.includes("data-out") ? outButtons : []),
    },
    performance: { now: () => (now += 0.5) },
    requestAnimationFrame: (f: () => void) => raf.push(f),
    setInterval: (f: () => void) => { intervalFn = f; return 1; },
    clearInterval: () => { intervalFn = null; },
    setTimeout: () => 0, console, Object, Number, JSON, Math, Set, Map, Array, String, Date, Uint8Array, TextEncoder, Error, Symbol, Promise,
  };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(readFileSync(join(ROOT, "hote/efx-fidele.iife.js"), "utf8"), ctx);
  vm.runInContext(inline, ctx);
  const step = () => { intervalFn?.(); while (raf.length) raf.shift()!(); };
  return { els, outButtons, step, borne: els["borne"]! };
}

describe("hôte demo/hote-borne.html (DOM simulé, données synthétiques)", () => {
  it("lit le scénario : le moteur tourne dans la page et pose/retire de vraies classes d'adaptation", () => {
    const p = page();
    p.els["btnScenario"]!.click();
    const seen: string[][] = [];
    for (let i = 0; i < 84; i++) { p.step(); seen.push([...p.borne.classList.s].sort()); }
    expect(seen[16]).toContain("a-help-offer"); // niveau 3 (pas 17)
    expect(seen[26]).toEqual([]); // abstention immédiate à la perte du capteur bio (pas 27)
    expect(seen[55]).toEqual([]); // retour au calme (pas 56)
    expect(seen.some((c) => c.includes("a-contrast-increase") && c.includes("a-layout-simplify"))).toBe(true);
    expect(p.els["vAbst"]!.innerHTML).toMatch(/décision|ABSTENTION/);
    expect(p.els["vE95"]!.textContent).toMatch(/ms$/);
    expect(p.els["trace"]!.textContent).toContain("\"Cs\"");
  });
  it("mode manuel : difficulté, débranchement et avis de la personne passent par le moteur", () => {
    const p = page();
    p.els["difficulte"]!.value = "1";
    p.els["btnManuel"]!.click();
    for (let i = 0; i < 12; i++) p.step();
    expect(p.borne.classList.contains("a-text-enlarge")).toBe(true);
    p.outButtons.find((b) => b.attrs["data-out"] === "not-helped")!.click();
    expect(p.outButtons.find((b) => b.attrs["data-out"] === "not-helped")!.title).toMatch(/attribué à ep-/);
    p.step();
    expect(p.els["retraits"]!.innerHTML).toContain("effect-negative");
  });
});
