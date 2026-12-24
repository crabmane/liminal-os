# Discord status

LIMINAL OS can show in Discord that you have it open. Discord calls this Rich Presence. It is **off until you turn it on**, and nothing else in the app needs it.

**This build cannot turn it on yet.** Discord shows a status only for an application registered with it, and the project has not registered one. Until it does, both switches in the app stay shut and say so.

## What it shows

There are two switches in **Comfort and display → Discord status**. Above them the panel shows the exact lines each one adds.

| Switch | What Discord is told |
| --- | --- |
| Show in Discord that this app is open | `Has the app open`, under the application's name, LIMINAL OS |
| Also name the built-in world | `World: Closing Shift`, and only while that built-in world is the open one |

These two texts are fixed in the program (`src/core/presence.js`). The second switch does nothing without the first. In a world you made, Discord gets the first line only, never that world's name.

**Never sent:** the name of a world you made, or of a project, a folder, a file, an agent, a crew or a task; anything typed; anything a model said; what is running, how long the app has been open, any button, link, picture or invitation.

**Discord also gets** the application's ID (a public number) and the app's process number on this computer, which its connection asks for.

## Who can see it

Your friends and people in servers you share, as you have set it in Discord under **User Settings → Activity Sharing**. Discord may also keep a recent activity on your profile for a while. Discord explains both on [its page about activity sharing](https://support.discord.com/hc/en-us/articles/7931156448919). Taking the status away here does not clear what Discord has already kept.

## Turning it off

Shut the first switch. The app takes the status back, waits up to a second for Discord to confirm, and hangs up. Closing the app does the same. Your two choices are kept in `presence.json` in this app's profile; a damaged file counts as off. A recovery copy does not hold them, so a restored profile starts with both off.

## How it talks to Discord

Only with the Discord app on the same computer, through its local socket (Linux, macOS) or named pipe (Windows). LIMINAL OS makes no internet connection for this; the Discord app does. If Discord is not running, the app looks again every 30 seconds while the switch is on.

- On Linux and macOS the app uses a socket only if it belongs to your own account. On Windows a pipe with Discord's name could belong to another program; that program would get the two fixed texts, the application's ID and the process number, and nothing more.
- Discord answers with details of the signed-in account. The app reads none of them. It reads an error number, and the application's name, so that a status under another name is taken back at once.
- A Discord installed from Flatpak or Snap may keep its socket somewhere else. Those places are not searched.

## For the project's owner: registering the application

1. Sign in to the [Discord developer portal](https://discord.com/developers/applications) and make a new application named exactly **LIMINAL OS**. The name is the one people see. The app refuses to show a status under any other name.
2. Copy its **Application ID**. It is public. No bot, token or client secret is needed, and none may be put in this repository.
3. Try it first without changing the program: start the app with the environment variable `LIMINAL_DISCORD_APPLICATION_ID` set to that ID.
4. Look at your status in Discord with both switches in turn, on each system you want to claim.
5. Put the ID in `APPLICATION_ID` in `src/core/presence.js`, and write down which systems were seen working. The isometric Godot edition has its own copy of this, with the same variable, and takes the same ID in `editions/godot/src/discord_status.gd`.

Discord's [page on this connection](https://docs.discord.com/developers/topics/rpc) says that an application it has not approved can be used only by its owner and invited testers. Whether that also holds back a plain status has to be found out in step 4, with a second account that is not a tester.

## What has been checked

A stand-in for Discord (`scripts/stand-in-discord.js`) speaks the same connection on this computer. It is not Discord. Against it, `test/presence.test.js` and `test/presence-ui.test.mjs` check the exact texts, both switches, the wait for Discord, refusals, damaged answers and the taking back, and `npm run accept:ui` does the same journey in the real window. **No real Discord app has shown this status yet on any system**, so none is claimed to work.
