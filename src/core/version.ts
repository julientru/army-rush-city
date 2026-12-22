// The game's version, kept here only. Army Rush City is full screen, so its <body> carries data-no-footer
// and the "© Julien Tru - Version x.y.z" footer other pages get is not shown.
export const APP_VERSION = "1.3.0";

/** Adds the version footer, unless the page's <body> has data-no-footer. */
export function addFooter(): void {
  if (document.body.hasAttribute("data-no-footer")) return;
  const footer = document.createElement("footer");
  footer.className = "site-footer";
  footer.innerHTML = '<span class="copyleft">&copy;</span> Julien Tru - Version ' + APP_VERSION;
  document.body.appendChild(footer);
}
