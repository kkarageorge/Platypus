// Writes "Meeting summary" (key notes, decisions, action items) into a Platypus notes page,
// from the "Meeting transcript" the phone added to that page.
// Called by the signed-in page only: it acts with the caller's own sign-in, so the table's
// row-level security decides what it can read and change. The Claude key stays in Supabase secrets.
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "https://kkarageorge.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const out = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const schema = {
  type: "object",
  properties: {
    key_notes: { type: "array", items: { type: "string" } },
    decisions: { type: "array", items: { type: "string" } },
    action_items: {
      type: "array",
      items: {
        type: "object",
        properties: { who: { type: "string" }, what: { type: "string" }, when: { type: "string" } },
        required: ["who", "what", "when"],
        additionalProperties: false,
      },
    },
  },
  required: ["key_notes", "decisions", "action_items"],
  additionalProperties: false,
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return out(405, { error: "POST only" });
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return out(401, { error: "Sign in first" });
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return out(503, { error: "The Claude key isn't set up in Supabase yet" });

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  });
  const { data: owner, error: oe } = await sb.rpc("platypus_is_owner");
  if (oe || owner !== true) return out(403, { error: "Not allowed" });

  let page = "";
  try { page = String((await req.json()).page || ""); } catch { /* empty */ }
  if (!/^[\w.-]{1,120}$/.test(page)) return out(400, { error: "Which page?" });

  const { data: row, error: re } = await sb.from("platypus_docs").select("data")
    .eq("collection", "pages").eq("id", page).maybeSingle();
  if (re || !row) return out(404, { error: "Page not found" });
  const d = row.data ?? {};
  const html = String(d.html ?? "");
  const at = html.lastIndexOf("<h2>Meeting transcript</h2>");
  if (at < 0) return out(400, { error: "No meeting transcript on this page" });
  const transcript = html.slice(at).replace(/<\/p>/g, "\n").replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").trim();
  const notes = html.slice(0, at).replace(/<\/(p|li|h\d)>/g, "\n").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim().slice(0, 20000);

  const client = new Anthropic({ apiKey: key });
  const res = await client.beta.messages.create({
    model: "claude-opus-5-6",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema", schema } },
    system:
      "You summarise a business meeting for Kostas (KK), who works in Perth, Australia. The transcript was made " +
      "automatically on a phone, so it has recognition errors and no speaker names; correct obvious mishearings " +
      "from context and the page's own notes, and never invent facts. Write in plain Australian English, short " +
      "sentences, keep figures exactly. Key notes: the 3 to 10 points worth remembering. Decisions: only what was " +
      "actually agreed. Action items: who does what by when; use \"KK\" for Kostas, \"Unclear\" when the speaker " +
      "or date isn't said. Empty lists are fine.",
    messages: [{
      role: "user",
      content: `Page title: ${d.title ?? ""}\n\n<page_notes>\n${notes}\n</page_notes>\n\n<transcript>\n${transcript}\n</transcript>`,
    }],
  } as any);
  if (res.stop_reason !== "end_turn") return out(502, { error: "Claude couldn't write the summary (" + res.stop_reason + ")" });
  const text = res.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
  let s: any;
  try { s = JSON.parse(text); } catch { return out(502, { error: "Summary came back unreadable" }); }

  const li = (a: string[]) => a.length ? "<ul>" + a.map((x) => "<li>" + esc(x) + "</li>").join("") + "</ul>" : "<p><i>None.</i></p>";
  const acts = (s.action_items ?? []).map((a: any) => `<b>${esc(a.who)}</b>: ${esc(a.what)}${a.when && a.when !== "Unclear" ? " (" + esc(a.when) + ")" : ""}`);
  const block = "<h2>Meeting summary</h2><h3>Key notes</h3>" + li(s.key_notes ?? []) + "<h3>Decisions</h3>" + li(s.decisions ?? []) +
    "<h3>Action items</h3>" + (acts.length ? "<ul>" + acts.map((x: string) => "<li>" + x + "</li>").join("") + "</ul>" : "<p><i>None.</i></p>");
  // summary goes just above the transcript
  const newHtml = html.slice(0, at) + block + html.slice(at);
  const plain = (x: string) => x.replace(/<\/(p|li|h\d)>/g, "\n").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\n{3,}/g, "\n\n").trim();
  const { error: we } = await sb.rpc("platypus_merge", {
    p_collection: "pages", p_id: page,
    p_patch: { html: newHtml, text: plain(newHtml), updatedAt: new Date().toISOString(), updatedBy: "claude" },
  });
  if (we) return out(500, { error: "Couldn't save the summary" });
  return out(200, { ok: true, actions: acts.length });
});
