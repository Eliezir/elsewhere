# Android app

Early version. It shows what the PC is doing (free disk, memory, coding agents, running projects, what it will do when idle) and can put it to sleep, restart it, shut it down, cancel an idle shutdown or wake it through a home helper or Alexa. It also switches the PC's lights, frees disk space in WSL and sets what the PC does when idle.

- **Shutting down or restarting:** the phone counts down the 30 seconds Windows gives, in the app, the notification and the widget. **Keep it on** stops it until then. After that it follows the PC until it stops answering, then says it's off, or that it didn't shut down. **Keep it on** needs an up to date phone server on the PC.
- **Agents that wait for you** come first in the app, with their question. A tap opens the chat, which is where you answer. An approval says what kind of thing it's for, not the command.
- **Agent chats:** tap an agent to open its chat in T3 Code. With more than one chat in a folder, you pick from a list, and one that waits for your answer comes first. T3 Code's app opens them when it's on the phone, or else its website. Agents that run in a terminal have no link.
- **Tailscale:** when it's off, opening Elsewhere turns it on. **Turn Tailscale on by itself** in Settings stops that, and then **Turn it on** does it. If Tailscale refuses, for example because it's logged out, you can open it from there. The notification, the widget and the quick settings do it without opening Elsewhere, and a notification tells you if it didn't work. Settings opens Tailscale too.
- **Notification:** a full card that stays in the drawer while the PC is on and you're out. It says how many agents are working, shows their projects' icons (never names), and has **Sleep** and **Shut down**. A tap answers at once, and the card shows a moving bar until the PC is gone. After sleep it offers **Wake**, after a shutdown **Turn on**. Change when it shows in the app's settings.
- **Lights:** loads the **Lights off** or **Lights on** profile you chose in Elsewhere on Windows. See [PC lighting](OPENRGB.md#from-the-android-app).
- **Free up space:** finds package caches and rebuildable project files in WSL, and clears the ones you tick. It can't delete whole projects. See [Cleanup](CLEANUP.md#from-the-android-app).
- **When it's idle:** stay on, sleep or shut down after 15 minutes to 2 hours with WSL idle. It replaces what the Mac app set. Sleep comes back by itself after the PC restarts, shut down doesn't.
- **Shut down when finished:** for going to bed while agents still work. Tap **Shut down when finished** at the top of the app, its button in the widget, or **Shut down → When finished** in the notification. The PC turns off one time, after 10 minutes in a row with:
  - no agent writing, no T3 Code chat running and none waiting for a background command (a command left running counts for two hours after its chat went quiet, because a dev server never ends);
  - no build or test, and WSL quiet.

  A chat that waits for your answer doesn't keep the PC on. Windows warns for a minute first, and work that starts in that minute calls it off. The app says what it's waiting for, and the same button takes it back. If the PC sleeps or restarts before that, it's off again. It doesn't notice games, videos or downloads in Windows.
- **Widget:** one widget for every size. Small, it shows the state and one button. Large, it adds free disk and the agents at work. Its buttons sleep and wake the PC directly; shutting down always asks in the app.
- **Only what you use:** after pairing, choose which cards the first screen shows: lights, **Shut down when finished**, disk and memory, **Free up space**, **When it's idle**, agents, and running projects. Sleep, restart, shut down and wake always stay, and a shutdown you already set shows even when its card is off. A short tour then points at the main parts of the screen. Settings has the same switches, and **Tutorial** shows it all again. Hidden lights also leave the notification and the widget. The notification still counts working agents, because shutting down cuts them off.
- **Theme:** the themes of the desktop app, with the same [Weather](../README.md#choose-a-theme). The cabin's light is on while the PC is, goes out when it sleeps or is off, and slowly comes back while it wakes. Mist means the PC isn't answering. **Clear** is a plain soft colour on the phone. In versions installed before this theme, **System** always means light until you install a newer version. The notification, the widget and the quick settings tile keep their own look.
- **New versions:** most changes arrive by themselves. When one needs an install, a card on the first screen downloads it. With the app closed, a quiet notification says it once. Close the card and both stay away until the next version; Settings still has the download.
- **Quick settings:** a tile that says what the PC is doing. One tap sleeps or wakes it, or turns Tailscale on. If the PC is busy, the question comes as a notification. A locked phone asks to be unlocked first. Add it from **Settings → Add to the quick settings**.

## Install it

1. On the phone, download [the APK](https://github.com/Eliezir/elsewhere/releases/download/v0.8.0/Elsewhere-Android-0.7.0.apk) and open it. Android asks you to allow installs from your browser, and may say the app was made for an older version of Android. [That's on purpose](#the-notification-card).
2. Turn on Tailscale on the phone, on the same network as the PC.
3. [Turn the Android app on](#turn-it-on) in Elsewhere on the Mac or on Windows, and scan the pairing code.

It needs a 64-bit ARM phone, which is nearly every phone from the last years. New screens and fixes [arrive by themselves](#send-an-update). A copy you built yourself has another signature, so uninstall it first and pair again.

## How it works

- `apps/mobile` is an Expo (React Native) app.
- `apps/daemon` is a small server that runs in WSL. It runs the same scripts the Mac app runs over SSH.
- `packages/shared/src/phone.ts` is the contract between the two.

The server listens only on the PC's Tailscale address, port 47615. The phone needs Tailscale turned on. Traffic is plain HTTP inside Tailscale's encrypted connection, and the app refuses addresses outside Tailscale's range. Mobile carriers use the same range, so with Tailscale turned off a request, with its secret, can go to the carrier's network instead. The secret is useless without access to your Tailscale network.

Every request needs the secret from the pairing code. **Anyone with the code can control the PC's power**, so don't share pictures of it. They can also clear caches and rebuildable project files, but never your code. The server sends project names, icons, the titles of your T3 Code chats and their open questions, but nothing else from inside them.

### How fresh it is

With the app closed, Android lets it check about every 15 minutes, and less often when the phone saves battery. The widget shows the time of its last check. Android 14 and newer let you swipe the notification away; the next check puts it back while the PC is on. That the PC is off or asleep is said once: swiped away, it stays away until the PC was on again. The same goes for **Tailscale is off**.

### The notification card

Android 12 and newer put their own frame around custom notifications, except for apps made for Android 11 or older. So `plugins/older-android.js` marks the app as made for Android 11 (API 30). The cost: Android may warn when you install it, and the Play Store wouldn't take it.

`modules/pc-card` draws the card and `src/card.ts` decides what it says. The theme's picture and colours come with every card from `src/notification.ts`, so a new theme only needs an update. Everything else, buttons included, is still `expo-notifications`. If the drawing fails, Android's own layout shows the same text and buttons.

The card's clock is Android's own, so it keeps counting while the app sleeps. Android pauses an app that's put away, so `JsTaskService` keeps it going (2 minutes at most) while the PC leaves. If Android stops it anyway, the card takes itself down instead of showing something old.

An agent counts as working when its session, or one of its helpers, wrote something in the last two minutes. Icons come from the same places as in the desktop app, but only PNG files up to 4 MB. Other projects get a letter.

### Which chat an agent belongs to

T3 Code has no public way to ask this, so the server looks in T3's own database in WSL (`~/.t3/userdata`), read only, for the chat of each session from the last hour. A helper's chat gives way to the chat it works for, unless the helper is the one with a question. If a T3 update changes how it keeps chats, the links and questions disappear and the rest keeps working.

### At home or out

The server looks up the address Tailscale reaches the phone at. A private address, or the PC's own public address, counts as home. When Tailscale goes through a relay it can't tell, and that counts as out. The app doesn't ask for your location.

### Asleep, off or no answer

A sleeping PC can't answer, so the app says **Asleep** or **Off** only after you did it from that phone. Otherwise it says **No answer** and checks the phone's internet and Tailscale. Some carriers use Tailscale's address range. There it recognizes Tailscale by the phone's own address, which it learns the first time the PC answers.

## Wake it from far away

The server sleeps with the PC, so something else at home has to wake it. Choose it in **Settings → Wake the PC**, and follow the steps there. With both set up, the phone asks both at once.

- **Home helper:** another computer that stays on at home and runs Elsewhere for Mac or Windows. The phone reaches it over Tailscale. See [Wake setup](wol/README.md#with-a-home-helper).
- **Alexa:** the phone asks [Voice Monkey](https://voicemonkey.io) to fire an Alexa routine. The free plan allows 200 requests a month. It works without Tailscale.

The Voice Monkey token stays in the phone's secure storage and is sent only to Voice Monkey. Waking from sleep needs a routine that already works by voice. Turning on a PC that is fully off also depends on its BIOS.

## Turn it on

In Elsewhere on the Mac or on Windows: **Settings → PC & Peripherals → Android app → Turn on**, then **Show pairing code** and scan it with the app. The code hides after 2 minutes.

- The server is installed as a user service in WSL and starts with it. WSL needs Tailscale, systemd and Node.js 22 or newer. Turning it on also turns on `loginctl enable-linger` for your WSL user, so the server keeps running with no WSL window open. Turning it off leaves that setting as it is.
- **Unpair all phones** makes every earlier code useless.
- **Turn off** stops and removes the server. Phones you paired work again if you turn it back on.
- After an update of Elsewhere, the row says when the server is from another version. Choose **Update phone server**. Paired phones stay paired. The app hides what an older server can't do.

## Build the app

It needs the Android SDK and Java 17 or newer: `pnpm --filter @vmc/mobile android`. It doesn't run in Expo Go, because it talks plain HTTP over Tailscale and has a widget.

On Windows, the native code hits the 260-character path limit. What works: `node-linker=hoisted` in `.npmrc`, a clone in a short folder such as `C:\ew`, long paths turned on in Windows, and in `apps/mobile/android/local.properties` a `cmake.dir` that points to CMake 4.1.1, whose ninja takes long paths. CMake 4 also needs `CMAKE_POLICY_VERSION_MINIMUM=3.5` in the environment, because `expo-updates` asks for an older one.

Check the bundle without the SDK: `pnpm --filter @vmc/mobile bundle`.

## Sign a release

The build is signed with the test key that comes with every React Native project. Anyone has that key and could make an "update" of the app with it, so a public APK gets the project's own signature:

`apksigner sign --ks release.p12 --ks-key-alias elsewhere --out Elsewhere-Android-<version>.apk app-release.apk`

The key isn't in the repository. **Without it, nobody can update the installed apps**, so keep a backup. The certificate's SHA-256 is `a1d5252cf289893d5762177111a69c6159c3692b39faa9303077cae596b4e340`. Attach the APK to the newest desktop release, because the desktop apps look at the newest release for their own updates. The website links to the newest APK it finds, and the installed app offers it when its version is higher than its own, so keep the name `Elsewhere-Android-X.Y.Z.apk`.

## Send an update

The installed app gets new screens, words and pictures by itself, through Expo's update service (project `elsewhere`). It looks for an update each time you open it, and changes to it when you leave the app or the next time it starts. Settings shows the version and can look right away.

From `apps/mobile`, signed in to Expo or with `EXPO_TOKEN` set:

`npx eas-cli update --branch production --platform android --message "What changed"`

- **Leave `version` in `app.json` alone.** An update only reaches apps with the same version.
- **Native changes need a new install:** a new native package, `modules/pc-card`, `plugins/`, a permission, the launcher icon or an Expo upgrade. Raise `version` and `versionCode` for those, so older apps don't get code they can't run.
- The `test` branch is for test copies, which are built with `expo-channel-name` set to `test`.
