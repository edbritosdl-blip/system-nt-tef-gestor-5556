import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import { expo } from "@better-auth/expo";
import { db } from "./database";

// Derive baseURL dynamically from incoming request so it works in
// preview, published, and any custom domain without changing .env
function getBaseURL(request?: Request): string {
  if (request) {
    const url = new URL(request.url);
    return `${url.protocol}//${url.host}`;
  }
  return process.env.WEBSITE_URL ?? "http://localhost:4200";
}

export const auth = betterAuth({
  basePath: "/api/auth",
  baseURL: getBaseURL(),
  database: drizzleAdapter(db, { provider: "sqlite" }),
  emailAndPassword: { enabled: true },
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: (request: Request) => {
    const origin = request?.headers.get("origin");
    const host = request?.headers.get("host");
    const requestOrigin = host ? `https://${host}` : null;
    const origins = ["*"];
    if (origin) origins.push(origin);
    if (requestOrigin) origins.push(requestOrigin);
    if (process.env.WEBSITE_URL) origins.push(process.env.WEBSITE_URL.replace(/\/$/, ""));
    return origins;
  },
  plugins: [bearer(), expo()],
});
