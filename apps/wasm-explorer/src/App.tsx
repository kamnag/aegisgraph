import { runAudit, type Finding, type Snapshot, snapshotSchema } from "@aegisgraph/core";
import { createLocalEmbedder, ingestSources, type SourceFile } from "@aegisgraph/ingest";
import { ALLOW_PATH_CYPHER, builtinRules, DECISIONS_CYPHER, GRAPH_EDGES_CYPHER, GRAPH_NODES_CYPHER } from "@aegisgraph/rules";
import cytoscape, { type Core, type ElementDefinition } from "cytoscape";
import { strFromU8, unzipSync } from "fflate";
import { useEffect, useRef, useState } from "react";
import { ExplorerDb } from "./db";

interface GraphNode {
  id: string;
  label: string;
  name: string;
  environment?: string;
  classification?: string;
}

interface GraphEdge {
  source: string;
  target: string;
  type: string;
}

const KIND_COLOR: Record<string, string> = {
  AIAgent: "#a78bfa",
  MCPServer: "#22d3ee",
  Tool: "#34d399",
  Credential: "#fb923c",
  NHIdentity: "#7dd3fc",
  Policy: "#818cf8",
  HumanOwner: "#e2e8f0",
  CodeArtifact: "#64748b",
  Resource: "#fb7185",
};

const db = new ExplorerDb();

const EDGE_WORD: Record<string, string> = {
  USES_MCP: "uses",
  EXPOSES: "exposes",
  AUTHENTICATES_WITH: "authenticates",
  GRANTS_IDENTITY: "grants",
  CAN_ASSUME: "assumes",
  BOUND_TO: "bound to",
  PERMITS: "permits",
  OWNS: "owns",
  DEFINED_IN: "defined in",
};

const RING: Record<string, number> = {
  AIAgent: 9,
  MCPServer: 8,
  Tool: 7,
  Credential: 6,
  NHIdentity: 5,
  Policy: 4,
  Resource: 3,
  HumanOwner: 2,
  CodeArtifact: 1,
};

function nodeColor(node: GraphNode): string {
  if (node.label === "Resource" && node.environment === "PROD" && (node.classification === "PII" || node.classification === "PCI")) {
    return "#f43f5e";
  }
  if (node.label === "Resource") return "#4ade80";
  return KIND_COLOR[node.label] ?? "#94a3b8";
}

function compact(ids: string[], known: Set<string>): string[] {
  const path: string[] = [];
  for (const id of ids) {
    if (!id || !known.has(id) || path[path.length - 1] === id) continue;
    path.push(id);
  }
  return path;
}

export function App() {
  const canvas = useRef<HTMLDivElement>(null);
  const graph = useRef<Core | null>(null);
  const [status, setStatus] = useState("Loading the Acme Fintech graph…");
  const [decisions, setDecisions] = useState<Array<{ effect: string; agent: string; tool: string }>>([]);
  const [latency, setLatency] = useState<number | null>(null);
  const [cypher, setCypher] = useState("MATCH (a:AIAgent)-[:USES_MCP]->(m) RETURN a.name AS agent, m.name AS mcp");
  const [table, setTable] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [pathCaption, setPathCaption] = useState<string | null>(null);
  const nodes = useRef<GraphNode[]>([]);
  const edges = useRef<GraphEdge[]>([]);
  const scene = useRef<{ chains: string[][]; tone: "attack" | "allow" }>({ chains: [], tone: "attack" });
  const drawRef = useRef<(chains: string[][], tone: "attack" | "allow") => void>(() => {});

  function fitOverview() {
    const cy = graph.current;
    if (!cy) return;
    cy.resize();
    cy.fit(undefined, 16);
  }

  function fitPath(columns: number, rows: number, gap: number) {
    const cy = graph.current;
    if (!cy) return;
    cy.resize();
    const width = cy.width();
    const height = cy.height();
    const graphWidth = Math.max(columns - 1, 0) * gap;
    const graphHeight = Math.max(rows - 1, 0) * 150;
    const zoom = Math.min(1.15, (width - 24) / Math.max(graphWidth + 80, 1), (height - 80) / Math.max(graphHeight + 90, 1));
    cy.viewport({
      zoom,
      pan: {
        x: Math.max(16, (width - graphWidth * zoom) / 2),
        y: Math.max(24, (height - graphHeight * zoom) / 2 - 12),
      },
    });
  }

  function draw(chains: string[][], tone: "attack" | "allow") {
    const cy = graph.current;
    if (!cy) return;
    scene.current = { chains, tone };
    cy.resize();
    const known = new Set(nodes.current.map((node) => node.id));
    const paths = chains.map((chain) => compact(chain, known)).filter((path) => path.length > 0);
    if (paths.length === 0) {
      const elements: ElementDefinition[] = [
        ...nodes.current.map((node) => ({
          data: { id: node.id, label: node.name, kind: node.label, color: nodeColor(node) },
        })),
        ...edges.current.map((edge, index) => ({
          data: { id: `e${index}`, source: edge.source, target: edge.target },
        })),
      ];
      cy.json({ elements });
      cy.layout({
        name: "concentric",
        animate: false,
        padding: 24,
        minNodeSpacing: 14,
        concentric: (node) => RING[String(node.data("kind"))] ?? 0,
        levelWidth: () => 1,
        fit: false,
      }).run();
      fitOverview();
      return;
    }

    const byId = new Map(nodes.current.map((node) => [node.id, node]));
    const positions = new Map<string, { x: number; y: number }>();
    const pathNodes: GraphNode[] = [];
    const seen = new Set<string>();
    const pathEdges: ElementDefinition[] = [];
    const columns = Math.max(...paths.map((path) => path.length));
    const width = Math.max(cy.width(), 1);
    const gap = columns <= 1 ? 0 : Math.min(200, (width - 56) / (columns - 1));
    paths.forEach((path, row) => {
      path.forEach((id, column) => {
        if (!seen.has(id)) {
          const node = byId.get(id);
          if (node) pathNodes.push(node);
          seen.add(id);
        }
        positions.set(id, { x: column * gap, y: row * 150 });
        if (column === 0) return;
        const previous = path[column - 1];
        if (!previous) return;
        const edge = edges.current.find(
          (candidate) =>
            (candidate.source === previous && candidate.target === id) ||
            (candidate.source === id && candidate.target === previous),
        );
        pathEdges.push({
          data: {
            id: `p${row}-${column}`,
            source: previous,
            target: id,
            label: edge ? (EDGE_WORD[edge.type] ?? edge.type.toLowerCase()) : "reaches",
          },
          classes: `${tone} path`,
        });
      });
    });
    cy.json({
      elements: [
        ...pathNodes.map((node) => ({
          data: { id: node.id, label: `${node.name}\n${node.label}`, color: nodeColor(node) },
          classes: tone,
          position: positions.get(node.id),
        })),
        ...pathEdges,
      ],
    });
    cy.layout({ name: "preset", animate: false, fit: false }).run();
    fitPath(columns, paths.length, gap);
  }
  drawRef.current = draw;

  async function refresh() {
    const nodeResult = await db.query(GRAPH_NODES_CYPHER);
    const edgeResult = await db.query(GRAPH_EDGES_CYPHER);
    nodes.current = nodeResult.rows.map((row) => ({
      id: String(row.id),
      label: String(row.label ?? ""),
      name: String(row.name ?? row.id),
      environment: row.environment ? String(row.environment) : undefined,
      classification: row.classification ? String(row.classification) : undefined,
    }));
    edges.current = edgeResult.rows.map((row) => ({ source: String(row.source), target: String(row.target), type: String(row.type) }));
    setLatency(nodeResult.elapsedMs + edgeResult.elapsedMs);
    setActive(null);
    setPathCaption(null);
    draw([], "attack");
    const decisionResult = await db.query(DECISIONS_CYPHER);
    setDecisions(
      decisionResult.rows.map((row) => ({
        effect: String(row.effect ?? ""),
        agent: String(row.agent ?? ""),
        tool: String(row.tool ?? ""),
      })),
    );
    setStatus(`${nodes.current.length} nodes · ${edges.current.length} edges · local WASM`);
  }

  async function useSnapshot(snapshot: Snapshot, label: string) {
    setStatus(`Loading ${label}…`);
    setError(null);
    const warnings = await db.load(snapshot);
    await refresh();
    if (warnings.length) setError(warnings[0] ?? null);
  }

  useEffect(() => {
    if (!canvas.current) return;
    graph.current = cytoscape({
      container: canvas.current,
      elements: [],
      style: [
        {
          selector: "node",
          style: {
            "background-color": "data(color)",
            label: "",
            color: "#e8eef9",
            width: 8,
            height: 8,
          },
        },
        { selector: "edge", style: { width: 1, "line-color": "#1e293b", "target-arrow-shape": "none", "curve-style": "straight", label: "" } },
        {
          selector: "node.attack, node.allow",
          style: {
            label: "data(label)",
            "font-size": 15,
            "text-wrap": "wrap",
            "text-max-width": "120px",
            "text-halign": "center",
            "text-valign": "bottom",
            "text-margin-y": 8,
            width: 28,
            height: 28,
            "border-width": 3,
          },
        },
        { selector: "node.attack", style: { "border-color": "#fb7185" } },
        { selector: "node.allow", style: { "border-color": "#4ade80" } },
        {
          selector: "edge.path",
          style: {
            width: 3,
            "curve-style": "straight",
            "target-arrow-shape": "triangle",
            label: "data(label)",
            "font-size": 12,
            "text-rotation": "none",
            "text-margin-y": -12,
            "text-background-color": "#070b14",
            "text-background-opacity": 1,
            "text-background-padding": "3px",
          },
        },
        { selector: "edge.attack", style: { "line-color": "#fb7185", "target-arrow-color": "#fb7185", color: "#fecdd3" } },
        { selector: "edge.allow", style: { "line-color": "#4ade80", "target-arrow-color": "#4ade80", color: "#bbf7d0" } },
      ],
    });
    void (async () => {
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}aegisgraph.snapshot.json`);
        if (!response.ok) throw new Error("Run pnpm build:example to generate the snapshot.");
        await useSnapshot(snapshotSchema.parse(await response.json()), "Acme Fintech");
      } catch (loadError) {
        setStatus("Drop a snapshot or a config folder");
        setError(loadError instanceof Error ? loadError.message : String(loadError));
      }
    })();
    let lastWidth = 0;
    const observer = new ResizeObserver(() => {
      const next = canvas.current?.clientWidth ?? 0;
      if (!next || Math.abs(next - lastWidth) < 2) return;
      lastWidth = next;
      drawRef.current(scene.current.chains, scene.current.tone);
    });
    observer.observe(canvas.current);
    return () => {
      observer.disconnect();
      graph.current?.destroy();
      graph.current = null;
    };
  }, []);

  async function runScenario(id: string) {
    setActive(id);
    setError(null);
    if (id === "PASS") {
      const result = await db.query(ALLOW_PATH_CYPHER);
      const ids = Array.isArray(result.rows[0]?.node_ids) ? result.rows[0]?.node_ids.map(String) : [];
      setPathCaption(`PASS · ${ids?.length ?? 0} steps, pulled out of ${nodes.current.length} nodes`);
      draw([ids ?? []], "allow");
      setTable(result.rows);
      setLatency(result.elapsedMs);
      setCypher(ALLOW_PATH_CYPHER.trim());
      return;
    }
    const rule = builtinRules.find((candidate) => candidate.id === id);
    if (!rule) return;
    const report = await runAudit(db.backend(), [rule]);
    const chains = report.findings.map((finding: Finding) => finding.nodeIds);
    setPathCaption(`${id} · ${chains[0]?.length ?? 0} steps, pulled out of ${nodes.current.length} nodes`);
    draw(chains, "attack");
    setTable(report.findings.map((finding) => ({ rule: finding.ruleId, title: finding.title, chain: finding.chain.join(" → ") })));
    setLatency(report.elapsedMs);
    setCypher(rule.cypher.trim());
    if (report.errors[0]) setError(report.errors[0].message);
  }

  async function runConsole() {
    setError(null);
    try {
      const result = await db.query(cypher);
      setTable(result.rows);
      setLatency(result.elapsedMs);
    } catch (queryError) {
      setError(queryError instanceof Error ? queryError.message : String(queryError));
    }
  }

  async function ingestFiles(files: SourceFile[]) {
    const snapshotFile = files.find((file) => file.path.endsWith(".json") && file.text.includes('"nodes"'));
    if (files.length === 1 && snapshotFile) {
      const parsed = snapshotSchema.safeParse(JSON.parse(snapshotFile.text));
      if (parsed.success) {
        await useSnapshot(parsed.data, snapshotFile.path);
        return;
      }
    }
    const ingested = await ingestSources(files, createLocalEmbedder());
    await useSnapshot(ingested.snapshot, "dropped configs");
  }

  async function onDrop(fileList: FileList) {
    const files: SourceFile[] = [];
    for (const file of fileList) {
      if (file.name.endsWith(".zip")) {
        const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
        for (const [path, bytes] of Object.entries(archive)) {
          if (path.endsWith("/")) continue;
          files.push({ path, text: strFromU8(bytes) });
        }
        continue;
      }
      const path = file.webkitRelativePath || file.name;
      files.push({ path, text: await file.text() });
    }
    await ingestFiles(files);
  }

  return (
    <div className="grid h-screen grid-cols-[320px_minmax(0,1fr)] grid-rows-[1fr_240px]">
      <aside className="row-span-2 overflow-auto border-r border-slate-800 bg-[#0b1020] p-4">
        <p className="text-xs tracking-[0.2em] text-cyan-300">AEGISGRAPH NHIM</p>
        <h1 className="mt-1 text-lg font-semibold">Attack scenarios</h1>
        <p className="mt-2 text-sm text-slate-400">{status}</p>
        <div className="mt-4 space-y-2">
          {builtinRules.map((rule) => (
            <button key={rule.id} className={`block w-full rounded border px-3 py-2 text-left text-sm ${active === rule.id ? "border-rose-400 bg-rose-950" : "border-slate-700 bg-slate-900"}`} onClick={() => void runScenario(rule.id)}>
              <span className="text-xs text-slate-400">{rule.id}</span>
              <span className="block">{rule.name}</span>
            </button>
          ))}
          <button className={`block w-full rounded border px-3 py-2 text-left text-sm ${active === "PASS" ? "border-emerald-400 bg-emerald-950" : "border-slate-700 bg-slate-900"}`} onClick={() => void runScenario("PASS")}>
            <span className="text-xs text-slate-400">PASS</span>
            <span className="block">Clean least-privilege agent</span>
          </button>
        </div>
        {active && (
          <button className="mt-3 text-sm text-cyan-300 underline" onClick={() => { setActive(null); setPathCaption(null); draw([], "attack"); }}>
            Show the full graph
          </button>
        )}
        <label className="mt-4 block rounded border border-dashed border-slate-600 p-3 text-sm text-slate-300">
          Snapshot, zip, or raw configs
          <input className="mt-2 block w-full text-xs" type="file" multiple accept=".json,.zip,.tf,.yml,.yaml,.csv" onChange={(event) => event.target.files && void onDrop(event.target.files)} />
        </label>
        <label className="mt-2 block text-xs text-slate-400">
          Or a whole folder
          <input className="mt-1 block w-full" type="file" multiple onChange={(event) => event.target.files && void onDrop(event.target.files)} {...{ webkitdirectory: "true" }} />
        </label>
        <button className="mt-3 text-sm text-cyan-300 underline" onClick={() => void db.persist().then(() => setStatus("Saved in browser storage")).catch((persistError: unknown) => setError(persistError instanceof Error ? persistError.message : String(persistError)))}>
          Save into browser storage
        </button>
        {decisions.length > 0 && (
          <div className="mt-4">
            <p className="text-xs text-slate-400">Stored decisions</p>
            <ul className="mt-1 space-y-1 text-xs">
              {decisions.map((decision, index) => (
                <li key={`${decision.agent}:${decision.tool}:${index}`}>
                  <span className={decision.effect === "DENY" ? "text-rose-300" : "text-emerald-300"}>{decision.effect}</span> {decision.agent} {decision.tool}
                </li>
              ))}
            </ul>
          </div>
        )}
        <ul className="mt-4 space-y-1 text-xs text-slate-400">
          {Object.entries(KIND_COLOR).map(([label, color]) => (
            <li key={label}><span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: color }} />{label}</li>
          ))}
        </ul>
      </aside>
      <main className="relative min-h-0 min-w-0 overflow-hidden bg-[#070b14]" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (event.dataTransfer.files.length) void onDrop(event.dataTransfer.files); }}>
        <div id="graph" ref={canvas} />
        {pathCaption && (
          <div className="absolute left-3 top-3 rounded bg-slate-900/90 px-3 py-1 text-xs text-slate-200">{pathCaption}</div>
        )}
        {latency !== null && (
          <div className="absolute right-3 top-3 rounded bg-slate-900/90 px-3 py-1 text-xs text-emerald-300">
            Executed in {latency.toFixed(1)} ms locally in WASM — {db.networkRequests} network requests
          </div>
        )}
      </main>
      <section className="border-t border-slate-800 bg-[#0b1020] p-3">
        <textarea className="h-20 w-full rounded border border-slate-700 bg-slate-950 p-2 font-mono text-xs" value={cypher} onChange={(event) => setCypher(event.target.value)} />
        <div className="mt-2 flex items-center gap-3">
          <button className="rounded bg-cyan-700 px-3 py-1 text-sm" onClick={() => void runConsole()}>Run Cypher</button>
          {error && <span className="text-sm text-rose-300">{error}</span>}
        </div>
        <pre className="mt-2 max-h-16 overflow-auto text-xs text-slate-300">{JSON.stringify(table.slice(0, 8), null, 2)}</pre>
      </section>
    </div>
  );
}
