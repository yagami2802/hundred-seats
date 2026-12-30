// Idea Drop: opens the Idea board, where an idea is saved and judged.
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const system = ({ ground, well, ink, gray, accent, muted }) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o });
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };
const { t, second, well, gray, accent, root } = system({ ground: { light: "#03642B", dark: "#01421A" }, well: { light: "#015122", dark: "#003011" }, ink: "#FFFFFF", gray: { light: "#FFFFFFC7", dark: "#FFFFFFB8" }, accent: "#EFDD71", muted: "#FFFFFFBF" });
const DEEP = "#032E15", LEFT = { textAlign: "leading", maxWidth: "infinity", frameAlign: "leading" };

const BOARD = "https://claude.ai/artifact/4hBTqw3e2ZbiwfQeCAVUZZ";
// The slip: a yellow note that opens the Idea board at its empty note.
const slip = (h, z, w = "infinity") => Link(BOARD + "#new", VStack({ align: "leading", spacing: 0, ...(w === "infinity" ? { maxWidth: w } : { width: w }), height: h, padding: 12, background: accent, cornerRadius: 16 },
  HStack({ spacing: 0, maxWidth: "infinity" }, Icon("lightbulb", { font: h > 150 ? 48 : 28, style: "duotone", color: DEEP, fill: "#FFFFFF" }), Spacer({ minLength: 0 }), Icon("plus", { font: 17, weight: "bold", color: DEEP })),
  Spacer({ minLength: 0 }), t("New idea", z, "bold", { color: DEEP, lineLimit: 2, lineGap: 0, ...LEFT, accentable: true })));
// What the board says of each idea.
const TAKES = [["thumbs-up", "What's good", "The part worth keeping"], ["warning", "What's weak", "Said honestly"], ["arrow-right", "Next step", "One thing for this week"]];
const takes = (h, two) => VStack({ align: "leading", spacing: 0, maxWidth: "infinity" }, TAKES.map(([icon, a, b]) => HStack({ spacing: 12, height: h, maxWidth: "infinity" },
  Icon(icon, two ? { font: 20, color: accent, width: 36, height: 36, background: well, cornerRadius: 12 } : { font: 17, color: accent, width: 20 }),
  VStack({ align: "leading", spacing: 6, ...LEFT }, t(a, 15, "semibold", LEFT), two ? second(b, 15, LEFT) : null))));
const board = h => Link(BOARD, HStack({ height: h, maxWidth: "infinity", clip: "capsule", border: { color: { color: "#FFFFFF", opacity: 0.35 }, width: 1 }, background: well }, t("See all ideas", 15, "semibold")));

widget = {
  layout: 2,
  initialState: {},
  render(ctx) {
    const f = ctx.family, H = ctx.height, R = H - 32, base = { ...root, padding: 0, spacing: 0, align: "leading" };
    if (f === "small") return VStack({ ...base, spacing: 8 }, VStack({ align: "leading", padding: { horizontal: 4, top: 4 }, ...FULL, frameAlign: "topLeading" }, t("Got an idea?", 28, "bold", { ...LEFT, lineLimit: 2, lineGap: 0, accentable: true })),
      Link(BOARD + "#new", HStack({ spacing: 6, height: 36, maxWidth: "infinity", background: accent, clip: "capsule" }, Icon("lightbulb", { font: 17, style: "duotone", color: DEEP, fill: "#FFFFFF" }), t("New idea", 15, "bold", { color: DEEP }))));
    if (f === "medium") return HStack({ ...base, align: "top", spacing: 14 }, slip(R, 28, 124), VStack({ spacing: 0, ...FULL }, takes((R - 44) / 3, false), Spacer({ minLength: 0 }), board(36)));
    if (f === "extraWide") return HStack({ ...base, align: "top", spacing: 32 }, slip(R, 48), VStack({ spacing: 0, ...FULL }, takes((R - 60) / 3, true), Spacer({ minLength: 0 }), board(40)));
    const xl = f === "extraLarge", top = xl ? 200 : 92;
    return VStack({ ...base, spacing: 12 }, slip(top, 34), VStack({ padding: { horizontal: 4 }, maxWidth: "infinity" }, takes((R - top - 64) / 3, true)), board(40));
  },
  extraWide: ctx => widget.render(ctx),
};
