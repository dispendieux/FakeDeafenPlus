# FakeDeafenPlus

Plugin [Vencord](https://github.com/Vendicated/Vencord) : les autres te voient en sourdine, mais tu continues d'entendre.

> [!WARNING]
> Les clients modifiés sont contraires aux conditions d'utilisation de Discord : ton compte peut être sanctionné. Projet non affilié à Discord ni à Vencord.
> N'utilise pas ce plugin pour espionner des conversations. Il n'enregistre et ne transmet rien.

## Fonctions

- **Bouton** à gauche du micro, avec la durée d'activation (clic droit pour les options)
- **Raccourci global** `Ctrl+Shift+F9`, même en jeu
- **Commande** `/fakedeafen`
- **Règles** par serveur ou par salon vocal : toujours / jamais
- **Vérification** : alerte et arrêt si Discord n'a pas pris le fake en compte
- **Micro** vraiment coupé pendant le fake, puis rétabli (désactivable)
- **Arrêt automatique** en quittant le vocal ou après un délai
- **Apparence** au choix : casque et micro, casque seul, micro seul
- **Sons** locaux à l'activation et à l'arrêt

## Sommaire

- [Installation](#installation)
- [Utilisation](#utilisation)
- [Mise à jour et désinstallation](#mise-à-jour-et-désinstallation)
- [Dépannage](#dépannage)
- [Comment ça marche](#comment-ça-marche)

## Installation

L'installateur classique de Vencord (`VencordInstaller.exe`) n'accepte pas les plugins externes. Il faut compiler Vencord depuis les sources. Si tu as déjà Vencord, tes réglages, thèmes et plugins sont conservés.

Les commandes ci-dessous sont pour Windows, dans l'**Invite de commandes** (`cmd`) **sans** mode administrateur. Lance-les une par une. Sous macOS et Linux, seuls les chemins et l'installation des outils changent.

### 1. Installer les outils

```bat
winget install Git.Git
winget install OpenJS.NodeJS.LTS
```

Ferme puis rouvre `cmd`, et installe pnpm :

```bat
npm i -g pnpm
```

### 2. Télécharger Vencord

```bat
cd %USERPROFILE%\Documents
git clone https://github.com/Vendicated/Vencord.git
cd Vencord
pnpm install --frozen-lockfile
```

### 3. Ajouter le plugin

Toujours dans le dossier `Vencord` :

```bat
git clone https://github.com/dispendieux/FakeDeafenPlus.git src/userplugins/fakeDeafenPlus
```

Sans Git : **Code > Download ZIP**, puis place les fichiers pour obtenir exactement :

```
Vencord/
  src/
    userplugins/
      fakeDeafenPlus/
        index.tsx
        core.ts
        sounds.ts
        native.ts
```

`index.tsx` doit être directement dans `fakeDeafenPlus`, pas dans un sous-dossier.

### 4. Compiler et vérifier

```bat
pnpm build
findstr /M "FakeDeafenPlus" dist\renderer.js
```

La deuxième commande doit afficher `dist\renderer.js`. Si elle n'affiche rien, le plugin n'est pas au bon endroit.

### 5. Installer dans Discord

Quitte complètement Discord (icône près de l'horloge, clic droit, **Quitter**), puis :

```bat
pnpm inject
```

Tout se passe dans le terminal : choisis ta version de Discord (Stable, PTB ou Canary) avec les flèches, puis Entrée. `Success!` confirme l'installation.

### 6. Activer le plugin

1. Lance Discord, puis va dans **Paramètres > Vencord > Plugins**.
2. Active **FakeDeafenPlus**.
3. Redémarre Discord.

> [!IMPORTANT]
> Ne supprime pas et ne déplace pas le dossier `Vencord` : Discord s'en sert à chaque lancement.

## Utilisation

Rejoins un vocal, puis utilise au choix :

| Moyen | Détail |
|---|---|
| Bouton casque, à gauche du micro | Rouge = actif, avec la durée. Clic droit = options |
| `Ctrl+Shift+F9` | Fonctionne même quand Discord n'est pas au premier plan |
| `/fakedeafen` | Dans n'importe quel salon |

Refais la même action pour arrêter. Le vrai bouton casque de Discord, à droite du micro, ne doit pas être barré : c'est le signe que tu entends toujours.

### Règles par serveur ou salon

Clic droit sur un serveur ou un salon vocal > **Fake deafen** :

- **Toujours activer** : le fake démarre dès que tu rejoins, et s'arrête si tu passes dans un salon sans règle.
- **Ne jamais activer** : le fake est bloqué, et s'arrête si tu arrives avec.

La règle du salon passe avant celle du serveur.

### Réglages

| Réglage | Par défaut | Effet |
|---|---|---|
| `appearance` | Casque + micro | Ce que les autres voient |
| `cutMic` | Oui | Coupe vraiment ton micro, puis le rétablit. Le réactiver à la main arrête le fake |
| `offOnLeave` | Oui | Arrêt en quittant le vocal |
| `autoOffMinutes` | 0 | Arrêt après X minutes (0 = jamais) |
| `shortcut` | `ctrl+shift+f9` | Raccourci |
| `globalShortcut` | Oui | Raccourci actif partout, s'il contient `ctrl` ou `alt` |
| `showButton`, `showTimer` | Oui | Bouton et durée |
| `sounds`, `soundVolume` | Oui, 40 % | Sons que toi seul entends |
| `toasts` | Oui | Notifications que toi seul vois |

## Mise à jour et désinstallation

Mettre à jour, depuis le dossier `Vencord` :

```bat
git pull
git -C src/userplugins/fakeDeafenPlus pull
pnpm install --frozen-lockfile
pnpm build
```

Quitte ensuite complètement Discord et relance-le : recharger la fenêtre ne suffit pas pour le raccourci global.

- **Retirer le plugin** : supprime `src/userplugins/fakeDeafenPlus`, puis relance `pnpm build`.
- **Retirer Vencord** : quitte Discord, puis lance `pnpm uninject`.

## Dépannage

| Problème | Solution |
|---|---|
| Le plugin n'est pas dans la liste | Refais la vérification de l'étape 4. Ferme ensuite Discord de force : `taskkill /F /IM Discord.exe` (ou `DiscordCanary.exe`) |
| « Fake deafen inefficace » | Discord a changé son code et le patch ne s'applique plus. Ouvre une issue avec les lignes `FakeDeafenPlus` de la console (`Ctrl+Shift+I`) |
| « Raccourci déjà pris » | Une autre application l'utilise. Choisis-en un autre dans les réglages |
| Le bouton manque | Vérifie `showButton` et que tu as redémarré Discord. Le raccourci et la commande fonctionnent sans lui |
| Vencord a disparu après une mise à jour de Discord | Quitte Discord et relance `pnpm inject` |

## Comment ça marche

### Le principe

Quand ton état vocal change, Discord fait deux choses **séparées** :

1. il coupe ou non le son **chez toi** ;
2. il envoie au serveur un message avec `self_mute` et `self_deaf`, que les autres voient sous forme d'icônes.

Le plugin ne modifie que le message. Le son n'est jamais coupé chez toi, donc tu entends toujours.

```mermaid
flowchart LR
    A[Bouton, raccourci, commande ou règle] --> B["setActive()"]
    B --> C["syncNow() renvoie l'état réel"]
    C --> D["Le patch appelle spoof()"]
    D --> E[Serveur Discord]
    E --> F[Les autres te voient en sourdine]
    E --> G["scheduleVerify() contrôle l'état retenu"]
    G -->|Échec| H[Alerte et arrêt du fake]
```

### Les fichiers

| Fichier | Rôle |
|---|---|
| `index.tsx` | Réglages, patchs, interface, événements |
| `core.ts` | Décisions pures, sans dépendance à Discord. Le meilleur point d'entrée pour lire le code |
| `sounds.ts` | Sons générés avec Web Audio |
| `native.ts` | Raccourci global, dans le processus principal d'Electron |

### 1. Les patchs

Vencord réécrit le code de Discord au chargement : `find` repère le module, `match` l'endroit exact, `replace` le nouveau code. Le patch principal transforme la construction du message :

```js
// Avant
self_mute: i, self_deaf: r
// Après
self_mute: $self.spoof(i, "mute"), self_deaf: $self.spoof(r, "deaf")
```

Il ajoute aussi `remember()`, qui mémorise le dernier état envoyé. Un second patch insère le bouton. Ils sont indépendants : si celui du bouton casse, le reste marche encore.

### 2. `spoof()`

```ts
return real || (active && (appearance === "both" || appearance === field));
```

La valeur est vraie si tu es réellement coupé, ou si le fake est actif pour ce champ. Un vrai mute n'est jamais masqué.

### 3. `setActive()`

Tout passe par cette fonction. À l'activation, elle vérifie les règles, coupe le micro, lance l'éventuel arrêt automatique, puis programme l'envoi et la vérification. À l'arrêt, elle ne rétablit le micro que si c'est elle qui l'avait coupé.

### 4. Envoi et vérification

`scheduleSync()` attend 150 ms avant d'envoyer, pour regrouper les clics rapides en un seul message. Après 2,5 s, `scheduleVerify()` lit l'état que le **serveur** a retenu. S'il ne te montre pas en sourdine, le fake s'arrête et tu es prévenu.

### 5. Les événements

- `AUDIO_TOGGLE_SELF_MUTE` : si tu réactives ton micro à la main, le fake s'arrête.
- `VOICE_CHANNEL_SELECT` : applique la règle du salon rejoint, ou arrête le fake quand tu quittes.

Dans un salon « toujours », le tout premier message est déjà modifié : tu n'apparais pas en normal, même un instant.

### 6. Le raccourci global

Seul le processus principal d'Electron peut capter une touche quand Discord n'est pas au premier plan : `native.ts` enregistre le raccourci, puis appelle `onGlobalShortcut()` dans l'interface. `toAccelerator()` écarte les combinaisons gênantes, comme `ctrl+alt+lettre`, qui équivaut à AltGr et bloquerait `@` ou `#` sur un clavier français.

### 7. Démarrage et arrêt

L'état actif n'est jamais sauvegardé : après un redémarrage, seule une règle « toujours » peut réactiver le fake. Désactiver le plugin renvoie immédiatement ton état réel.

## Licence

[GPL-3.0-or-later](LICENSE)
