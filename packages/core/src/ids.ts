/** Stable, readable node and edge ids. The same source always maps to the same id. */
export const ids = {
  human: (email: string) => `human:${email.trim().toLowerCase()}`,
  agent: (name: string) => `agent:${name.trim()}`,
  mcp: (name: string) => `mcp:${name.trim()}`,
  tool: (server: string, name: string) => `tool:${server.trim()}:${name.trim()}`,
  credential: (name: string) => `credential:${name.trim()}`,
  identity: (name: string) => `identity:${name.trim()}`,
  policy: (name: string) => `policy:${name.trim()}`,
  resource: (key: string) => `resource:${key.trim()}`,
  code: (file: string, line: number) => `code:${file}:${line}`,
  edge: (type: string, from: string, to: string) => `${type}:${from}->${to}`,
};
