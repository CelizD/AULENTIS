import path from "node:path";
import type { NextConfig } from "next";
if ((process.env.AULENTIS_MODE ?? "demo") !== "demo") throw new Error("Only synthetic demo mode is supported");
const config: NextConfig = { turbopack: { root: path.resolve(__dirname, "../..") }, poweredByHeader: false, async headers() {
  return [{ source: "/:path*", headers: [
    {key:"X-Content-Type-Options",value:"nosniff"},
    {key:"Referrer-Policy",value:"strict-origin-when-cross-origin"},
    {key:"X-Frame-Options",value:"DENY"},
    {key:"Permissions-Policy",value:"camera=(), microphone=(), geolocation=()"}
  ]}];
}};
export default config;
