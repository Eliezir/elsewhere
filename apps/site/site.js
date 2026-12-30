/* global document, window, navigator, fetch, IntersectionObserver, setTimeout, clearTimeout */
// One evening. The sky and the phone follow the chapter you're reading, and in the first one they follow the PC:
// in the recording, or in your hands once you press the button.
const evening = document.querySelector(".evening");
const loop = document.getElementById("loop");
const pause = document.querySelector(".pause");
const power = document.getElementById("power");
const status = document.querySelector(".status");
const framed = window.matchMedia("(min-width: 861px) and (min-height: 521px)");
const still = window.matchMedia("(prefers-reduced-motion: reduce)");
// Moments in the recording, in seconds.
const SLEEP = 3.65, ASLEEP = 7.9, WAKE = 9.25, ON = 13.6;
const skyAt = (t) => (t < 3.6 || t >= 12.8 ? "on" : t < 9.2 ? "night" : "dawn");
const ASLEEP_TEXT = "Asleep. Everything stays open.", ON_TEXT = "The PC is on.";
let chapter = "hero", pc = "on", yours = false, playing = !still.matches, visible = true, stopAt = null, startAt = ON, later;

function paint() {
  const { sky, shot } = document.querySelector(`[data-chapter="${chapter}"]`).dataset;
  evening.dataset.sky = chapter === "hero" ? pc : sky;
  evening.dataset.shot = shot;
  // Until you press it, the name stays put while the recording goes on.
  power.textContent = yours && pc === "night" ? "Wake it up" : "Put it to sleep";
}
function say(text) { if (status.textContent !== text) status.textContent = text; }
function load() {
  if (loop.src) return;
  loop.preload = "auto";
  loop.src = "assets/phone." + (loop.canPlayType("video/webm; codecs=vp9") ? "webm" : "mp4");
}
function seek(time) {
  startAt = time;
  if (loop.readyState) loop.currentTime = time;
}
function run() {
  if (framed.matches && playing && visible && chapter === "hero" && evening.classList.contains("ready")) {
    load();
    loop.play().catch((error) => {
      if (error.name !== "NotAllowedError") return;
      playing = false;
      if (stopAt !== null) seek(stopAt);
      run();
    });
  } else loop.pause();
  pause.classList.toggle("is-paused", !playing);
  pause.setAttribute("aria-label", (playing ? "Pause" : "Play") + " the recording of the app");
}
// Straight to where your last press leads, without the way there.
function settle() {
  clearTimeout(later);
  if (!yours || pc === "dawn") pc = "on";
  say(pc === "night" ? ASLEEP_TEXT : ON_TEXT);
  if (yours && framed.matches) {
    playing = false;
    stopAt = pc === "night" ? ASLEEP : ON;
    load();
    seek(stopAt);
  }
  paint();
  run();
}
loop.addEventListener("loadedmetadata", () => { loop.currentTime = startAt; });
loop.addEventListener("playing", () => loop.classList.add("has-picture"));
loop.addEventListener("seeked", () => loop.classList.add("has-picture"));
loop.addEventListener("timeupdate", () => {
  if (!framed.matches) return;
  if (stopAt !== null && playing && loop.currentTime >= stopAt) { playing = false; run(); }
  pc = skyAt(loop.currentTime);
  if (yours && pc === "on") say(ON_TEXT);
  if (chapter === "hero") paint();
});
// Without the recording there's nothing to control: the page stays at sunset.
loop.addEventListener("error", () => {
  if (!framed.matches) return;
  power.hidden = pause.hidden = true;
  loop.classList.remove("has-picture");
  yours = playing = false;
  settle();
});
pause.addEventListener("click", () => { playing = !playing; run(); });
power.addEventListener("click", () => {
  const wake = yours && pc === "night";
  clearTimeout(later);
  yours = true;
  evening.classList.add("ready");
  loop.loop = false;
  pause.hidden = true;
  pc = wake ? "dawn" : "night";
  if (still.matches) { settle(); return; }
  say(wake ? "Waking up." : ASLEEP_TEXT);
  paint();
  if (!framed.matches) {
    if (wake) later = setTimeout(settle, 2600);
    return;
  }
  stopAt = wake ? ON : ASLEEP;
  playing = true;
  seek(wake ? WAKE : SLEEP);
  run();
});

// The chapter you're reading decides: the one in the middle, or beside the phone the one whose words come in.
function read(entries) {
  const next = entries.find((entry) => entry.isIntersecting)?.target.dataset.chapter;
  if (!next || next === chapter) return;
  const from = chapter;
  chapter = next;
  if (from === "hero") { if (!framed.matches) settle(); } else clearTimeout(later);
  paint();
  // Going down, night falls while it waits for the last agent, and then it turns off.
  if (chapter === "bed" && from !== "wake") {
    evening.dataset.shot = "finish";
    later = setTimeout(paint, still.matches ? 0 : 900);
  }
  run();
}
function arrive(entries) {
  for (const { target, isIntersecting } of entries) target.classList.toggle("early", !isIntersecting);
}
let reading, arriving;
function watch() {
  reading?.disconnect();
  arriving?.disconnect();
  reading = new IntersectionObserver(read, { rootMargin: framed.matches ? "-30% 0px -70% 0px" : "-50% 0px -50% 0px" });
  for (const item of document.querySelectorAll(".chapter")) reading.observe(item);
  // The words show up once they're clear of the pale hills.
  arriving = new IntersectionObserver(arrive, { rootMargin: "99999px 0px -" + (framed.matches ? 86 : 92) + "% 0px" });
  for (const item of document.querySelectorAll(".slide")) arriving.observe(item);
}
for (const item of document.querySelectorAll(".slide")) item.classList.add("early");
watch();
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  run();
}).observe(evening);

power.hidden = false;
pause.hidden = false;
framed.addEventListener("change", () => { watch(); settle(); });
function start() {
  evening.classList.add("ready");
  run();
}
if (document.readyState === "complete") start(); else window.addEventListener("load", start);

const mascot = document.querySelector(".mascot");
mascot.classList.add("waiting");
new IntersectionObserver(([entry], observer) => {
  if (!entry.isIntersecting) return;
  mascot.classList.remove("waiting");
  observer.disconnect();
}, { threshold: 0.3 }).observe(mascot);

const texts = {
  home: "What’s running, how much disk is left and the power controls, on one page.",
  "dev-preview": "See an Electron project that runs in WSL in its own Mac window, with hot reload.",
  cleanup: "Free space on the PC or the Mac. Claude Code advises, you choose what goes.",
};
const views = document.querySelector(".views");
function mark() {
  const button = views.querySelector("[aria-pressed=true]");
  views.style.setProperty("--x", button.offsetLeft + "px");
  views.style.setProperty("--w", button.offsetWidth + "px");
}
views.hidden = false;
mark();
document.fonts.ready.then(mark);
window.addEventListener("resize", mark);
views.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const name = button.dataset.screen;
  document.getElementById("view-text").textContent = texts[name];
  for (const item of views.querySelectorAll("button")) item.setAttribute("aria-pressed", String(item === button));
  for (const item of document.querySelectorAll(".window picture")) item.classList.toggle("away", item.dataset.screen !== name);
  mark();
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
// Nothing tells Apple silicon from Intel, so a Mac gets the newer one. An iPhone or Linux gets no suggestion.
const agent = navigator.userAgent;
const own = /Android/.test(agent) ? "[data-os=android]" : /iPhone|iPad/.test(agent) || navigator.maxTouchPoints > 1 && /Mac/.test(agent) ? null : /Windows/.test(agent) ? "[data-kind=exe]" : /Macintosh/.test(agent) ? "[data-kind=arm64]" : null;
if (own) {
  const link = document.querySelector(".dl" + own);
  link.classList.add("suggested");
  link.parentElement.prepend(link);
}

const packages = { arm64: "arm64.dmg", x64: "x64.dmg", exe: "x64.exe", android: ".apk" };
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
  for (const [kind, label] of [["arm64", "Apple silicon"], ["x64", "Intel Mac"], ["exe", "Windows"], ["android", "Android"]]) {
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

function useAsset(link, asset) {
  link.href = asset.browser_download_url;
  link.querySelector("span").textContent += ", " + Math.round(asset.size / 1048576) + " MB";
}

// Keep the bundled links usable if the API is unavailable or a build is still uploading.
async function loadReleases() {
  const response = await fetch("https://api.github.com/repos/Eliezir/elsewhere/releases?per_page=12");
  if (!response.ok) return;
  const all = await response.json();
  const releases = all.filter((r) => !r.draft && !r.prerelease && /^v\d+\.\d+\.\d+$/.test(r.tag_name));
  if (!releases.length) return;
  document.getElementById("version-list").prepend(...releases.map(versionRow));
  // The Android app has its own versions, so not every release brings one.
  const phone = releases.map((r) => assetFor(r, "android")).find(Boolean);
  if (phone) useAsset(document.querySelector(".dl[data-os=android]"), phone);
  const latest = releases[0];
  if (![...downloads].every((link) => assetFor(latest, link.dataset.kind))) return;
  for (const link of downloads) useAsset(link, assetFor(latest, link.dataset.kind));
}
new IntersectionObserver(([entry], observer) => {
  if (!entry.isIntersecting) return;
  observer.disconnect();
  loadReleases().catch(() => { /* The static download and version links remain available. */ });
}, { rootMargin: "100% 0px" }).observe(document.getElementById("download"));
