/* global document, window, navigator, fetch, IntersectionObserver */
// The hero's sky follows the PC in the recording: sunset while it's on, night asleep, dawn while it wakes.
const hero = document.querySelector(".hero");
const loop = document.getElementById("loop");
const pause = document.querySelector(".pause");
const skyAt = (seconds) => (seconds < 4.3 || seconds >= 17.6 ? "day" : seconds < 11.2 ? "night" : "dawn");
let wanted = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let seen = false;
function play() {
  if (wanted && seen) loop.play().catch(() => {});
  else loop.pause();
  pause.classList.toggle("is-paused", !wanted);
  pause.setAttribute("aria-label", wanted ? "Pause the recording" : "Play the recording");
}
loop.addEventListener("timeupdate", () => { hero.dataset.sky = skyAt(loop.currentTime); });
pause.hidden = false;
pause.addEventListener("click", () => { wanted = !wanted; play(); });
new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; play(); }).observe(loop);

const screens = {
  home: ["What’s running, how much disk is left and the power controls, on one page.", "Home with three running projects, 64 GB free, and shortcuts for power, lights and the shared keyboard"],
  "dev-preview": ["Open an Electron project from WSL in its own Mac window, with hot reload.", "Dev Preview with three projects, their Git branches and ports"],
  cleanup: ["Claude Code on the PC looks at what’s taking up space and says what can go.", "Cleanup with old projects, their dependencies and package caches, and how much each would free"],
};
const views = document.querySelector(".views");
const screen = document.getElementById("screen");
views.hidden = false;
views.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const name = button.dataset.screen;
  const [text, alt] = screens[name];
  screen.src = "assets/app-" + name + ".webp";
  screen.alt = alt;
  document.getElementById("view-text").textContent = text;
  for (const item of views.querySelectorAll("button")) item.setAttribute("aria-pressed", String(item === button));
});

const menu = document.querySelector(".menu-toggle");
const navigation = document.getElementById("navigation");
menu.hidden = false;
function toggleMenu(open) {
  navigation.classList.toggle("is-open", open);
  menu.setAttribute("aria-expanded", String(open));
}
menu.addEventListener("click", () => {
  const open = menu.getAttribute("aria-expanded") !== "true";
  toggleMenu(open);
  if (open) navigation.querySelector("a").focus();
});
document.addEventListener("click", (event) => {
  if (!menu.contains(event.target)) toggleMenu(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && navigation.classList.contains("is-open")) {
    toggleMenu(false);
    menu.focus();
  }
});
document.addEventListener("focusin", (event) => {
  if (!navigation.contains(event.target) && !menu.contains(event.target)) toggleMenu(false);
});

const versions = document.getElementById("versions");
function showVersions() {
  if (window.location.hash === "#versions") versions.open = true;
}
showVersions();
window.addEventListener("hashchange", showVersions);
document.querySelector('a[href="#versions"]').addEventListener("click", () => { versions.open = true; });

const repo = "https://github.com/Eliezir/elsewhere";
const downloads = document.querySelectorAll(".dl[data-kind]");
// Nothing tells Apple silicon from Intel, so a Mac gets the newer one.
const preferred = /Android|iPhone|iPad/i.test(navigator.userAgent) ? "" : /Win/i.test(navigator.platform || navigator.userAgent) ? "exe" : "arm64";
for (const link of downloads) link.classList.toggle("suggested", link.dataset.kind === preferred);

const packages = { arm64: "arm64.dmg", x64: "x64.dmg", exe: "x64.exe" };
function assetFor(release, kind) {
  return release.assets.find((a) => a.state === "uploaded" &&
    a.name.toLowerCase().endsWith(packages[kind]) &&
    a.browser_download_url.startsWith(repo + "/releases/download/" + release.tag_name + "/"));
}

function versionRow(release) {
  const row = document.createElement("li");
  const head = document.createElement("a");
  head.href = repo + "/releases/tag/" + release.tag_name;
  head.textContent = release.tag_name;
  const date = document.createElement("span");
  date.textContent = new Date(release.published_at).toLocaleDateString("en", { year: "numeric", month: "short", day: "numeric" });
  const files = document.createElement("span");
  files.className = "files";
  for (const [kind, label] of [["arm64", "Apple silicon"], ["x64", "Intel Mac"], ["exe", "Windows"]]) {
    const asset = assetFor(release, kind);
    if (!asset) continue;
    const a = document.createElement("a");
    a.href = asset.browser_download_url;
    a.textContent = label;
    a.setAttribute("aria-label", label + " " + release.tag_name);
    files.append(a);
  }
  row.append(head, date, files);
  return row;
}

// Keep the bundled links usable if the API is unavailable or a build is still uploading.
async function loadReleases() {
  const response = await fetch("https://api.github.com/repos/Eliezir/elsewhere/releases?per_page=20");
  if (!response.ok) return;
  const all = await response.json();
  const releases = all.filter((r) => !r.draft && !r.prerelease && /^v\d+\.\d+\.\d+$/.test(r.tag_name));
  if (!releases.length) return;
  document.getElementById("version-list").prepend(...releases.map(versionRow));
  const latest = releases[0];
  if (![...downloads].every((link) => assetFor(latest, link.dataset.kind))) return;
  for (const link of downloads) {
    const asset = assetFor(latest, link.dataset.kind);
    link.href = asset.browser_download_url;
    link.querySelector("span").textContent += ", " + Math.round(asset.size / 1048576) + " MB";
  }
}
loadReleases().catch(() => { /* The static download and version links remain available. */ });
