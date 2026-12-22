// Helpers to make and find elements with their real types.

/** A new element with an optional class and text. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string | null, text?: string | null): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = text;
  return e;
}

/** The element with this id, checked to be of the expected kind. */
export function byId<T extends HTMLElement = HTMLElement>(id: string, kind?: abstract new () => T): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} is missing from the page`);
  if (kind && !(e instanceof kind)) throw new Error(`#${id} is not a ${kind.name}`);
  return e as T;
}

/** The first element under root matching selector, checked to be of the expected kind. */
export function find<T extends Element = HTMLElement>(root: ParentNode, selector: string, kind?: abstract new () => T): T {
  const e = root.querySelector(selector);
  if (!e) throw new Error(`${selector} is missing`);
  if (kind && !(e instanceof kind)) throw new Error(`${selector} is not a ${kind.name}`);
  return e as T;
}

/** Every element under root matching selector, of the expected kind. */
export function findAll<T extends Element = HTMLElement>(root: ParentNode, selector: string, kind: abstract new () => T): T[] {
  return Array.from(root.querySelectorAll(selector)).filter((e): e is T => e instanceof kind);
}

/** A tap on this button (or card) must not reach the battle behind it. */
export function keepTap(target: HTMLElement): void {
  target.addEventListener("pointerdown", (e) => { e.stopPropagation(); });
}

/** A button with a type, a class, a text and an optional aria-label. */
export function button(cls: string, text: string, label?: string): HTMLButtonElement {
  const b = el("button", cls, text);
  b.type = "button";
  if (label) b.setAttribute("aria-label", label);
  return b;
}

/** aria-pressed takes the strings "true" and "false". */
export function setPressed(target: Element, on: boolean): void {
  target.setAttribute("aria-pressed", String(on));
}

/** Escapes text for HTML. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
}

/**
 * Names are only letters A to Z and numbers, and PINs only numbers: anything else is dropped as it
 * is typed (or pasted), and a message says why. Accents lose their accent: "Léa" becomes "Lea".
 */
export function keepOnly(input: HTMLInputElement, clean: (value: string) => string, onDrop: () => void): void {
  input.addEventListener("input", () => {
    const tidy = clean(input.value);
    if (input.value === tidy) return;
    input.value = tidy;
    onDrop();
  });
}
export const cleanName = (v: string): string => v.normalize("NFD").replace(/[^A-Za-z0-9]/g, "").slice(0, 16);
export const cleanPin = (v: string): string => v.replace(/[^0-9]/g, "").slice(0, 6);

/** A form control by name, checked to be an <input>. */
export function inputOf(form: HTMLFormElement, name: string): HTMLInputElement {
  const e = form.elements.namedItem(name);
  if (!(e instanceof HTMLInputElement)) throw new Error(`The form has no input named ${name}`);
  return e;
}

/** The ways a press on an element ends (let go, cancelled, slid off or lost). */
export type PointerEnd = "pointerup" | "pointercancel" | "pointerleave" | "lostpointercapture";

/** Calls fn when a press on target ends, in any of these ways. */
export function onPointerEnd(target: HTMLElement, fn: (e: PointerEvent) => void, ends: readonly PointerEnd[] = ["pointerup", "pointercancel", "lostpointercapture"]): void {
  ends.forEach((ev) => { target.addEventListener(ev, fn); });
}

/** The key of a keyboard event, with letters in lower case (so Caps Lock and Shift don't matter). */
export function keyOf(e: KeyboardEvent): string {
  return e.key.length === 1 ? e.key.toLowerCase() : e.key;
}
