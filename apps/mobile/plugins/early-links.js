/* global require, module */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Expo loads plugins as CommonJS
const { withMainActivity } = require("expo/config-plugins");

const START = "class MainActivity : ReactActivity() {";
const CODE = `${START}
  private var shown = false

  override fun onResume() {
    super.onResume()
    shown = true
  }

  override fun onNewIntent(intent: Intent) {
    // Android closed the app but kept its place, and a link brings it back. Nothing listens for links yet,
    // so this becomes the link the app was opened with. Later ones reach the router by themselves.
    if (!shown) setIntent(intent)
    super.onNewIntent(intent)
  }
`;

/** Without it a tap on the widget's Shut down only opens the app, when Android closed it in the background. */
module.exports = (config) => withMainActivity(config, (c) => {
  const code = c.modResults.contents;
  if (code.includes("private var shown")) return c;
  if (!code.includes(START) || !code.includes("import android.os.Build\n")) throw new Error("MainActivity looks different now, so early-links.js needs a change.");
  c.modResults.contents = code.replace("import android.os.Build\n", "import android.content.Intent\nimport android.os.Build\n").replace(START, CODE);
  return c;
});
