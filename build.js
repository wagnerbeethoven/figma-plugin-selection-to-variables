const esbuild = require("esbuild");
const fs = require("fs");
const path = require("path");

const isWatch = process.argv.includes("--watch");
const root = __dirname;
const distDir = path.join(root, "dist");
const uiSource = path.join(root, "src", "ui.html");
const uiStyle = path.join(root, "src", "ui.css");
const uiTarget = path.join(distDir, "ui.html");

const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const buildDate = new Date().toISOString().slice(0, 10);

function ensureDist() {
  fs.mkdirSync(distDir, { recursive: true });
}

async function run() {
  ensureDist();

  const ctx = await esbuild.context({
    entryPoints: [path.join(root, "src", "code.ts"), path.join(root, "src", "ui.ts")],
    bundle: true,
    format: "iife",
    target: "es2018",
    platform: "browser",
    outdir: distDir,
    plugins: [{
      name: "inline-ui",
      setup(build) {
        build.onEnd(result => {
          if (result.errors.length === 0) inlineUiScript();
        });
      }
    }],
    define: {
      PLUGIN_VERSION: JSON.stringify(pkg.version),
      PLUGIN_BUILD_DATE: JSON.stringify(buildDate),
    }
  });

  if (isWatch) {
    await ctx.watch();
    for (const file of [uiSource, uiStyle]) fs.watch(file, () => {
      try { inlineUiScript(); }
      catch (error) { console.error("UI template update failed:", error); }
    });
    console.log("Watching for changes...");
    return;
  }

  await ctx.rebuild();
  await ctx.dispose();
  console.log("Build complete.");
}

function inlineUiScript() {
  const css = fs.readFileSync(uiStyle, "utf8");
  const html = fs.readFileSync(uiSource, "utf8").replace("<!-- UI_STYLE -->", () => `<style>\n${css}</style>`);
  const uiScript = fs.readFileSync(path.join(distDir, "ui.js"), "utf8");
  const startupGuard = `
function reportUiError(error) {
  console.error("Selection to Variables UI:", error);
  var banner = document.getElementById("uiError");
  if (!banner) {
    banner = document.createElement("div");
    banner.id = "uiError";
    banner.setAttribute("role", "alert");
    banner.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:1000;padding:12px;background:#fff0f0;color:#8b0000;font:13px sans-serif;white-space:pre-wrap";
    document.body.appendChild(banner);
  }
  banner.textContent = "Erro na interface do plugin. Copie esta mensagem:\\n" + (error && error.message ? error.message : String(error));
}
window.addEventListener("error", function(event) { reportUiError(event.error || event.message); });
window.addEventListener("unhandledrejection", function(event) { reportUiError(event.reason); });
`;
  // A function replacement preserves dollar sequences in the bundled script.
  const finalHtml = html.replace("<!-- UI_SCRIPT -->", () => `<script>\n${startupGuard}\ntry {\n${uiScript}\n} catch (error) { reportUiError(error); }\n</script>`);
  fs.writeFileSync(uiTarget, finalHtml, "utf8");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
