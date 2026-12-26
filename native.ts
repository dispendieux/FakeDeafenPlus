/*
 * FakeDeafenPlus, plugin Vencord
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { globalShortcut, type IpcMainInvokeEvent } from "electron";

let current: string | null = null;

export function unregisterShortcut(_?: IpcMainInvokeEvent) {
    if (current) globalShortcut.unregister(current);
    current = null;
}

/** Renvoie false si le raccourci est déjà pris par une autre application. */
export function registerShortcut(event: IpcMainInvokeEvent, accelerator: string): boolean {
    unregisterShortcut();
    if (!/^(Control\+)?(Alt\+)?(Shift\+)?([A-Z0-9]|F\d{1,2})$/.test(accelerator)) return false;

    const { sender } = event;
    try {
        const ok = globalShortcut.register(accelerator, () => {
            if (sender.isDestroyed()) return unregisterShortcut();
            sender.executeJavaScript("Vencord.Plugins.plugins.FakeDeafenPlus.onGlobalShortcut()").catch(() => { });
        });
        if (ok) current = accelerator;
        return ok;
    } catch {
        return false;
    }
}
