// Settings that name the personal subjects (behavioral, tixolve, projects, salary). Kept in their own module so the guest /
// PUBLIC_BUILD site can swap it for personal.public.js (Vite alias in astro.config.mjs) and no private name reaches its bundles.
// Consumers: plan.js (BOOST, PRESETS), p0.js (RULES), PlanApp (BOOST_NOTE). Behaviour of the owner build is unchanged.
export const PRIVATE_BOOST = { behavioral: 1.8, tixolve: 1.6, projects: 1.5, salary: 1.5 };
export const PRIVATE_PRESET_WEIGHTS = {
  backend: { behavioral: 1, tixolve: 1, projects: 1, salary: 0.7 },
  ai: { behavioral: 1, tixolve: 0.8, projects: 0.8, salary: 0.6 },
};
export const PRIVATE_P0_RULES = [
  'Behavioral Parts I–II (motivation, fit, projects, technical judgment)',
  'Tixolve: overview, s01 (elevator pitch), s02 (architecture)',
  'Projects: AutoRCA',
];
export const BOOST_NOTE = 'Interview Q&A, behavioural, Tixolve and projects are automatically pulled earlier.';
