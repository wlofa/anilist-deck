# Deck

**Deck** is a console-inspired UI overhaul for AniList that pairs a **Stylus** UserStyle with a **Tampermonkey** userscript to turn AniList into a card-based dashboard built around decks and carousels. Initially made as a profile theme for personal use, I've decided to share it and continue expanding it to change the look and feel of AniList entirely. Thank you for giving my theme a try!

> **Current version:** `v1.2` — see [Releases](../../releases) for versioned snapshots and patch notes. Several visual systems are actively evolving and marked **WIP** below.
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
- **Notifications:** A bell on your profile box shows how many notifications are waiting for you. You can turn the red badge off in Deck Settings.
- **Follow, Block & Report:** Hover over someone's profile picture to follow or unfollow them, and see right away if they follow you. Block and Report are in the corner of their profile box.
- **Interactive AWC Card Flip:** Click profile avatars to flip and view **Anime Watching Club (AWC)** stats (rank, leaderboard position, and points), plus a button that opens the AWC profile directly.
- **(WIP) Activity Feed Carousel:** Replaces the vertical feed with a horizontal activity carousel while keeping filter tools and social features supported.
- **(WIP) Binge Flames:** WebGL-powered animated flame effects wrapping activity covers based on watching/reading streaks.
- **(WIP) Gold-Plated Completion Cards:** Completed activity cards feature a metallic gold border with an interactive 3D tilt-and-sheen effect on hover.

<img width="2559" height="1439" alt="image" src="https://github.com/user-attachments/assets/f564fba6-998e-430f-b9c7-fa63261d8010" />


### Unified Anime & Manga List Deck
- **Carousel Browser:** Browse full Anime or Manga lists in a 3D cover carousel.
- **Console Filter Dock:** Redesigned filter panel including a **Season** filter, a **Year Range** slider, **Shuffle**, and a **Normal list** fallback toggle.
- **Rich Details Panel:** Loads media descriptions alongside interactive **Character Cards**, **Relations**, and **Staff** strips for quick information without having to go to another page.
- **List Editor:** Keeps AniList's familiar List Editor with a few visual tweaks, including a little icon for the season and year an anime aired. The same editor also opens from activity cards and from the cover on anime and manga pages.
- **(WIP) Studio/Magazine Branding:** Fetches **Studio logos** for Anime entries and **Manga magazine logos** for Manga entries for display in the list editor.

<img width="2555" height="1278" alt="image" src="https://github.com/user-attachments/assets/8063575e-3e90-4054-8f66-0bbce6a5e8e4" />

<img width="2559" height="1279" alt="image" src="https://github.com/user-attachments/assets/3b6e237a-55ad-4f52-9b28-9d9446122846" />


### Anime & Manga Pages
- **Everything on One Screen:** Fully redesigned media pages that tell you everything you need to know without having to scroll the page.
- **Overview:** Relations, characters, and staff in three strips.
- **Staff:** VAs next to the characters they play, with the production staff below.
- **Stats:** Rankings, recent activity, score and watcher progression, and how everyone rated it.
- **Reviews:** Every review in one visual grid.
- **Title Logos:** Hundreds of anime show their actual logo in place of a plain text title. Japanese logos were preferred, with hover text in case you don't recognize the title.
- **Quick Editing:** Click the cover to open the List Editor.
- **Review Showcase:** User reviews cycle in the bottom left corner. 

<img width="2556" height="1276" alt="image" src="https://github.com/user-attachments/assets/857965aa-0031-47a9-87ee-5739d1c2fc2a" />




### Forum Deck
- Easily stay in touch with AniList forums via a completely redesigned Forum deck.  

<img width="2554" height="1278" alt="image" src="https://github.com/user-attachments/assets/a7ac2e1e-6401-42fa-99c8-56337418a551" />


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
- **Deck Settings Panel:** Open from the gear button (`⚙`) in the top left of the profile box to change the look of your Deck. AniList's own settings are one click away at the top of the panel.
  - **(WIP) Themes:** Orange, Blue, Steel, Xbox 360 (Light), Yotsuba&! (Light), and AMOLED Matrix.
  - **Font Options:** Whether you want a streamlined look or cutesy handwriting, set your font however you like. Make it bigger, smaller, or bold if it's hard to read.
  - **Background Controls:** Custom background image upload or URL, blur slider, card opacity slider, and banner seam blur toggle.
  - **Notification Badge:** Turn the red number on the bell on or off.

<img width="644" height="599" alt="image" src="https://github.com/user-attachments/assets/69666d0e-ab37-4e70-a447-858516216f82" />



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
- More title logos will be added with each update.
- Future releases will also target the pages that still use AniList's own design, like single forum threads.

## Known Issues
- Content scaling on monitors under 1440p (active development is done in 1440p). Zooming out in your browser helps for now.
- The Forum Deck and the anime and manga pages only change while you're signed in to AniList.
- Some titles don't have a logo yet, including most later seasons, so they show their name as text.
