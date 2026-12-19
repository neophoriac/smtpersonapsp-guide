# Shin Megami Tensei Persona Fan Guide

An unofficial walkthrough, interactive map and save tracker for **Shin Megami Tensei Persona** on PSP (US release, ULUS10432).

This guide was made with AI assistance.

**[Open the guide](https://neophoriac.github.io/smtpersonapsp-guide/)**

> **Spoilers.** The guide and maps contain story spoilers. Read ahead with care.

![Mikage-cho map with a gold route to Mikage Hospital and an open pin card explaining where to enter and who to visit](pictures/hospital-pin.png)

## The Atlas

The Atlas is the interactive map. It has three maps named Mikage-cho, Another world and Snow Queen.

- **Plans and rooms.** Dungeons and buildings have top-down floor plans, with isometric views of the rooms inside.
- **Search and layers.** Search the map and switch layers such as pickups, shops, save points and people on or off.
- **Pin cards.** Pins open cards with notes and links to the floors and rooms they lead to.
- **Personal pins.** Add your own pins to the maps.
- **Map links.** Share a link that opens a specific pin or area.

![St. Hermelin High first-floor plan with pins, isometric classroom views beneath it and the layer toggles in the side panel](pictures/school.png)

## Story guide

The walkthrough starts with the common opening and continues through the SEBEC route and the Snow Queen route. Steps link to the matching spot on the map, and you can mark each one done as you go. A search box finds places, items and choices.

Further sections cover optional activities, shops and character galleries.

![The Visiting Maki walkthrough in the light theme, with numbered steps, Show on map links and Done checkboxes](pictures/guide-article.png)

## Save tracker

The [Save Tracker](https://neophoriac.github.io/smtpersonapsp-guide/#tracker) reads your progress from your in-game saves. You can also tick items off by hand.

- Choose from six layouts.
- Pick which lists to track.
- View your current route or both routes.

![The Save Tracker with auto-sync options, a switch between the current route and both routes, overall progress and tracking lists for item boxes, trap boxes and story rewards](pictures/tracker.png)

### Connecting your saves

The tracker follows saves made with the game's own save feature. Emulator save states don't work.

Choose the whole `PSP/SAVEDATA` folder rather than a single save. It holds the numbered save folders, such as `ULUS104320000`, and the system save folder `ULUS10432SYSI`. Each of these contains a `PERSONA.SAV` file. The tracker follows your most recent save slot and your system save, so saves in other numbered slots work too.

| Option | How to connect |
| --- | --- |
| Folder | Follows local PPSSPP saves, a synced copy or a mapped WebDAV drive. Use Auto-sync save folder in Chrome, or drag the folder in with Chrome or Firefox. |
| Dropbox | Your browser connects to Dropbox directly. |
| WebDAV | Connects directly to WebDAV FS or another WebDAV server. Needs CORS turned on for the guide's site, and trusted HTTPS if the share has a password. If the browser blocks it, map the share as a Windows drive and use Folder. |

A dragged folder or drive stays connected until you reload the page.

To load a save once without syncing, use **Open save file** or **Open system save**.

### Privacy

- Your browser reads the saves. They are not uploaded to GitHub.
- Sync history and checkmarks are stored in your browser for this site. Another browser, or a local copy of the site, keeps its own separate record.
- Dropbox and WebDAV sign-in details are held in memory only and are not saved.

## Finding your way around the repository

GitHub Pages serves the [built guide](docs/) directly. To run a local copy, serve `docs/` as the website root. The [guide](docs/index.html) and [standalone map](docs/map.html) share the same files. No ROMs, game saves or emulator are included.

| Folder | What you'll find |
| --- | --- |
| [guide](docs/guide/) | Start with [app.js](docs/guide/app.js) for page navigation. This folder also holds the sidebar, themes and tooltips. |
| [search](docs/search/) | Search box, index and background worker |
| [atlas](docs/atlas/) | Interactive map, directions, pin cards and room conversations |
| [maps](docs/maps/) | Town artwork, floor plans and room images |
| [tracker](docs/tracker/) | Progress, route choices and [checklists](docs/tracker/checklists/) for bosses, rewards and optional activities |
| [saves](docs/saves/) | Save reading, history, local folders and the [Dropbox](docs/saves/dropbox/) and [WebDAV](docs/saves/webdav/) connections |
| [party](docs/party/) | Party members, spell cards, inventory and Persona storage |
| [compendium](docs/compendium/) | Personas, demons, bosses, skills, status effects and contact replies |
| [fusion](docs/fusion/) | Fusion calculator, recipes, odds and inventory filters |
| [reference](docs/reference/) | Shops, items, characters, casino and stat tools |
| [assets](docs/assets/) | Portraits, sprites, fonts, icons and map libraries |

The [pictures](pictures/) folder holds the screenshots in this README.

## Credits

- Shin Megami Tensei Persona and its original art are by Atlus.
- HD texture replacements, where used, are the work of their respective creators.
- This is a fan-made guide. It is not affiliated with or endorsed by Atlus.
