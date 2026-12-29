# Deck

**Deck** is a console-inspired UI overhaul for AniList that pairs a **Stylus** UserStyle with a **Tampermonkey** userscript to turn AniList into a card-based dashboard built around decks and carousels. Initially made as a profile theme for personal use, I've decided to share it and continue expanding it to change the look and feel of AniList entirely. Thank you for giving my theme a try!

> **Current version:** `v1.1` — see [Releases](../../releases) for versioned snapshots and patch notes. Several visual systems are actively evolving and marked **WIP** below.
> Any feedback may be directed to @wlofa on Discord or AniList as a private message. I appreciate any and all feedback.

---

## Features

### Home Deck
- **Everything at a Glance:** Catch up on all of AniList from a single page, no scrolling needed.
- **Live Activity:** Watch **Global** or **Following** activity roll in live without having to refresh.
- **Forum Bar:** Keep an eye on the latest threads, or collapse the bar to give everything else more room.
<img width="2179" height="1364" alt="Screenshot 2026-12-29 052235" src="https://github.com/user-attachments/assets/8f252996-c2f2-43d5-a30a-8466ecb33f7f" />



### Profile Overview & Sidebar
- **Locked Profile Sidebar:** Fixed profile sidebar displaying your avatar, username, bio, quick-navigation icons, and compact Stats, Activity History, Genre Overview, and redesigned Favorites panels.
- **Interactive AWC Card Flip:** Click profile avatars to flip and view **Anime Watching Club (AWC)** stats (rank, leaderboard position, and points), plus a button that opens the AWC profile directly.
- **(WIP) Activity Feed Carousel:** Replaces the vertical feed with a horizontal activity carousel while keeping filter tools and social features supported.
- **(WIP) Binge Flames:** WebGL-powered animated flame effects wrapping activity covers based on watching/reading streaks.
- **(WIP) Gold-Plated Completion Cards:** Completed activity cards feature a metallic gold border with an interactive 3D tilt-and-sheen effect on hover.

<img width="2559" height="1439" alt="Screenshot 2026-12-29 055058" src="https://github.com/user-attachments/assets/991ac530-fc7c-43df-8919-d67c2a2bb5d2" />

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

### Social Deck
- **Aniis:** Users you follow, your followers, and your mutuals hang out here as little characters called **Aniis**. Pick them up, toss them around, or click one to visit their profile.
- **Card View:** Prefer something tidier? Switch to a redesigned grid with new profile cards featuring user banners.
- **Red Badges:** See who posted something recently that you haven't liked yet... or turn them off if that makes you anxious.
- **Messages & Forum:** Look back through profile messages, forum threads, and comments all in one place.
<img width="2179" height="1365" alt="Screenshot 2026-12-29 052428" src="https://github.com/user-attachments/assets/87d236f0-52e8-4561-9ab9-b15dfefaa08e" />
<img width="2179" height="1364" alt="Screenshot 2026-12-29 052400" src="https://github.com/user-attachments/assets/a20d8bca-920c-4d59-a865-12f4563a9ee4" />


### Reviews & Submissions Decks
- **Reviews:** Skim through all of your reviews and open the ones worth a full read.
- **Submissions:** Check up on anime, manga, character, and staff submissions side by side.

### Customization & Settings
- **Deck Settings Panel:** Open from the gear button (`⚙`) to change the look of your Deck (currently only visual settings):
  - **(WIP) Themes:** Orange, Blue, Steel, Xbox 360 (Light), Yotsuba&! (Light), and AMOLED Matrix.
  - **Font Options:** Whether you want a streamlined look or cutesy handwriting, set your font however you like. Make it bigger, smaller, or bold if it's hard to read.
  - **Background Controls:** Custom background image upload or URL, blur slider, card opacity slider, and banner seam blur toggle.

<img width="328" height="634" alt="Screenshot 2026-12-29 052634" src="https://github.com/user-attachments/assets/da686a67-f817-4ab0-8d53-eca5e88d8192" />


---

## Installation

1. Install **[Stylus](https://add0n.com/stylus.html)** and **[Tampermonkey](https://www.tampermonkey.net/)** extensions in your browser.
2. Create a new style in **Stylus**, on the left check 'Write new style as UserCSS' on, paste the contents of `anilistdeck.css`, and save. *(Planned future releases will also target UserStyles.world.)*
3. Create a new userscript in **Tampermonkey**, paste the contents of `anilistdeck-unified.user.js`, and save.
4. Refresh AniList or open a new tab and see the change.

**Updating from an older version?** Replace the contents of both your existing style and userscript with the new files. They need to be on the same version to work together.

Thank you for installing!

---

## Notes & Roadmap
- Both extensions need to stay enabled for full deck functionality.
- Ongoing polish targets the WIP flame/card effects, logo fetching edge cases, and palette consistency.
- Future releases will also target other website elements outside of profiles and the Home page.

## Known Issues
- The Submissions view in the Social Deck doesn't currently function.
- Some posts in the Home and Social Decks show their markdown as plain text, like `[this](https://anilist.co)`. It mostly happens with centered text.
- Content scaling on monitors under 1440p (active development is done in 1440p)
