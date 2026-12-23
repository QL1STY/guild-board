import type { CapacitorConfig } from "@capacitor/cli";

// GB_PHONE_WWW is set by `build.ps1 -Check` alone, for the test page in www-check.
const config: CapacitorConfig = {
  appId: "io.github.ql1sty.guildboard",
  appName: "Guild Board",
  webDir: process.env.GB_PHONE_WWW ?? "../web/dist-phone",
  // The bridge would otherwise log every plugin call of a debug build with its data: Keep's value among them.
  loggingBehavior: "none",
  server: {
    androidScheme: "https",
    cleartext: false,
    errorPath: "old.html", // for a WebView older than minWebViewVersion
  },
  android: {
    allowMixedContent: false,
    minWebViewVersion: 113, // linear() in the page's motion, and color-mix() in its colours
    // webContentsDebuggingEnabled is left out: Capacitor turns it on in a debug build alone.
  },
  plugins: {
    // Edge to edge: the page gets the bars' sizes as --safe-area-inset-* (and env()), with viewport-fit=cover.
    SystemBars: { insetsHandling: "css" },
  },
};

export default config;
