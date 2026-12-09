import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The web app is served locally on the venue PC and read over the LAN by
  // tablets, the operator PC, and the TV browser - it never needs to be
  // pre-rendered/exported as static files, so the default Node server
  // output (with its dev/runtime flexibility) is what we want here.
  reactStrictMode: true,
};

export default nextConfig;
