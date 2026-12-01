declare module "cloudflare:workers" {
  interface D1Statement {
    bind(...values: (string | number)[]): D1Statement;
    first<Row>(): Promise<Row | null>;
    run(): Promise<{ meta: { changes: number } }>;
  }

  export const env: {
    PAGE_ORIGIN: string;
    DB: { prepare(query: string): D1Statement };
  };
}

declare module "cloudflare:node" {
  export function httpServerHandler(options: { port: number }): {
    fetch(request: Request): Promise<Response>;
  };
}
