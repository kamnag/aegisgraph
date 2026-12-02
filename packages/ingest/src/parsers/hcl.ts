export type HclValue = string | number | boolean | string[] | { [key: string]: HclValue };

export interface HclResource {
  type: string;
  name: string;
  line: number;
  attrs: Record<string, HclValue>;
}

export function parseHclResources(text: string): HclResource[] {
  const parser = new Parser(text);
  return parser.parseFile();
}

class Parser {
  private index = 0;
  private line = 1;

  constructor(private readonly text: string) {}

  parseFile(): HclResource[] {
    const resources: HclResource[] = [];
    while (!this.eof()) {
      this.skipTrivia();
      if (this.eof()) break;
      if (this.consumeWord("resource")) {
        resources.push(this.parseResource());
        continue;
      }
      this.skipStatement();
    }
    return resources;
  }

  private parseResource(): HclResource {
    this.skipTrivia();
    const type = this.readQuoted();
    this.skipTrivia();
    const name = this.readQuoted();
    this.skipTrivia();
    this.expect("{");
    const line = this.line;
    const attrs = this.parseBody();
    return { type, name, line, attrs };
  }

  private parseBody(): Record<string, HclValue> {
    const attrs: Record<string, HclValue> = {};
    while (!this.eof()) {
      this.skipTrivia();
      if (this.peek() === "}") {
        this.advance();
        break;
      }
      const key = this.readIdentifier();
      this.skipTrivia();
      if (this.peek() === "{") {
        this.advance();
        const nested = this.parseBody();
        attrs[key] = nested;
        continue;
      }
      if (this.peek() === "=") {
        this.advance();
        this.skipTrivia();
        attrs[key] = this.parseValue();
        continue;
      }
      throw new Error(`expected '=' or '{' after ${key} at line ${this.line}`);
    }
    return attrs;
  }

  private parseValue(): HclValue {
    const char = this.peek();
    if (char === '"' || char === "'") return this.readQuoted();
    if (char === "[") return this.readArray();
    if (char === "{") {
      this.advance();
      return this.parseBody();
    }
    if (this.consumeWord("true")) return true;
    if (this.consumeWord("false")) return false;
    if (char === "-" || (char >= "0" && char <= "9")) return this.readNumber();
    throw new Error(`unsupported HCL value at line ${this.line}`);
  }

  private readArray(): string[] {
    this.expect("[");
    const values: string[] = [];
    while (!this.eof()) {
      this.skipTrivia();
      if (this.peek() === "]") {
        this.advance();
        break;
      }
      const value = this.parseValue();
      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") values.push(String(value));
      this.skipTrivia();
      if (this.peek() === ",") this.advance();
    }
    return values;
  }

  private readNumber(): number {
    const start = this.index;
    if (this.peek() === "-") this.advance();
    while (!this.eof() && /[0-9.]/.test(this.peek())) this.advance();
    return Number(this.text.slice(start, this.index));
  }

  private readQuoted(): string {
    const quote = this.peek();
    if (quote !== '"' && quote !== "'") throw new Error(`expected string at line ${this.line}`);
    this.advance();
    let value = "";
    while (!this.eof()) {
      const char = this.advance();
      if (char === "\\") {
        const escaped = this.advance();
        const mapped: Record<string, string> = { n: "\n", t: "\t", r: "\r", '"': '"', "'": "'", "\\": "\\" };
        value += mapped[escaped] ?? escaped;
        continue;
      }
      if (char === quote) return value;
      value += char;
    }
    throw new Error(`unterminated string starting near line ${this.line}`);
  }

  private readIdentifier(): string {
    this.skipTrivia();
    const start = this.index;
    if (!/[A-Za-z_]/.test(this.peek())) throw new Error(`expected identifier at line ${this.line}`);
    while (!this.eof() && /[A-Za-z0-9_-]/.test(this.peek())) this.advance();
    return this.text.slice(start, this.index);
  }

  private skipStatement(): void {
    let depth = 0;
    let seenBrace = false;
    while (!this.eof()) {
      const char = this.peek();
      if (char === '"' || char === "'") {
        this.readQuoted();
        continue;
      }
      if (char === "#") {
        this.skipLine();
        continue;
      }
      if (char === "/" && this.text[this.index + 1] === "/") {
        this.skipLine();
        continue;
      }
      if (char === "/" && this.text[this.index + 1] === "*") {
        this.skipBlockComment();
        continue;
      }
      if (char === "{") {
        depth += 1;
        seenBrace = true;
        this.advance();
        continue;
      }
      if (char === "}") {
        depth -= 1;
        this.advance();
        if (seenBrace && depth <= 0) return;
        continue;
      }
      if (char === "\n" && depth === 0 && !seenBrace) {
        this.advance();
        return;
      }
      this.advance();
    }
  }

  private skipTrivia(): void {
    while (!this.eof()) {
      const char = this.peek();
      if (char === " " || char === "\t" || char === "\r" || char === "\n") {
        this.advance();
        continue;
      }
      if (char === "#") {
        this.skipLine();
        continue;
      }
      if (char === "/" && this.text[this.index + 1] === "/") {
        this.skipLine();
        continue;
      }
      if (char === "/" && this.text[this.index + 1] === "*") {
        this.skipBlockComment();
        continue;
      }
      break;
    }
  }

  private skipLine(): void {
    while (!this.eof() && this.peek() !== "\n") this.advance();
  }

  private skipBlockComment(): void {
    this.advance();
    this.advance();
    while (!this.eof() && !(this.peek() === "*" && this.text[this.index + 1] === "/")) this.advance();
    if (!this.eof()) {
      this.advance();
      this.advance();
    }
  }

  private consumeWord(word: string): boolean {
    if (!this.text.startsWith(word, this.index)) return false;
    const next = this.text[this.index + word.length] ?? "";
    if (/[A-Za-z0-9_]/.test(next)) return false;
    for (let step = 0; step < word.length; step++) this.advance();
    return true;
  }

  private expect(char: string): void {
    this.skipTrivia();
    if (this.peek() !== char) throw new Error(`expected '${char}' at line ${this.line}`);
    this.advance();
  }

  private peek(): string {
    return this.text[this.index] ?? "";
  }

  private advance(): string {
    const char = this.text[this.index] ?? "";
    this.index += 1;
    if (char === "\n") this.line += 1;
    return char;
  }

  private eof(): boolean {
    return this.index >= this.text.length;
  }
}
