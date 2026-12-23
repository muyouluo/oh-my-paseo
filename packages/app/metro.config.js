// Metro checks .js before .cjs. Preserve Paseo's resolver and all platform variants.
const paseo = require("./metro.config.cjs");
const { withWorkbench } = require("./plugins/oh-my-paseo-resolver.cjs");
module.exports = withWorkbench(paseo, process.env);
