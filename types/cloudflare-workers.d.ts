declare module "cloudflare:workers" {
  export const env: {
    DB: any;
    DOCUMENTS: any;
    [binding: string]: any;
  };
}
