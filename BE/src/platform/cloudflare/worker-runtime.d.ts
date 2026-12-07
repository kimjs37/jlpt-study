declare module "cloudflare:workers" {
  interface D1Statement {
    bind(...values: (string | number)[]): D1Statement;
    first<Row>(): Promise<Row | null>;
    all<Row>(): Promise<{ results: Row[] }>;
    run(): Promise<{ meta: { changes: number } }>;
  }

  export const env: {
    PAGE_ORIGIN: string;
    DB: {
      prepare(query: string): D1Statement;
      batch(statements: D1Statement[]): Promise<{ meta: { changes: number } }[]>;
    };
  };
}

declare module "cloudflare:node" {
  export function httpServerHandler(options: { port: number }): {
    fetch(request: Request): Promise<Response>;
  };
}
