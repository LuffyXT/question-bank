// Site Worker entry: the auth gate runs before vinext for every request that
// reaches the Worker (static assets are served earlier by Workers Assets).
import vinext from "vinext/server/fetch-handler";
import { gateRequest, type AuthEnv } from "./auth";

const siteWorker = {
  async fetch(request: Request, env: AuthEnv, ctx: ExecutionContext): Promise<Response> {
    return gateRequest(request, env, (gated) => vinext.fetch(gated, env, ctx));
  },
};

export default siteWorker;
