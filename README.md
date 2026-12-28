# Deck

**Deck** is a console-inspired UI overhaul for AniList that pairs a **Stylus** UserStyle with a **Tampermonkey** userscript to turn AniList into a card-based dashboard built around decks and carousels. Initially made as a profile theme for personal use, I've decided to share it and continue expanding it to change the look and feel of AniList entirely. Thank you for giving my theme a try!

> **Current version:** `v1.0` — see [Releases](../../releases) for versioned snapshots and patch notes. Several visual systems are actively evolving and marked **WIP** below.
> Any feedback may be directed to @wlofa on Discord or AniList as a private message. I appreciate any and all feedback.

---

## Features

### Profile Overview & Sidebar
- **Locked Profile Sidebar:** Fixed profile sidebar displaying your avatar, username, bio, quick-navigation icons, and compact Stats, Activity History, Genre Overview, and redesigned Favorites panels.
- **Interactive AWC Card Flip:** Click profile avatars to flip and view **Anime Watching Club (AWC)** stats (rank, leaderboard position, and points), plus a button that opens the AWC profile directly.
- **(WIP) Activity Feed Carousel:** Replaces the vertical feed with a horizontal activity carousel while keeping filter tools and social features supported.
- **(WIP) Binge Flames:** WebGL-powered animated flame effects wrapping activity covers based on watching/reading streaks.
- **(WIP) Gold-Plated Completion Cards:** Completed activity cards feature a metallic gold border with an interactive 3D tilt-and-sheen effect on hover.

<img width="2559" height="1439" alt="image" src="https://github.com/user-attachments/assets/7a52cf32-2ef2-487a-89a2-2ab4e40080e2" />

### Unified Anime & Manga List Deck
- **Carousel Browser:** Browse full Anime or Manga lists in a 3D cover carousel.
- **Console Filter Dock:** Redesigned filter panel including a **Year Range** slider, **Shuffle**, and a **Normal list** fallback toggle.
- **Rich Details Panel:** Loads media descriptions alongside interactive **Character Cards**, **Relations**, and **Staff** strips for quick information without having to go to another page.
- **List Editor:** Keeps AniList's familiar List Editor with a few visual tweaks.
- **(WIP) Studio/Magazine Branding:** Fetches **Studio logos** for Anime entries and **Manga magazine logos** for Manga entries for display in the list editor.

<img width="2627" height="1093" alt="anime" src="https://github.com/user-attachments/assets/211add3a-bd2e-4d3a-8849-fe419e782280" />
<img width="2627" height="1093" alt="manga" src="https://github.com/user-attachments/assets/70bd8309-1071-4623-9d63-40d7e93e0676" />

### Favorites Deck
- **Showcase:** Dedicated carousels for **Anime**, **Manga**, **Characters**, **Staff**, and **Studios** with redesigned cards.

<img width="1439" height="2559" alt="image" src="https://github.com/user-attachments/assets/f344c848-82c7-466e-9017-357805ef27d4" />

### Stats Deck
- **Overview Dashboard:** View all profile statistics at a glance.
- **Detailed Breakdowns:** Redesigned **Genres**, **Tags**, **Voice Actors**, **Studios**, and **Staff** views with sorting.

<img width="2627" height="1093" alt="Screenshot 2026-12-28 010455" src="https://github.com/user-attachments/assets/8ee8db2c-b21e-42f9-a755-f3dd656446a6" />
<img width="2627" height="1093" alt="Screenshot 2026-12-28 010527" src="https://github.com/user-attachments/assets/12be0c48-a2e6-4495-8249-3232de7e0483" />

### Customization & Settings
- **Deck Settings Panel:** Open from the gear button (`⚙`) to change the look of your Deck (currently only visual settings):
  - **(WIP) Themes:** Orange, Aero Blue, Steel, Xbox 360 (Light), and AMOLED Matrix.
  - **Font Options:** Whether you want a streamlined look or cutesy handwriting, set your font however you like.
  - **Background Controls:** Custom background image upload or URL, blur slider, card opacity slider, and banner seam blur toggle.

<img width="352" height="551" alt="image" src="https://github.com/user-attachments/assets/3c040ad6-3af6-4905-9d14-3af16f38671a" />

---

## Installation

1. Install **[Stylus](https://add0n.com/stylus.html)** and **[Tampermonkey](https://www.tampermonkey.net/)** extensions in your browser.
2. Create a new style in **Stylus**, on the left check 'Write new style as UserCSS' on, paste `aero-deck.user.css`, and save. *(Planned future releases will also target UserStyles.world.)*
3. Create a new userscript in **Tampermonkey**, paste `aero-deck.user.js`, and save.
4. Refresh AniList or open a new tab and see the change.

Thank you for installing!

---

## Notes & Roadmap
- Both extensions need to stay enabled for full deck functionality.
- Ongoing polish targets the WIP flame/card effects, logo fetching edge cases, palette consistency, and future social-tab views.
- Future releases will also target other website elements outside of profiles.

## Known Issues
- Content scaling on monitors under 1440p (active development is done in 1440p)
