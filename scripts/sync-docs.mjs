import { copyFileSync, mkdirSync } from "node:fs";
const dest = "apps/api/internal/docs/assets";
mkdirSync(dest, { recursive: true });
for (const file of ["swagger-ui.css", "swagger-ui-bundle.js", "swagger-ui-standalone-preset.js", "favicon-32x32.png"]) copyFileSync(`node_modules/swagger-ui-dist/${file}`, `${dest}/${file}`);
copyFileSync("contracts/openapi/fitquest.yaml", `${dest}/fitquest.yaml`);
