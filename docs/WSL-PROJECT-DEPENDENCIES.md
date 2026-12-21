# WSL project dependency inventory

In **Settings → Connection → Repositories**, add absolute project checkout paths inside the WSL user's Linux home, or use paths starting with `~/`. This is an explicit list, one root per line. Select that PC, then in **Cleanup** click **Check node_modules**. The scan checks up to six configured roots, in order. It does not look for repositories elsewhere under the home folder. Put the package root in the list, not its `node_modules` directory. Symlinked or mounted paths are skipped. The probe needs Python 3, GNU timeout, an ext4 WSL home, and a previously verified SSH host key.

Results show an allocated size estimate, the directory's modification time, and recognized root lockfile names. These signals do not establish that the project is idle, that dependencies can be rebuilt, or that deleting them would shrink the Windows virtual disk. The size check does not follow symlinks or open project file contents. Missing, changed, unsafe, or over-budget paths do not show a partial estimate.

This is a separate, manually requested read-only check. Weekly known-cache reminders and the existing Cleanup rehearsal are unchanged. No files are removed.
