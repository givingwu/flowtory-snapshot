/** Load the locally bundled design fonts without introducing custom CSS rules. */
export function loadDesignFonts() {
  if (typeof FontFace === "undefined" || !document.fonts) return;
  for (const [family, file, weight] of [
    ["Inter", "inter-latin-wght-normal.woff2", "100 900"],
    ["JetBrains Mono", "jetbrains-mono-latin-wght-normal.woff2", "100 800"],
  ]) {
    const face = new FontFace(family, `url(/fonts/${file})`, { weight, display: "swap" });
    document.fonts.add(face);
    void face.load().catch(() => {
      // Keep system fallbacks usable if a local font asset is unavailable.
      document.fonts.delete(face);
    });
  }
}
