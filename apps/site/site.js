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
let chapter = "hero", pc = "on", yours = false, playing = !still.matches, stopAt = null, later;

function paint() {
  const { sky, shot } = document.querySelector(`[data-chapter="${chapter}"]`).dataset;
  evening.dataset.sky = chapter === "hero" ? pc : sky;
  evening.dataset.shot = shot;
  power.textContent = pc === "night" ? "Wake it up" : "Put it to sleep";
}
function run() {
  if (framed.matches && playing && chapter === "hero") {
    if (!loop.src) loop.src = "assets/phone." + (loop.canPlayType("video/webm; codecs=vp9") ? "webm" : "mp4");
    loop.play().catch(() => {});
  } else loop.pause();
  pause.classList.toggle("is-paused", !playing);
  pause.setAttribute("aria-label", playing ? "Pause the recording" : "Play the recording");
}
loop.addEventListener("playing", () => loop.classList.add("has-picture"));
loop.addEventListener("seeked", () => loop.classList.add("has-picture"));
loop.addEventListener("timeupdate", () => {
  if (stopAt !== null && loop.currentTime >= stopAt) { playing = false; run(); }
  if (yours && !framed.matches) return;
  pc = skyAt(loop.currentTime);
  if (chapter === "hero") paint();
});
pause.addEventListener("click", () => { playing = !playing; run(); });

function say(text) { status.textContent = text; }
power.addEventListener("click", () => {
  const wake = pc === "night";
  clearTimeout(later);
  yours = true;
  loop.loop = false;
  pause.hidden = true;
  pc = wake ? (still.matches ? "on" : "dawn") : "night";
  say(wake ? "Waking up." : "Asleep. Everything stays open.");
  if (wake) later = setTimeout(() => { if (!framed.matches) { pc = "on"; paint(); } say("The PC is on."); }, still.matches ? 0 : 2600);
  paint();
  if (!framed.matches) return;
  if (!loop.src) { playing = true; run(); }
  stopAt = wake ? ON : ASLEEP;
  const go = () => {
    loop.currentTime = still.matches ? stopAt : wake ? WAKE : SLEEP;
    playing = !still.matches;
    run();
  };
  if (loop.readyState) go(); else loop.addEventListener("loadedmetadata", go, { once: true });
});

// The chapter in the middle of the screen decides.
const reading = new IntersectionObserver((entries) => {
  const next = entries.find((entry) => entry.isIntersecting)?.target.dataset.chapter;
  if (!next || next === chapter) return;
  const from = chapter;
  chapter = next;
  if (from === "bed") clearTimeout(later);
  paint();
  // Going down, you see it wait for the last agent first, and then turn off.
  if (chapter === "bed" && from !== "wake") {
    evening.dataset.sky = "on";
    evening.dataset.shot = "finish";
    later = setTimeout(paint, still.matches ? 0 : 1100);
  }
  run();
}, { rootMargin: "-50% 0px -50% 0px" });
for (const item of document.querySelectorAll(".chapter")) reading.observe(item);
const arriving = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting, boundingClientRect } of entries) target.classList.toggle("early", !isIntersecting && boundingClientRect.top > 0);
}, { rootMargin: "0px 0px -92% 0px" });
for (const item of document.querySelectorAll(".slide")) {
  item.classList.add("early");
  arriving.observe(item);
}

power.hidden = false;
pause.hidden = false;
framed.addEventListener("change", run);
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
  cleanup: "What takes up space on the PC or the Mac. Claude Code gives advice, you choose what to delete.",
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
if (own) document.querySelector(".dl" + own).classList.add("suggested");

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
  const response = await fetch("https://api.github.com/repos/Eliezir/elsewhere/releases?per_page=12");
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
new IntersectionObserver(([entry], observer) => {
  if (!entry.isIntersecting) return;
  observer.disconnect();
  loadReleases().catch(() => { /* The static download and version links remain available. */ });
}, { rootMargin: "100% 0px" }).observe(document.getElementById("download"));
