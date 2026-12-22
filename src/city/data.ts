// The city's fixed data: the ages, the resources, the jobs and the shape of the map.
import { t } from "../core/i18n";
import "../game/strings/city";
import type { Era, Job, ResId, Resource } from "../types/city";
import type { Point } from "../types/game";

// pop = people needed to reach this age, house = the look
// of the houses, mark = the landmark built in this age (it stays in the city forever),
// ride = what drives along the road, sky = what flies over the city.
export const ERAS: readonly Era[] = [
  { name: t("Stone Age"), emoji: "🦴", pop: 0, ground: "#a7c957", wall: "#8b5a2b", mark: "🗿", house: 0 },
  { name: t("First Farmers"), emoji: "🌾", pop: 4, ground: "#b5d67a", wall: "#8b5a2b", mark: "🌻", house: 0 },
  { name: t("Egyptian Empire"), emoji: "🐫", pop: 7, ground: "#e9d8a6", wall: "#c9a66b", mark: "pyramid", house: 1, tree: "🌴" },
  { name: t("Ancient Greece"), emoji: "🦉", pop: 10, ground: "#cfe1b9", wall: "#e0d6c8", mark: "🏛️", house: 2, tree: "🫒" },
  { name: t("Roman Empire"), emoji: "🦅", pop: 14, ground: "#b5c99a", wall: "#d6ccc2", mark: "🏟️", house: 2 },
  { name: t("Chinese Empire"), emoji: "🐉", pop: 18, ground: "#a7c4a0", wall: "#9c6644", mark: "🏯", house: 3, sky: "🪁", tree: "🎋" },
  { name: t("Viking Age"), emoji: "🛡️", pop: 23, ground: "#9cc5a1", wall: "#6f4518", mark: "🛶", house: 4, tree: "🌲" },
  { name: t("Middle Ages"), emoji: "🏰", pop: 29, ground: "#95d5b2", wall: "#8d99ae", mark: "🏰", house: 5 },
  { name: t("Renaissance"), emoji: "🎨", pop: 36, ground: "#b7e4c7", wall: "#bfb5a5", mark: "⛪", house: 6 },
  { name: t("Age of Explorers"), emoji: "🧭", pop: 44, ground: "#b7e4c7", wall: "#7f8c8d", mark: "⛵", house: 6, tree: "🌴" },
  { name: t("Industrial Age"), emoji: "🏭", pop: 53, ground: "#a3b18a", wall: "#9c6644", mark: "🏭", house: 7, sky: "🎈" },
  { name: t("Railway Age"), emoji: "🚂", pop: 63, ground: "#a3b18a", wall: "#7f5539", mark: "🚉", house: 7, ride: "🚂🚃🚃" },
  { name: t("Electric Age"), emoji: "💡", pop: 75, ground: "#b8c0a8", wall: "#6c757d", mark: "🗼", house: 8, ride: "🚋", sky: "🎈" },
  { name: t("Age of Cars"), emoji: "🚗", pop: 88, ground: "#ced4da", wall: "#6c757d", mark: "🎡", house: 8, ride: "🚗", sky: "🛩️" },
  { name: t("Jet Age"), emoji: "✈️", pop: 103, ground: "#ced4da", wall: "#6c757d", mark: "🛫", house: 9, ride: "🚌", sky: "✈️" },
  { name: t("Space Age"), emoji: "🚀", pop: 120, ground: "#dee2ff", wall: "#adb5bd", mark: "🚀", house: 10, ride: "🚙", sky: "🛰️" },
  { name: t("Computer Age"), emoji: "💻", pop: 140, ground: "#d8e2dc", wall: "#adb5bd", mark: "🖥️", house: 11, ride: "🚕", sky: "🚁" },
  { name: t("Internet Age"), emoji: "🌐", pop: 165, ground: "#cddafd", wall: "#8e9aaf", mark: "📡", house: 11, ride: "🚙", sky: "🛰️" },
  { name: t("Robot Age"), emoji: "🦾", pop: 195, ground: "#b8c0ff", wall: "#7b8cde", mark: "🤖", house: 12, ride: "🛸", sky: "🚁" },
  { name: t("AI Empire"), emoji: "🤖", pop: 230, ground: "#3d405b", wall: "#00dcff", mark: "🧠", house: 12, ride: "🛸", sky: "🛸", tree: "💠" },
];
export const LAST = ERAS.length - 1;
// With a city, the enemy waves match your age: they repeat until you reach the next age,
// and in the AI Empire they never stop coming (the King Tank too).
export const AGE_WAVES: readonly (readonly number[])[] = [[0], [0, 1], [1], [2], [2, 3], [3], [3, 4], [4], [4, 5], [5], [5, 6],
  [6], [6, 7], [7], [7, 8], [8], [8, 9], [9, 10], [10], [10, 11]];
// The age you need before the lab can find each weapon (same order as the battle's weapons).
export const WEAPON_ERA: readonly number[] = [0, 0, 2, 8, 9, 9, 11, 12, 13, 14, 15, 18];

export const RES: readonly Resource[] = [
  { id: "food", emoji: "🍞", name: t("Food") },
  { id: "bricks", emoji: "🧱", name: t("Bricks") },
  { id: "iron", emoji: "🔩", name: t("Iron") },
  { id: "gold", emoji: "🪙", name: t("Gold") },
  { id: "ideas", emoji: "💡", name: t("Ideas") },
];
export const ICON = Object.fromEntries(RES.map((r) => [r.id, r.emoji])) as Readonly<Record<ResId, string>>;

// rate = what one worker makes each second in the Stone Age (better tools in every new age).
export const JOBS: readonly Job[] = [
  { id: "farmer", emoji: "🌾", name: t("Farmer"), makes: "food", rate: 0.6, color: "#6bcb77" },
  { id: "builder", emoji: "👷", name: t("Brick maker"), makes: "bricks", rate: 0.3, color: "#e76f51" },
  { id: "miner", emoji: "⛏️", name: t("Miner"), makes: "iron", rate: 0.25, color: "#6c757d" },
  { id: "trader", emoji: "🛒", name: t("Trader"), makes: "gold", rate: 0.3, color: "#ffd93d" },
  { id: "herder", emoji: "🐄", name: t("Cow herder"), makes: "food", rate: 1, color: "#f4a261", era: 1 },
  { id: "scientist", emoji: "🧪", name: t("Scientist"), makes: "ideas", rate: 0.25, color: "#9b5de5", lab: true },
];
export const EAT = 0.12;        // food each person eats every second
export const NEWCOMER = 6;      // food for each new person
export const PER_LAB = 3;       // scientists in each lab
export const MAX_BUILD = { lab: 4, barracks: 4 } as const;
export const TOWER_SLOTS = 4;
export const TRAIN_EVERY = 10;  // seconds for a barracks to train a soldier

export const MW = 480, MH = 360; // the city map: the town, then the road of history at the bottom
export const GATE: Point = { x: 240, y: 266 };
export const ROAD = 343; // y of the road along the bottom
