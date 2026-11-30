declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    MEDIA?: R2Bucket;
    BUCKET?: R2Bucket;
    BANCO_QUESTOES_API_URL?: string;
    BANCO_QUESTOES_API_SECRET?: string;
    R2_ACCESS_KEY_ID?: string;
    R2_SECRET_ACCESS_KEY?: string;
    R2_BUCKET_NAME?: string;
    R2_ENDPOINT?: string;
    R2_REGION?: string;
  }
}
