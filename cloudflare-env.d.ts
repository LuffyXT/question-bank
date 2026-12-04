declare namespace Cloudflare {
  interface Env {
    // Site Worker
    API?: Fetcher;
    BANCO_QUESTOES_API_SECRET?: string;
    /** Local development only: loopback URL of the API Worker. */
    BANCO_QUESTOES_API_URL?: string;
    GOOGLE_CLIENT_ID?: string;
    GOOGLE_CLIENT_SECRET?: string;
    SESSION_SECRET?: string;
    ALLOWED_GOOGLE_EMAIL?: string;
    /** "1" only in the local .dev.vars. */
    LOCAL_MOCK_AUTH?: string;
    // API Worker (worker/) and the domain code it bundles
    DB?: D1Database;
    MEDIA?: R2Bucket;
    BUCKET?: R2Bucket;
    R2_ACCESS_KEY_ID?: string;
    R2_SECRET_ACCESS_KEY?: string;
    R2_BUCKET_NAME?: string;
    R2_ENDPOINT?: string;
    R2_REGION?: string;
  }
}
