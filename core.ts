/*
 * FakeDeafenPlus, plugin Vencord
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Logique pure, sans dépendance à Discord : testable hors du client.

export type Appearance = "both" | "deaf" | "mute";

export interface Shortcut {
    ctrl: boolean;
    shift: boolean;
    alt: boolean;
    key: string;
}

/** Valeur envoyée au serveur. Un vrai mute/deafen n'est jamais masqué. */
export function spoof(real: boolean, field: "mute" | "deaf", active: boolean, appearance: Appearance) {
    return real || (active && (appearance === "both" || appearance === field));
}

/**
 * "ctrl+shift+f9" -> Shortcut. Renvoie null si le raccourci est vide ou dangereux :
 * une touche seule (hors F1-F24) se déclencherait en écrivant un message.
 */
export function parseShortcut(raw: string): Shortcut | null {
    const parts = raw.toLowerCase().split("+").map(p => p.trim());
    const key = parts.pop();
    if (!key || parts.some(p => !["ctrl", "shift", "alt"].includes(p))) return null;
    if (["ctrl", "shift", "alt"].includes(key)) return null;

    const isFunctionKey = /^f([1-9]|1\d|2[0-4])$/.test(key);
    if (!isFunctionKey && !parts.includes("ctrl") && !parts.includes("alt")) return null;

    return { ctrl: parts.includes("ctrl"), shift: parts.includes("shift"), alt: parts.includes("alt"), key };
}

export function matchesShortcut(e: Pick<KeyboardEvent, "ctrlKey" | "metaKey" | "shiftKey" | "altKey" | "key">, s: Shortcut) {
    return (e.ctrlKey || e.metaKey) === s.ctrl
        && e.shiftKey === s.shift
        && e.altKey === s.alt
        && e.key.toLowerCase() === s.key;
}

/**
 * Format Electron pour un raccourci global, ou null s'il gênerait les autres applications :
 * touche seule, ou ctrl+alt+lettre (= AltGr, donc @ # { sur un clavier français).
 */
export function toAccelerator(s: Shortcut): string | null {
    const isFunctionKey = /^f\d{1,2}$/.test(s.key);
    if (!isFunctionKey && !/^[a-z0-9]$/.test(s.key)) return null;
    if (!s.ctrl && !s.alt) return null;
    if (s.ctrl && s.alt && !isFunctionKey) return null;
    return [s.ctrl && "Control", s.alt && "Alt", s.shift && "Shift", s.key.toUpperCase()].filter(Boolean).join("+");
}

export type Rule = "always" | "never";
export type Rules = Record<string, Rule>;

/** La règle du salon passe avant celle du serveur. */
export function resolveRule(rules: Rules, channelId?: string | null, guildId?: string | null): Rule | undefined {
    if (!channelId) return undefined;
    return rules[channelId] ?? (guildId ? rules[guildId] : undefined);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** 65 -> "1:05", 3725 -> "1:02:05" */
export function formatDuration(seconds: number) {
    const h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60, s = Math.floor(seconds) % 60;
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Version courte pour la pastille du bouton : "45s", "12m", "1h05" */
export function formatBadge(seconds: number) {
    if (seconds < 60) return `${Math.floor(seconds)}s`;
    const m = Math.floor(seconds / 60);
    return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${pad(m % 60)}`;
}
