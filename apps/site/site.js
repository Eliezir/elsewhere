/* global document, window, navigator, fetch */
const screens = {
  home: "Home showing running projects, WSL disk space and shortcuts",
  "dev-preview": "Dev Preview listing three projects with Git details and ports",
  "menu-connected": "Connected menu with the preview count and available disk space",
  "menu-offline": "No response menu with the time of the last reading",
};

function switcher(selector, imageId, file) {
  const group = document.querySelector(selector);
  const image = document.getElementById(imageId);
  group.hidden = false;
  group.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const name = file(button);
    image.src = "assets/" + name + ".png";
    image.alt = screens[name];
    for (const item of group.querySelectorAll("button")) {
      item.setAttribute("aria-pressed", String(item === button));
    }
  });
}

switcher(".views", "screen", (button) => button.dataset.screen);
switcher(".choices", "popover", (button) => "menu-" + button.dataset.state);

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
const downloads = document.querySelectorAll(".dl");
const preferred = /Win/i.test(navigator.platform || navigator.userAgent) ? "win" : "mac";
for (const link of downloads) link.classList.toggle("suggested", link.dataset.os === preferred);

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
  const tag = document.getElementById("latest-tag");
  tag.textContent = latest.tag_name;
  tag.href = repo + "/releases/tag/" + latest.tag_name;
  for (const link of downloads) {
    const asset = assetFor(latest, link.dataset.kind);
    link.href = asset.browser_download_url;
    link.querySelector("span").textContent += " · " + Math.round(asset.size / 1048576) + " MB";
  }
}
loadReleases().catch(() => { /* The static download and version links remain available. */ });
