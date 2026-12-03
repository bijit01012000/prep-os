// Guest / PUBLIC_BUILD stand-in for personal or account-bound islands (PrepOS Bot, Tixolve/AutoRCA/offer islands).
// Swapped in by the Vite plugin in astro.config.mjs — renders nothing, so none of their code or text is bundled.
export default function Empty(_props: Record<string, unknown>) { return null; }
