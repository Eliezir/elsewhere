# Opt-in WSL npm cache maintenance preview

Disabled by default. For a development/test launch, `ELSEWHERE_ENABLE_NPM_MAINTENANCE=1` enables **Verify npm cache…** in Cleanup for the selected PC. Do not turn it on for an ordinary installed run unless you intend to test it. Weekly storage checks remain read-only.

The button checks the exact standard WSL npm download-cache scope, then shows a Cancel-default confirmation in the main window. Finish package installs and builds that use this cache before proceeding. Elsewhere blocks known package/open-file activity and incomplete safety checks; its lock serializes only Elsewhere requests, so other terminals and software can still start working. If you need guaranteed exclusion, cancel and leave the cache alone.

After confirmation, the check runs again with the same verified SSH host, profile and cache identity. The test supports system Node at `/usr/bin/node` and system npm through `/usr/bin/npm` resolving to a supported root-owned distro location. It does not fall back to a PATH lookup, NVM, downloads, or project tools.

npm's [cache verify](https://docs.npmjs.com/cli/v11/commands/npm-cache/) is native maintenance: it checks cache contents and can reclaim unneeded data, not a full purge. A subsequent build may fetch something again. There is no automatic maintenance, raw removal, or deletion of project dependencies, pip caches, or node-gyp SDK files. The reported difference is a cache size estimate, not reclaimed Windows drive space. A failed or interrupted attempt after launch may be partially complete and is never retried automatically.
