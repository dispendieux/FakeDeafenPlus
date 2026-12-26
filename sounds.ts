/*
 * FakeDeafenPlus, plugin Vencord
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Sons générés sur place : joués sur ta sortie audio, jamais envoyés dans le vocal.

const NOTES = {
    on: [523, 784],
    off: [784, 523],
    error: [220, 220, 220]
};

let ctx: AudioContext | undefined;

export function playSound(kind: keyof typeof NOTES, volume: number) {
    if (volume <= 0) return;
    ctx ??= new AudioContext();
    ctx.resume().catch(() => { });

    // Léger décalage pour ne pas couvrir le son de coupure du micro de Discord
    const start = ctx.currentTime + 0.25;
    NOTES[kind].forEach((frequency, i) => {
        const osc = ctx!.createOscillator();
        const gain = ctx!.createGain();
        const t = start + i * 0.11;
        osc.type = "sine";
        osc.frequency.value = frequency;
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(volume * 0.3, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
        osc.connect(gain).connect(ctx!.destination);
        osc.start(t);
        osc.stop(t + 0.11);
    });
}
