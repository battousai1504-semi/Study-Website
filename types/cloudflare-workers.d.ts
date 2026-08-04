declare module "cloudflare:workers" {
  export const env: {
    DB: unknown;
    DOCUMENTS: unknown;
    [binding: string]: unknown;
  };
}
