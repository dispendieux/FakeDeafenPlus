/*
 * FakeDeafenPlus, plugin Vencord
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ApplicationCommandInputType, sendBotMessage } from "@api/Commands";
import type { NavContextMenuPatchCallback } from "@api/ContextMenu";
import { definePluginSettings } from "@api/Settings";
import ErrorBoundary from "@components/ErrorBoundary";
import { Logger } from "@utils/Logger";
import definePlugin, { OptionType, type PluginNative } from "@utils/types";
import type { Channel, Guild } from "@vencord/discord-types";
import { findByPropsLazy, findComponentByCodeLazy, findStoreLazy } from "@webpack";
import { ChannelStore, MediaEngineStore, Menu, Popout, SelectedChannelStore, showToast, useEffect, useRef, UserStore, useState, VoiceStateStore } from "@webpack/common";

import { type Appearance, formatBadge, formatDuration, matchesShortcut, parseShortcut, resolveRule, type Rule, type Rules, spoof, toAccelerator } from "./core";
import { playSound } from "./sounds";

interface GatewayVoiceState {
    guildId?: string | null;
    channelId?: string | null;
    selfMute?: boolean;
    selfDeaf?: boolean;
    [key: string]: unknown;
}

const logger = new Logger("FakeDeafenPlus");
// Absent dans la version navigateur : le raccourci reste alors local.
const Native = VencordNative.pluginHelpers?.FakeDeafenPlus as PluginNative<typeof import("./native")> | undefined;
const GatewayConnectionStore = findStoreLazy("GatewayConnectionStore");
const VoiceActions = findByPropsLazy("toggleSelfMute", "toggleSelfDeaf");
const PanelButton = findComponentByCodeLazy(".GREEN,positionKeyStemOverride:");

const settings = definePluginSettings({
    appearance: {
        type: OptionType.SELECT,
        description: "Ce que les autres voient quand le fake est actif",
        options: [
            { label: "Casque + micro coupés (comme un vrai deafen)", value: "both", default: true },
            { label: "Casque coupé seulement", value: "deaf" },
            { label: "Micro coupé seulement", value: "mute" }
        ],
        onChange: () => active && scheduleSync()
    },
    cutMic: {
        type: OptionType.BOOLEAN,
        description: "Couper vraiment ton micro pendant le fake, puis le rétablir. Le réactiver à la main arrête le fake",
        default: true
    },
    offOnLeave: {
        type: OptionType.BOOLEAN,
        description: "Arrêter le fake quand tu quittes le vocal",
        default: true
    },
    autoOffMinutes: {
        type: OptionType.NUMBER,
        description: "Arrêt automatique après X minutes (0 = jamais)",
        default: 0,
        isValid: (v: number) => v >= 0 && v <= 1440 || "Entre 0 et 1440"
    },
    shortcut: {
        type: OptionType.STRING,
        description: "Raccourci. Ex. : ctrl+shift+f9, alt+k. Vide = aucun",
        default: "ctrl+shift+f9",
        isValid: (v: string) => !v.trim() || parseShortcut(v) != null || "Raccourci invalide (il faut ctrl, alt ou une touche F1-F24)",
        onChange: () => scheduleShortcutUpdate()
    },
    globalShortcut: {
        type: OptionType.BOOLEAN,
        description: "Raccourci actif partout, même en jeu (il faut ctrl ou alt dans le raccourci)",
        default: true,
        onChange: () => scheduleShortcutUpdate()
    },
    showButton: {
        type: OptionType.BOOLEAN,
        description: "Afficher le bouton à côté du micro et du casque (clic droit = options)",
        default: true
    },
    showTimer: {
        type: OptionType.BOOLEAN,
        description: "Afficher sur le bouton depuis combien de temps le fake est actif",
        default: true
    },
    sounds: {
        type: OptionType.BOOLEAN,
        description: "Petit son à l'activation et à l'arrêt (toi seul l'entends)",
        default: true
    },
    soundVolume: {
        type: OptionType.SLIDER,
        description: "Volume des sons",
        markers: [0, 25, 50, 75, 100],
        default: 40,
        stickToMarkers: false
    },
    rules: {
        type: OptionType.CUSTOM,
        default: {} as Rules
    },
    toasts: {
        type: OptionType.BOOLEAN,
        description: "Afficher une notification à chaque changement (visible par toi seul)",
        default: true
    }
});

// Volontairement non persistant : Discord redémarre toujours avec ton état réel.
let active = false;
let activeSince = 0;
let startedByRule = false;
/** Vrai pour le tout premier paquet envoyé en rejoignant un salon "toujours" : évite d'apparaître normal un instant. */
let joiningWithRule = false;
let blockedByRule = false;
let currentChannel: string | null = null;
let globalShortcutOn = false;
let shortcutTimer: ReturnType<typeof setTimeout> | undefined;
let lastShortcut = 0;
let mutedByUs = false;
let lastState: GatewayVoiceState | null = null;
let syncTimer: ReturnType<typeof setTimeout> | undefined;
let verifyTimer: ReturnType<typeof setTimeout> | undefined;
let offTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function useActive() {
    const [value, setValue] = useState(active);
    useEffect(() => {
        const update = () => setValue(active);
        listeners.add(update);
        update();
        return () => void listeners.delete(update);
    }, []);
    return value;
}

const play = (kind: "on" | "off" | "error") => {
    if (settings.store.sounds) playSound(kind, settings.store.soundVolume / 100);
};

const ruleFor = (channelId?: string | null) =>
    resolveRule(settings.store.rules, channelId, channelId ? ChannelStore.getChannel(channelId)?.guild_id : null);

const inVoice = () => SelectedChannelStore.getVoiceChannelId() != null;

/** Renvoie l'état vocal réel au gateway ; le patch y applique (ou non) le fake. */
function syncNow() {
    clearTimeout(syncTimer);
    if (!lastState?.channelId || lastState.channelId !== SelectedChannelStore.getVoiceChannelId()) return;

    const socket = GatewayConnectionStore.getSocket?.();
    if (typeof socket?.voiceStateUpdate !== "function") {
        logger.error("voiceStateUpdate introuvable sur le socket");
        return;
    }

    socket.voiceStateUpdate({
        ...lastState,
        selfMute: MediaEngineStore.isSelfMute(),
        selfDeaf: MediaEngineStore.isSelfDeaf()
    });
}

/** Regroupe les changements rapprochés pour ne pas spammer le gateway. */
function scheduleSync() {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(syncNow, 150);
}

/** Contrôle ce que le serveur a réellement retenu, donc ce que voient les autres. */
function scheduleVerify() {
    clearTimeout(verifyTimer);
    verifyTimer = setTimeout(() => {
        if (!active || !inVoice()) return;

        const seen = VoiceStateStore.getVoiceStateForUser(UserStore.getCurrentUser().id);
        const ok = settings.store.appearance === "mute" ? seen?.selfMute : seen?.selfDeaf;
        if (ok) return;

        logger.error("Le serveur n'a pas pris en compte le fake", { seen, patchVu: lastState != null });
        setActive(false, true, false);
        play("error");
        showToast({ text: "Fake deafen inefficace : les autres te voient normalement. Le plugin est à mettre à jour.", variant: "critical" });
    }, 2500);
}

function setActive(next: boolean, silent = false, withSound = true) {
    if (next === active) return;
    if (next && ruleFor(SelectedChannelStore.getVoiceChannelId()) === "never") {
        play("error");
        showToast({ text: "Fake deafen bloqué ici par ta règle « jamais »", variant: "critical" });
        return;
    }

    active = next;
    activeSince = next ? Date.now() : 0;
    startedByRule = false;
    clearTimeout(offTimer);
    clearTimeout(verifyTimer);

    if (next) {
        if (settings.store.cutMic && !MediaEngineStore.isSelfMute()) {
            mutedByUs = true;
            VoiceActions.toggleSelfMute();
        }
        const minutes = settings.store.autoOffMinutes;
        if (minutes > 0) offTimer = setTimeout(() => setActive(false), minutes * 60_000);
        scheduleVerify();
    } else {
        // Si tu t'es vraiment mis en sourdine entre-temps, on n'y touche pas.
        if (mutedByUs && MediaEngineStore.isSelfMute() && !MediaEngineStore.isSelfDeaf())
            VoiceActions.toggleSelfMute();
        mutedByUs = false;
    }

    scheduleSync();
    listeners.forEach(l => l());

    if (withSound) play(next ? "on" : "off");
    if (!silent && settings.store.toasts) {
        showToast({ text: next ? "Fake deafen activé, tu entends toujours" : "Fake deafen désactivé", variant: "success" });
    }
}

const toggle = () => setActive(!active);

/** Applique la règle du salon rejoint, ou celle qui vient d'être modifiée. */
function applyRule(channelId: string) {
    const rule = ruleFor(channelId);
    if (rule === "always" && !active) {
        setActive(true);
        startedByRule = active;
    } else if (rule === "never" || (!rule && startedByRule)) {
        setActive(false);
    }
}

function setRule(id: string, rule: Rule | undefined) {
    const rules: Rules = { ...settings.store.rules };
    if (rule) rules[id] = rule;
    else delete rules[id];
    settings.store.rules = rules;

    const channelId = SelectedChannelStore.getVoiceChannelId();
    if (channelId && (id === channelId || id === ChannelStore.getChannel(channelId)?.guild_id)) applyRule(channelId);
}

async function updateGlobalShortcut() {
    globalShortcutOn = false;
    if (!Native) return;

    const shortcut = parseShortcut(settings.store.shortcut);
    const accelerator = settings.store.globalShortcut && shortcut ? toAccelerator(shortcut) : null;
    if (!accelerator) return void await Native.unregisterShortcut();

    globalShortcutOn = await Native.registerShortcut(accelerator);
    if (!globalShortcutOn) {
        showToast({ text: `Raccourci ${settings.store.shortcut} déjà pris par une autre application : il ne marchera que dans Discord.`, variant: "critical" });
    }
}

function scheduleShortcutUpdate() {
    clearTimeout(shortcutTimer);
    shortcutTimer = setTimeout(() => updateGlobalShortcut().catch(e => logger.error("Raccourci global", e)), 600);
}

/** Maintenir la touche enfoncée répète l'événement : on l'ignore. */
function onShortcut() {
    const now = Date.now();
    const repeated = now - lastShortcut < 400;
    lastShortcut = now;
    if (!repeated) toggle();
}

function onKeyDown(e: KeyboardEvent) {
    if (e.repeat || globalShortcutOn) return;
    const shortcut = parseShortcut(settings.store.shortcut);
    if (!shortcut || !matchesShortcut(e, shortcut)) return;
    e.preventDefault();
    e.stopPropagation();
    onShortcut();
}

function Icon() {
    const on = useActive();
    return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round">
            <path stroke={on ? "var(--status-danger)" : "currentColor"} d="M4 15v-3a8 8 0 0 1 16 0v3" />
            <rect fill={on ? "var(--status-danger)" : "currentColor"} x="2.5" y="13.5" width="5" height="7.5" rx="2" />
            <rect fill={on ? "var(--status-danger)" : "currentColor"} x="16.5" y="13.5" width="5" height="7.5" rx="2" />
            <path stroke={on ? "var(--status-danger)" : "currentColor"} d="M10 14.5v2M12 12.5v6M14 14.5v2" strokeWidth="1.5" />
        </svg>
    );
}

function useElapsed(on: boolean) {
    const [, tick] = useState(0);
    useEffect(() => {
        if (!on) return;
        const id = setInterval(() => tick(n => n + 1), 1000);
        return () => clearInterval(id);
    }, [on]);
    return on ? Math.max(0, (Date.now() - activeSince) / 1000) : 0;
}

function ruleItems(id: string, rules: Rules) {
    const item = (rule: Rule | undefined, label: string) => (
        <Menu.MenuRadioItem
            id={`vc-fdp-rule-${rule ?? "none"}`}
            group="vc-fdp-rule"
            label={label}
            checked={rules[id] === rule}
            action={() => setRule(id, rule)}
        />
    );
    return [item(undefined, "Aucune règle"), item("always", "Toujours activer"), item("never", "Ne jamais activer")];
}

const guildMenuPatch: NavContextMenuPatchCallback = (children, { guild }: { guild?: Guild; }) => {
    if (!guild) return;
    const { rules } = settings.use(["rules"]);
    children.push(
        <Menu.MenuGroup>
            <Menu.MenuItem id="vc-fdp-guild" label="Fake deafen (serveur)">{ruleItems(guild.id, rules)}</Menu.MenuItem>
        </Menu.MenuGroup>
    );
};

const channelMenuPatch: NavContextMenuPatchCallback = (children, { channel }: { channel?: Channel; }) => {
    const { rules } = settings.use(["rules"]);
    if (!channel?.isGuildVocal?.()) return;
    children.push(
        <Menu.MenuGroup>
            <Menu.MenuItem id="vc-fdp-channel" label="Fake deafen (salon)">{ruleItems(channel.id, rules)}</Menu.MenuItem>
        </Menu.MenuGroup>
    );
};

function OptionsMenu({ onClose }: { onClose(): void; }) {
    const { appearance, cutMic, offOnLeave } = settings.use(["appearance", "cutMic", "offOnLeave"]);

    const radio = (value: Appearance, label: string) => (
        <Menu.MenuRadioItem
            id={`vc-fdp-${value}`}
            group="vc-fdp-appearance"
            label={label}
            checked={appearance === value}
            action={() => {
                settings.store.appearance = value;
                if (active) {
                    scheduleSync();
                    scheduleVerify();
                }
            }}
        />
    );

    return (
        <Menu.Menu navId="vc-fdp-menu" onClose={onClose}>
            <Menu.MenuGroup label="Les autres voient">
                {radio("both", "Casque + micro coupés")}
                {radio("deaf", "Casque coupé")}
                {radio("mute", "Micro coupé")}
            </Menu.MenuGroup>
            <Menu.MenuGroup>
                <Menu.MenuCheckboxItem
                    id="vc-fdp-cutmic"
                    label="Couper vraiment le micro"
                    checked={cutMic}
                    action={() => settings.store.cutMic = !cutMic}
                />
                <Menu.MenuCheckboxItem
                    id="vc-fdp-leave"
                    label="Arrêter en quittant le vocal"
                    checked={offOnLeave}
                    action={() => settings.store.offOnLeave = !offOnLeave}
                />
            </Menu.MenuGroup>
        </Menu.Menu>
    );
}

function FakeDeafenButton(props: { nameplate?: any; }) {
    const { showButton, showTimer } = settings.use(["showButton", "showTimer"]);
    const on = useActive();
    const elapsed = useElapsed(on);
    const ref = useRef<HTMLButtonElement | null>(null);

    if (!showButton) return null;

    const button = (
        <Popout
            position="top"
            align="left"
            targetElementRef={ref}
            renderPopout={({ closePopout }) => <OptionsMenu onClose={closePopout} />}
        >
            {popoutProps => (
                <PanelButton
                    ref={ref}
                    tooltipText={on ? `Arrêter le fake deafen (${formatDuration(elapsed)})` : "Fake deafen"}
                    icon={Icon}
                    role="switch"
                    ariaChecked={on}
                    redGlow={on}
                    plated={props?.nameplate != null}
                    onClick={toggle}
                    onContextMenu={popoutProps.onClick}
                />
            )}
        </Popout>
    );

    return (
        <div style={{ position: "relative", display: "flex" }}>
            {button}
            {on && showTimer && (
                <span
                    aria-hidden
                    style={{
                        position: "absolute",
                        top: -5,
                        left: "50%",
                        transform: "translateX(-50%)",
                        padding: "0 4px",
                        borderRadius: 6,
                        background: "var(--status-danger)",
                        color: "#fff",
                        fontSize: 9,
                        fontWeight: 700,
                        lineHeight: "12px",
                        whiteSpace: "nowrap",
                        pointerEvents: "none"
                    }}
                >
                    {formatBadge(elapsed)}
                </span>
            )}
        </div>
    );
}

export default definePlugin({
    name: "FakeDeafenPlus",
    description: "Apparaître en sourdine pour les autres tout en continuant d'entendre. Bouton, raccourci et commande /fakedeafen",
    authors: [{ name: "Yusei", id: 0n }],
    settings,

    patches: [
        {
            // Classe du socket gateway : construction du paquet VOICE_STATE_UPDATE
            find: "}voiceStateUpdate(",
            group: true,
            replacement: [
                {
                    match: /voiceStateUpdate\((\i)\)\{/,
                    replace: "$&$self.remember($1);"
                },
                {
                    match: /self_mute:(\i),self_deaf:(\i)/,
                    replace: "self_mute:$self.spoof($1,\"mute\"),self_deaf:$self.spoof($2,\"deaf\")"
                }
            ]
        },
        {
            // Panneau du compte, à côté des boutons micro/casque
            find: "#{intl::USER_PROFILE_ACCOUNT_POPOUT_BUTTON_A11Y_LABEL}",
            replacement: {
                match: /\(0,\i\.jsxs?\)\(\i,\{accountContainerRef/,
                replace: "$self.FakeDeafenButton(arguments[0]),$&"
            }
        }
    ],

    contextMenus: {
        "guild-context": guildMenuPatch,
        "channel-context": channelMenuPatch
    },

    commands: [
        {
            name: "fakedeafen",
            description: "Activer ou arrêter le fake deafen",
            inputType: ApplicationCommandInputType.BUILT_IN,
            execute: (_, ctx) => {
                setActive(!active, true);
                const status = active ? "🔴 Fake deafen activé, tu entends toujours." : "⚪ Fake deafen désactivé.";
                sendBotMessage(ctx.channel.id, {
                    content: status + (active && !inVoice() ? "\n-# Il s'appliquera quand tu rejoindras un vocal." : "")
                });
            }
        }
    ],

    toolboxActions: {
        "Activer/arrêter le fake deafen": toggle
    },

    flux: {
        AUDIO_TOGGLE_SELF_MUTE() {
            // Après la mise à jour du store : micro réactivé à la main = tu veux parler.
            setTimeout(() => {
                if (active && mutedByUs && !MediaEngineStore.isSelfMute()) setActive(false);
            }, 0);
        },
        VOICE_CHANNEL_SELECT({ channelId }: { channelId: string | null; }) {
            const changed = channelId !== currentChannel;
            currentChannel = channelId;
            if (!changed) return;

            if (channelId == null) {
                if (settings.store.offOnLeave || startedByRule) setActive(false);
                return;
            }
            applyRule(channelId);
            if (active) scheduleVerify();
        }
    },

    remember(state: GatewayVoiceState) {
        const isJoin = state.channelId != null && state.channelId !== lastState?.channelId;
        const rule = ruleFor(state.channelId);
        joiningWithRule = isJoin && rule === "always";
        blockedByRule = rule === "never";
        lastState = { ...state };
    },

    spoof: (real: boolean, field: "mute" | "deaf") =>
        spoof(real, field, !blockedByRule && (active || joiningWithRule), settings.store.appearance as Appearance),

    onGlobalShortcut: onShortcut,

    FakeDeafenButton: ErrorBoundary.wrap(FakeDeafenButton, { noop: true }),

    start() {
        document.addEventListener("keydown", onKeyDown, true);
        scheduleShortcutUpdate();
        currentChannel = SelectedChannelStore.getVoiceChannelId() ?? null;
        if (currentChannel) applyRule(currentChannel);
    },

    stop() {
        document.removeEventListener("keydown", onKeyDown, true);
        clearTimeout(shortcutTimer);
        globalShortcutOn = false;
        Native?.unregisterShortcut();
        setActive(false, true, false);
        clearTimeout(verifyTimer);
        syncNow();
    }
});
