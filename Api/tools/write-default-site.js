/**
 * Writes the original website design into the public site's source (WebMain/src/site/defaultSite.json).
 * The public site shows that file whenever nothing has been made live in GBT Office → Website → Design.
 * Run after changing the "original" design in Route/Website/siteTemplates.js:
 *
 *     node tools/write-default-site.js [path to WebMain]
 */
const fs = require("fs");
const path = require("path");
const { template, DEFAULT_ID } = require("../Route/Website/siteTemplates");

const webMain = path.resolve(process.argv[2] || path.join(__dirname, "../../../WebMain"));
const out = path.join(webMain, "src/site/defaultSite.json");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(template(DEFAULT_ID), null, 1) + "\n");
console.log("Written", out);
