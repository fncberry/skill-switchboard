const root = document.documentElement;
const theme = document.querySelector("#theme");
const languages = document.querySelectorAll("[data-lang]");
const preview = document.querySelector(".preview");
const screenImage = document.querySelector("#screen");
const viewer = document.querySelector("#viewer");
const guide = document.querySelector("#guide");
const installers = document.querySelectorAll("[data-os]");

function detectPlatform() {
  const ua = navigator.userAgent;
  if (/Android|iPhone|iPod|iPad|Mobile|Windows Phone/i.test(ua)
      || (/Mac/i.test(navigator.platform) && navigator.maxTouchPoints > 1)) return "mobile";
  if (/Windows/i.test(ua)) return "windows";
  if (/Macintosh|Mac OS X/i.test(ua)) return "mac";
  if (/Linux/i.test(ua)) return "linux";
  return "unknown";
}

const platform = detectPlatform();
const mobile = platform === "mobile";
const primary = document.querySelector(".primary");
document.querySelector("#phone").hidden = !mobile;
document.querySelector(".others").hidden = mobile;
document.querySelector(".mac-note").hidden = platform !== "mac";

function showGuide(os) {
  const details = document.getElementById(os);
  const content = [...details.children].slice(1);
  if (os === "windows" || os === "mac") {
    content.unshift(...document.querySelectorAll("#install > p[lang]"));
  }
  if (os === "mac") content.push(document.querySelector(".notice"));
  guide.querySelector("h2").textContent = details.querySelector("summary").textContent;
  guide.querySelector(".instructions").replaceChildren(...content.map(node => node.cloneNode(true)));
  guide.showModal();
  guide.scrollTop = 0;
}

for (const link of installers) {
  const os = link.dataset.os;
  link.setAttribute("aria-haspopup", "dialog");
  link.addEventListener("click", () => showGuide(os));
  if (os === platform || (platform === "linux" && ["deb", "rpm"].includes(os))) {
    primary.insertBefore(link, document.querySelector(".version"));
    link.innerHTML = '<svg aria-hidden="true"><use href="#download"/></svg><span></span>';
  }
}

function render() {
  const ko = root.lang === "ko";
  const dark = root.dataset.theme === "dark";
  for (const button of languages) {
    button.setAttribute("aria-pressed", button.dataset.lang === root.lang);
  }
  theme.setAttribute("aria-label", dark
    ? (ko ? "밝은 모드로 전환" : "Switch to light mode")
    : (ko ? "어두운 모드로 전환" : "Switch to dark mode"));
  for (const button of document.querySelectorAll("dialog button")) {
    button.setAttribute("aria-label", ko ? "닫기" : "Close");
  }
  preview.setAttribute("aria-label", ko ? "Skill Switchboard 화면 확대" : "Skill Switchboard, enlarge the screenshot");
  viewer.setAttribute("aria-label", ko ? "앱 화면" : "App screenshot");
  screenImage.src = "images/window-" + root.lang + "-" + root.dataset.theme + ".png";
  screenImage.alt = ko
    ? "왼쪽은 도구, 가운데는 고정한 스킬이 맨 위에 있고 도구마다 아이콘이 있는 목록, 오른쪽은 고른 스킬의 설명과 Claude Code, Codex, Antigravity 스위치입니다."
    : "Tools on the left, the list with pinned skills on top and an icon for each tool in the middle, and the selected skill with switches for Claude Code, Codex and Antigravity on the right.";

  const names = { windows: "Windows", mac: "macOS", deb: "Linux .deb", rpm: "Linux .rpm" };
  for (const link of installers) {
    const os = link.dataset.os;
    const name = names[os];
    const caption = link.querySelector("span");
    let label = ko ? name + " 다운로드" : "Download " + name;
    if (link.title) label += " (" + link.title + ")";
    else if (caption) label = ko ? name + "용 다운로드" : "Download for " + name;
    link.setAttribute("aria-label", label);
    if (!caption) continue;
    caption.textContent = label;
    if (platform === "linux") {
      caption.textContent = name;
      const distro = document.createElement("small");
      distro.textContent = os === "deb" ? "Ubuntu / Debian" : "Fedora";
      caption.append(distro);
    }
  }
}

for (const button of languages) {
  button.addEventListener("click", () => {
    root.lang = button.dataset.lang;
    render();
  });
}
theme.addEventListener("click", () => {
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  render();
});
preview.addEventListener("click", () => {
  const image = viewer.querySelector("img");
  image.src = screenImage.src;
  image.alt = screenImage.alt;
  viewer.showModal();
});
for (const dialog of [guide, viewer]) {
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
}

root.lang = navigator.language.startsWith("ko") ? "ko" : "en";
root.dataset.theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
render();
