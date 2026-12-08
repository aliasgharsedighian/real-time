/* global document, localStorage, window */

try {
  if (localStorage.getItem("batgram-theme") === "light") {
    document.documentElement.dataset.theme = "light";
    document.querySelector('meta[name="theme-color"]').content = "#ffffff";
  }
} catch {
  // The default theme works when storage is unavailable.
}

document.querySelector("main a").addEventListener("click", (event) => {
  event.preventDefault();
  window.location.reload();
});
window.addEventListener("online", () => window.location.reload(), { once: true });
