# Elsewhere test releases

Test packages use a separate GitHub Actions workflow. It accepts only annotated
`vMAJOR.MINOR.PATCH-rc.N` tags; the existing stable workflow accepts only
`vMAJOR.MINOR.PATCH`. Cut an RC tag only after the exact candidate commit has
passed the normal project checks and has been reviewed for what is safe to test.

Use the annotation to describe what is included, what's still blocked or
disabled, the suggested smoke tests, and which behavior was only simulated.
Annotations become public release notes. Don't include private machines,
credentials, user data, or test outputs that reveal them.

The workflow packages the Mac (Apple silicon and Intel) and Windows installers
from the same tagged source. It publishes a GitHub prerelease only after both
packaging jobs succeed and all five expected assets are present and nonempty.
It does not move the stable download link. The packages are unsigned.

If packaging/uploading fails, don't replace an existing tag, release or asset.
Check the jobs and whether a draft release was left behind. Inspect an existing
draft and assets before deciding whether to finish it or cut a fresh numeric RC.
Only share links to a published prerelease whose intended installer assets are
all present.
