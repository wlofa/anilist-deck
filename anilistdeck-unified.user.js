// ==UserScript==
// @name         AniList Deck
// @namespace    anilist.co
// @match        https://anilist.co/*
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      awc.moe
// @connect      api.awc.moe
// @version      1.2
// @description  Console-style decks for AniList. Needs the AniList Deck style in Stylus.
// ==/UserScript==
(() => {
  const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
  const inFrame = window.top !== window;
  document.documentElement.dataset.deckJs = '1.2'; // the stylesheet warns if this doesn't match

  const clean = el => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // every deck view: its AniList tab name and URL
  const VIEWS = {
    HOME: { tab: 'home', path: null },
    FORUM: { tab: 'forum', path: null },
    MEDIA: { tab: 'anime or manga page', path: null },
    OVERVIEW: { tab: 'overview', path: '' },
    ANIME: { tab: 'anime list', path: 'animelist' },
    MANGA: { tab: 'manga list', path: 'mangalist' },
    FAVORITES: { tab: 'favorites', path: 'favorites' },
    STATS: { tab: 'stats', path: 'stats/anime/overview' },
    SOCIAL: { tab: 'social', path: 'social' },
    REVIEWS: { tab: 'reviews', path: 'reviews' },
    SUBMISSIONS: { tab: 'submissions', path: 'submissions' }
  };
  const viewWhere = test => Object.keys(VIEWS).find(k => test(VIEWS[k])) ?? null;
  const viewOfTab = tab => viewWhere(v => v.tab === tab);
  const viewUrl = (user, view) => view === 'HOME' ? '/home' : view === 'FORUM' ? '/forum/overview' : view === 'MEDIA' ? location.pathname : userUrl(user, VIEWS[view].path);
  const userUrl = (user, path = '') => `/user/${encodeURIComponent(user)}/${path}`;
  // { user, view } for a profile URL; view is null on pages without a deck
  let loggedOut = false;
  function myName() { // from your own links in the top bar; remembered, because on a fresh page those appear late
    const m = document.querySelector('#nav a[href*="/user/"]')?.getAttribute('href').match(/\/user\/([^/?#]+)/);
    if (!m) return loggedOut ? '' : store.get('me', '');
    const name = decodeURIComponent(m[1]);
    if (name !== store.get('me', '')) store.set('me', name);
    return name;
  }
  // { type, id, view } for an anime or manga; the pages for characters and episodes stay AniList's own
  function mediaIn(path = location.pathname) {
    const m = path.match(/^\/(anime|manga)\/(\d+)(?:\/[^/]*(?:\/(staff|stats|reviews|social))?)?\/?$/i);
    return m && { type: m[1].toUpperCase(), id: Number(m[2]), view: (m[3] ?? 'overview').toLowerCase() };
  }
  function parseRoute(path = location.pathname) {
    const own = /^\/home\/?$/i.test(path) ? 'HOME' : /^\/forum(?:\/(?:overview|recent|new|subscribed|search)?)?\/?$/i.test(path) ? 'FORUM' : mediaIn(path) ? 'MEDIA' : null; // single threads stay AniList's own
    if (own) { const me = myName(); return me ? { user: me, view: own } : null; }
    const m = path.match(/^\/user\/([^/]+)(?:\/([^/]+))?/i);
    if (!m) return null;
    const first = (m[2] ?? '').toLowerCase();
    return { user: decodeURIComponent(m[1]), view: viewWhere(v => v.path?.split('/')[0] === first) };
  }

  /* =========================================================================
     HAND-PICKED TITLE LOGOS: one line per anime or manga, and these always win over the automatic search.
       AniList id: 'logo', // name
     The AniList id is the number in the address of its page. The logo is the name of a file on commons.wikimedia.org (without "File:")
     or the full https address of a picture. It needs a transparent background. '' keeps the plain text title.
     ========================================================================= */
  const MY_TITLES = {
    30: 'https://static.wikia.nocookie.net/vsbattles/images/d/db/Neon_Genesis_Evangelion_Logo_transparent.png/revision/latest?cb=20210610034030', // Neon Genesis Evangelion
    16498: 'Attack on Titan logo.svg', // Shingeki no Kyojin
    101922: 'Demon Slayer logo.svg', // Kimetsu no Yaiba
    113415: 'Jujutsu Kaisen (Japanese) logo.svg', // Jujutsu Kaisen
    1535: 'Death Note logo.svg', // DEATH NOTE
    21459: 'My-hero-academia-jpn.svg', // Boku no Hero Academia
    11061: 'Hunter x Hunter anime (2011) logo.svg', // HUNTER×HUNTER (2011)
    21087: 'OPM Logo tjnbgrn.png', // One Punch Man
    21: 'One piece logo 1.svg', // ONE PIECE
    5114: 'Fullmetal Alchemist Brotherhood logo.svg', // Hagane no Renkinjutsushi: FULLMETAL ALCHEMIST
    20: 'Naruto logo.svg', // NARUTO
    20954: 'Koe no Katachi logo.svg', // Koe no Katachi
    11757: 'Sword Art Online anime logo.svg', // Sword Art Online
    21519: 'Your name movie logo.svg', // Kimi no Na wa.
    127230: 'Chainsaw Man (red outline) logo.svg', // Chainsaw Man
    101759: 'The-promised-neverland-logo.svg', // Yakusoku no Neverland
    21355: 'Re Zero kara Hajimeru Isekai Seikatsu logo.svg', // Re:Zero kara Hajimeru Isekai Seikatsu
    21507: 'Mob Psycho 100 logo.svg', // Mob Psycho 100
    20755: 'Assassination Classroom logo.svg', // Ansatsu Kyoushitsu
    20665: 'Shigatsu wa Kimi no Uso logo.png', // Shigatsu wa Kimi no Uso
    1735: 'Logo Naruto Shippūden.svg', // NARUTO: Shippuuden
    21234: 'Boku Dake ga Inai Machi logo.png', // Boku dake ga Inai Machi
    97940: 'Black Clover (Japanese) logo.svg', // Black Clover
    9253: 'Steins;Gate.svg', // Steins;Gate
    20464: 'Haikyuu!! Logo.png', // Haikyuu!!
    101291: 'Seishun Buta Yarou logo.png', // Seishun Buta Yarou wa Bunny Girl Senpai no Yume wo Minai
    140960: 'Spy × Family logo.svg', // SPY×FAMILY
    101921: 'Kaguya-sama wa Kokurasetai Tensai-tachi no Renai Zunousen Logo.svg', // Kaguya-sama wa Kokurasetai: Tensaitachi no Renai Zunousen
    105333: 'Dr.STONE logo.png', // Dr. STONE
    101348: 'Vinland Saga simplified logo.svg', // VINLAND SAGA
    124080: 'Horimiya Logo.png', // Horimiya
    21827: 'Violet Evergarden logo.svg', // Violet Evergarden
    4224: 'Toradora-Logo-Vector.svg', // Toradora!
    20613: 'Akame ga Kill logo.svg', // Akame ga Kill!
    19815: 'No Game No Life logo.png', // No Game No Life
    20447: 'Noragami logo.svg', // Noragami
    269: 'Bleach (manga) logo.svg', // BLEACH
    20789: 'Nanatsu no Taizai logo.svg', // Nanatsu no Taizai
    21202: 'Kono Subarashii Sekai ni Shukufuku o! Logo Anime.png', // Kono Subarashii Sekai ni Shukufuku wo!
    99423: 'Darling in the Franxx logo.svg', // Darling in the Franxx
    20623: 'Kiseijuu.svg', // Kiseijuu: Sei no Kakuritsu
    154587: 'Frieren logo.svg', // Sousou no Frieren
    105310: 'Fire Force logo.webp', // Enen no Shouboutai
    14719: 'JoJo\'s Bizarre Adventure logo.svg', // JoJo no Kimyou na Bouken (TV)
    199: 'Spirited Away english vector logo.svg', // Sen to Chihiro no Kamikakushi
    101280: '', // Tensei Shitara Slime Datta Ken
    1: 'Cowboy Bebop logo.svg', // Cowboy Bebop
    108465: 'Mushoku Tensei Logo int.svg', // Mushoku Tensei: Isekai Ittara Honki Dasu
    20931: 'Death Parade logo replica.png', // Death Parade
    99263: 'Tate no Yūsha no Nariagari logo.svg', // Tate no Yuusha no Nariagari
    151807: 'Solo Leveling English logo.svg', // Ore dake Level Up na Ken
    9919: 'Ao no Exorcist Logo.png', // Ao no Exorcist
    98314: 'Kakegurui logo.svg', // Kakegurui
    98659: 'Yōkoso Jitsuryoku Shijō Shugi no Kyōshitsu e logo.png', // Youkoso Jitsuryoku Shijou Shugi no Kyoushitsu e
    20594: 'Sword Art Online 2 logo 20140705.png', // Sword Art Online II
    101338: 'モブサイコ100 Ⅱ logo.svg', // Mob Psycho 100 II
    120120: 'Tokyo Revengers logo.svg', // Tokyo Revengers
    131573: '', // Jujutsu Kaisen 0
    6547: 'Angel Beats logo.svg', // Angel Beats!
    132405: 'Sono Bisuku Dōru wa Koi wo Suru Logo.png', // Sono Bisque Doll wa Koi wo Suru
    20997: 'Charlotte logo.svg', // Charlotte
    112641: 'Kaguya-sama season 2 logo.svg', // Kaguya-sama wa Kokurasetai?: Tensaitachi no Renai Zunousen
    10620: 'Mirai Nikki logo.png', // Mirai Nikki
    21311: 'Bungo Stray Dogs anime logo.svg', // Bungou Stray Dogs
    18679: 'Kill la Kill logo.svg', // Kill la Kill
    120377: 'Cyberpunk Edgerunners logo.png', // Cyberpunk: Edgerunners
    20832: 'Overlord (novel series).svg', // Overlord
    97986: 'MadeInAbyss logo.svg', // Made in Abyss
    20923: 'Shokugeki header logo.png', // Shokugeki no Souma
    171018: 'DanDaDan anime (Japanese) logo.svg', // Dandadan
    3588: 'Soul Eater anime logo.svg', // Soul Eater
    11111: 'Novel Another (アナザー) logo.svg', // Another
    14813: 'Anime logo for OreGairu season 1.png', // Yahari Ore no Seishun Love Come wa Machigatteiru.
    2001: 'Tengen Toppa Gurren Lagann logo.svg', // Tengen Toppa Gurren Lagann
    6702: 'Fairy Tail (red with white outline) wordmark.svg', // FAIRY TAIL
    99750: '', // Kimi no Suizou wo Tabetai
    101347: 'Dororo logo.svg', // Dororo
    128893: 'Jigokuraku Logo.png', // Jigokuraku
    431: 'Howl\'s Moving Castle logo.png', // Howl no Ugoku Shiro
    21804: 'Saiki logo.png', // Saiki Kusuo no Ψ-nan
    106286: 'Weathering with You Movie (Wordmark)Logo.svg', // Tenki no Ko
    13601: 'Psycho-Pass logo.svg', // PSYCHO-PASS
    14741: 'Chuunibyou demo Koi ga Shitai! anime logo.svg', // Chuunibyou demo Koi ga Shitai!
    12189: 'Hyouka logo.svg', // Hyouka
    19: 'Monster manga logo.svg', // MONSTER
    20474: 'JoJo\'s Bizarre Adventure - Stardust Crusaders logo.png', // JoJo no Kimyou na Bouken: Stardust Crusaders
    10087: 'Fate Zero logo.svg', // Fate/Zero
    5081: 'Monogatari Series Text Logo Full.svg', // Bakemonogatari
    115230: 'Tower of God Logo.png', // Kami no Tou: Tower of God
    150672: 'Oshi no Ko logo.svg', // [Oshi no Ko]
    137822: 'Blue Lock anime logo.svg', // Blue Lock
    9756: 'Mahō Shōjo Madoka Magika (Logo).svg', // Mahou Shoujo Madoka☆Magica
    21776: 'Miss Kobayashi\'s Dragon Maid logo.svg', // Kobayashi-san Chi no Maidragon
    103572: 'Go-Toubun no Hanayome logo.svg', // Go-toubun no Hanayome
    130298: 'Kage no Jitsuryokusha ni Naritakute! Logo.svg', // Kage no Jitsuryokusha ni Naritakute!
    133965: 'Komi-san wa, Komyushō desu. logo.png', // Komi-san wa, Komyushou desu.
    21450: 'JoJo\'s Bizarre Adventure - Diamond Is Unbreakable logo.png', // JoJo no Kimyou na Bouken: Diamond wa Kudakenai
    114535: 'Fumetsu no Anata e logo.svg', // Fumetsu no Anata e
    105334: 'Fruits Basket logo.svg', // Fruits Basket: 1st Season
    100388: 'Banana Fish logo.svg', // BANANA FISH
    100240: 'Tokyo Ghoul re logo replica.png', // Tokyo Ghoul:re
    113813: 'Kanojo, Okarishimasu.svg', // Kanojo, Okarishimasu
    101165: 'Goblin Slayer logo.png', // Goblin Slayer
    2167: 'Clannad Logo.svg', // CLANNAD
    116006: 'The God of High School Anime Logo.png', // THE GOD OF HIGH SCHOOL
    151801: 'MASHLE anime logo.png', // MASHLE
    918: 'GintamaAnimeLogo.png', // Gintama
    125367: 'Kaguya-sama season 3 logo.svg', // Kaguya-sama wa Kokurasetai: Ultra Romantic
    6746: 'Durarara logo.svg', // Durarara!!
    100182: 'Sword Art Online - Alicization logo.png', // Sword Art Online: Alicization
    141391: 'Yofukashi no Uta logo.svg', // Yofukashi no Uta
    99539: 'Nanatsu no Taizai- Imashime no Fukkatsu logo.svg', // Nanatsu no Taizai: Imashime no Fukkatsu
    124845: 'Wonder Egg Priority logo.svg', // Wonder Egg Priority
    21613: 'Youjo Senki anime logo.svg', // Youjo Senki
    205: 'Samurai-Champloo-Logo-Red.png', // Samurai Champloo
    5680: 'K-on! wordmark.svg', // K-ON!
    18153: '', // Kyoukai no Kanata
    226: 'Elfen Lied Logo.svg', // Elfen Lied
    13759: 'Sakura-sō no Pet na Kanojo logo.png', // Sakurasou no Pet na Kanojo
    146065: 'Mushoku Tensei 2 logo.png', // Mushoku Tensei II: Isekai Ittara Honki Dasu
    130003: 'Bocchi the Rock! logo.svg', // Bocchi the Rock!
    178025: 'Gachiakuta anime (red) logo.svg', // Gachiakuta
    112301: 'Maō Gakuin no Futekigōsha Logo.png', // Maou Gakuin no Futekigousha: Shijou Saikyou no Maou no Shiso, Tensei shite Shison-tachi no Gakkou e Kayou
    140439: 'モブサイコ100 Ⅲ logo.svg', // Mob Psycho 100 III
    120697: 'Ijiranaide, Nagatoro-san Logo.png', // Ijiranaide, Nagatoro-san
    18897: 'Nisekoi logo.svg', // Nisekoi
    17895: 'Golden Time logo.png', // Golden Time
    121: 'Fullmetal Alchemist 2003 logo.png', // Hagane no Renkinjutsushi
    145545: 'Yōkoso Jitsuryoku Shijō Shugi no Kyōshitsu e logo (2nd season).png', // Youkoso Jitsuryoku Shijou Shugi no Kyoushitsu e 2nd Season
    19603: 'Fate staynight Unlimited Blade Works logo.svg', // Fate/stay night: Unlimited Blade Works
    104157: 'Seishun Buta Yarō wa Yumemiru Shōjo no Yume wo Minai logo.png', // Seishun Buta Yarou wa Yumemiru Shoujo no Yume wo Minai
    21049: 'ReLIFE logo.png', // ReLIFE
    4898: 'Kuroshitsuji logo.svg', // Kuroshitsuji
    813: 'Dragon Ball Z logo.svg', // Dragon Ball Z
    20872: 'Plastic Memories logo.png', // Plastic Memories
    853: 'OuranHostLogo.png', // Ouran Koukou Host Club
    171627: 'Chainsaw Man Reze Arc Logo.svg', // Chainsaw Man: Reze-hen
    107660: 'BEASTARS logo.svg', // BEASTARS
    339: 'Serial Experiments Lain official logo.svg', // serial experiments lain
    32: 'Neon Genesis Evangelion The End of Evangelion logo.png', // Shin Seiki Evangelion Movie: Air / Magokoro wo, Kimi ni
    1689: '5cm per second logo.svg', // Byousoku 5 Centimeter
    6880: '', // Deadman Wonderland
    116267: 'Tonikaku kawaii logo.png', // Tonikaku Kawaii
    15583: 'Date A Live anime logo.svg', // Date A Live
    21092: 'Rakudai Kishi no Cavalry logo.png', // Rakudai Kishi no Cavalry
    111321: 'Tate no Yuusha no Nariagari logo (season 2).svg', // Tate no Yuusha no Nariagari Season 2
    21857: 'Masamune-kun no Revenge logo.png', // Masamune-kun no Revenge
    159831: 'Zom100.png', // Zom 100: Zombie ni Naru Made ni Shitai 100 no Koto
    102976: 'KonoSuba! Legend of Crimson logo.svg', // Kono Subarashii Sekai ni Shukufuku wo! Kurenai Densetsu
    147105: 'Witch Hat Atelier anime (Japanese) logo.svg', // Tongari Boushi no Atelier
    10165: 'Nichijou logo.svg', // Nichijou
    10793: 'Guilty Crown logo.svg', // Guilty Crown
    100922: 'Grand Blue Logo.png', // Grand Blue
    223: 'Dragon Ball Funimation logo.svg', // Dragon Ball
    21647: 'Orange anime logo.svg', // orange
    100876: 'Kakegurui Logo 2ª temporada.png', // Kakegurui ××
    124153: 'SK8 logo.svg', // SK∞
    100668: 'Arifureta logo.svg', // Arifureta Shokugyou de Sekai Saikyou
    47: 'Akira film (white wordmark) logo.svg', // AKIRA
    16592: 'Danganronpa animation logo.svg', // Danganronpa: Kibou no Gakuen to Zetsubou no Koukousei - The Animation
    153518: 'Dungeon Meshi Logo.png', // Dungeon Meshi
    110349: 'Great Pretender Logo.png', // GREAT PRETENDER
    21709: 'Yuri!!! on Ice logo.svg', // Yuuri!!! on ICE
    20727: 'Kekkai Sensen logo.png', // Kekkai Sensen
    129201: 'Summer Time Rendering logo.png', // Summer Time Render
    177709: 'Sakamoto Days manga logo.svg', // SAKAMOTO DAYS
    113717: 'Ōsama Ranking Logo.png', // Ousama Ranking
    97938: 'Boruto.svg', // BORUTO: NARUTO NEXT GENERATIONS
    4181: 'Clannad ~After Story~ Logo.svg', // CLANNAD: After Story
    181444: 'Kaoru Hana wa Rin to Saku logo.png', // Kaoru Hana wa Rin to Saku
    20668: 'Gekkan Shōjo Nozaki-kun logo.png', // Gekkan Shoujo Nozaki-kun
    21175: 'Dragon Ball Super.png', // Dragon Ball Super
    127911: 'Kawaii dake ja Nai Shikimori-san logo.png', // Kawaii dake ja Nai Shikimori-san
    20770: 'Akatsuki no Yona logo.png', // Akatsuki no Yona
    99629: 'Angels of Death logo.png', // Satsuriku no Tenshi
    155783: 'Tengoku Daimakyō Logo.png', // Tengoku Daimakyou
    162804: 'Alya Sometimes Hides Her Feelings in Russian logo in English.webp', // Tokidoki Bosotto Rossiya-go de Dereru Tonari no Alya-san
    116674: 'Bleach Thousand-Year Blood War Logo.svg', // BLEACH: Sennen Kessen-hen
    143270: 'Lycoris Recoil logo.svg', // Lycoris Recoil
    154965: 'Yamada-kun to Lv999 no Koi wo Suru Logo.png', // Yamada-kun to Lv999 no Koi wo Suru
    131646: 'Vanitas no Carte logo.svg', // Vanitas no Carte
    877: 'Nana anime logo.svg', // NANA
    108430: 'Given logo.png', // Given
    178788: '', // Kimetsu no Yaiba: Mugenjou-hen Movie 1 - Akaza Sairai
    129898: 'Sekai Saikō no Ansatsusha, Isekai Kizoku ni Tensei Suru logo.png', // Sekai Saikou no Ansatsusha, Isekai Kizoku ni Tensei suru
    227: 'FLCL (Fooly Cooly) anime logo.svg', // FLCL
    1210: 'Welcome to the N.H.K- no background.png', // NHK ni Youkoso!
    142770: 'Suzume no Tojimari logo with English.png', // Suzume no Tojimari
    21700: 'Roku de Nashi Majutsu Kōshi to Akashic Records logo.png', // Rokudenashi Majutsu Koushi to Akashic Records
    21421: 'Kiznaiver logo.svg', // Kiznaiver
    105156: 'Shinchou Yuusha logo.png', // Shinchou Yuusha: Kono Yuusha ga Ore TUEEE Kuse ni Shinchou Sugiru
    100977: 'Hataraku Saibou logo.svg', // Hataraku Saibou
    151970: 'Shangri-La-Frontier-logo.png', // Shangri-La Frontier
    20994: 'Gate logo.png', // GATE: Jieitai Kanochi nite, Kaku Tatakaeri
    21711: '91 Days logo.png', // 91Days
    21196: 'Kabaneri of the Iron Fortress.svg', // Koutetsujou no Kabaneri
    163270: 'Wind Breaker Anime Logo.png', // WIND BREAKER
    21403: 'Sword Art Online Ordinal Scale logo.png', // Sword Art Online: Ordinal Scale
    146066: 'Yōkoso Jitsuryoku Shijō Shugi no Kyōshitsu e logo (3rd season).png', // Youkoso Jitsuryoku Shijou Shugi no Kyoushitsu e 3rd Season
    12355: 'Okami Kodomo no Ame to Yuki (Logo).svg', // Ookami Kodomo no Ame to Yuki
    105228: 'Dorohedoro logo.png', // Dorohedoro
    4654: 'Toaru Majutsu no Index logo.svg', // Toaru Majutsu no Index
    20966: 'Yamada-kun to 7-nin no Majo logo.png', // Yamada-kun to 7-nin no Majo
    21595: 'Sakamoto Desuga? logo.svg', // Sakamoto desu ga?
    11887: 'Kokoro Connect Logo.png', // Kokoro Connect
    356: 'Fate staynight logo.svg', // Fate/stay night
    2890: 'Ponyo Logo.svg', // Gake no Ue no Ponyo
    2251: 'Baccano logo.png', // Baccano!
    33: 'Berserk anime (1997) alternative colour logo.svg', // Kenpuu Denki Berserk
    777: 'Hellsing logo.png', // HELLSING OVA
    114232: 'Higehiro logo.png', // Hige wo Soru. Soshite Joshikousei wo Hirou.
    21685: 'Eromanga Sensei logo.svg', // Eromanga Sensei
    106479: 'Itai no wa Iya nano de Bōgyoryoku ni Kyokufuri Shitai to Omoimasu. logo.png', // Itai no wa Iya nano de Bougyoryoku ni Kyokufuri Shitai to Omoimasu.
    21428: 'Hai to Gensō no Grimgar logo.svg', // Hai to Gensou no Grimgar
    18671: 'Chuunibyou demo Koi ga Shitai REN Anime Logo.png', // Chuunibyou demo Koi ga Shitai! Ren
    21058: 'Akagami no Shirayukihime logo.png', // Akagami no Shirayuki-hime
    21701: 'Kuzu no Honkai logo.png', // Kuzu no Honkai
    128546: 'Vivy Fluorite Eye\'s Song logo.svg', // Vivy: Fluorite Eye’s Song
    151806: 'Tomo-chan wa Onnanoko! anime logo.svg', // Tomo-chan wa Onnanoko!
    178789: 'Mushoku Tensei 3 logo.png', // Mushoku Tensei III: Isekai Ittara Honki Dasu
    125206: 'Tsuki ga Michibiku Isekai Dōchū logo.png', // Tsuki ga Michibiku Isekai Douchuu
    43: 'Ghost in the Shell logo (1995 film).svg', // GHOST IN THE SHELL: Koukaku Kidoutai
    20657: 'Saenai Heroine no Sodatekata logo.png', // Saenai Heroine no Sodatekata
    934: '', // Higurashi no Naku Koro ni
    21861: 'Ao no Exorcist - Kyōto Fujō Ō-hen logo.png', // Ao no Exorcist: Kyoto Fujouou-hen
    108553: 'My Hero Academia - Heroes Rising logo.png', // Boku no Hero Academia THE MOVIE: Heroes:Rising
    97766: 'Gamers! Logo.svg', // Gamers!
    97922: 'Inuyashiki Last Hero logo.svg', // Inuyashiki
    105190: 'Darwin\'s Game logo.svg', // Darwin's Game
    141949: 'Fūfu Ijō, Koibito Miman. logo.png', // Fuufu Ijou, Koibito Miman.
    249: 'InuYashaLogoBlueRay.svg', // Inuyasha
    20987: 'Himōto! Umaru-chan logo.svg', // Himouto! Umaru-chan
    21093: 'Monster Musume logo.png', // Monster Musume no Iru Nichijou
    6: 'Trigun logo.svg', // TRIGUN
    99468: 'Karakai jōzu no Takagi-san logo.svg', // Karakai Jouzu no Takagi-san
    141014: 'Tomodachi Game Logo.png', // Tomodachi Game
    131565: 'Takt op Destiny logo.svg', // takt op.Destiny
    7791: 'K-on!! wordmark.svg', // K-ON!!
    100183: 'SAO Gun Gale Online anime logo.svg', // Sword Art Online Alternative: Gun Gale Online
    9260: 'Kizumonogatari Logo.webp', // Kizumonogatari I: Tekketsu-hen
    21858: 'Little Witch Academia logo.svg', // Little Witch Academia (TV)
    153152: 'Boku no Kokoro no Yabai Yatsu logo.png', // Boku no Kokoro no Yabai Yatsu
    10719: '', // Boku wa Tomodachi ga Sukunai
    98444: 'Yuru Camp logo.svg', // Yuru Camp△
    20876: 'Nisekoi2.png', // Nisekoi:
    20602: 'Amagi Brilliant Park logo.png', // Amagi Brilliant Park
    116566: 'Akudama Drive Logo.png', // Akudama Drive
    14345: 'Btooom logo.png', // BTOOOM!
    20678: 'Shinmai Maō no Testament logo.png', // Shinmai Maou no Testament
    131083: 'Mieruko-chan Logo.png', // Mieruko-chan
    107201: 'Kyokō Suiri logo.png', // Kyokou Suiri
    114888: 'Fugo Keiji Balance Unlimited logo.png', // Fugou Keiji: Balance:UNLIMITED
    170942: 'Aonohako logo.png', // Ao no Hako
    392: 'Yu Yu Hakusho logo.png', // Yuu☆Yuu☆Hakusho
    98202: 'Tsuki ga Kirei logo.png', // Tsuki ga Kirei
    790: 'Ergo Proxy logo.svg', // Ergo Proxy
    130592: 'Hataraku Maou-Sama!! logo.png', // Hataraku Maou-sama!!
    114124: 'Yūkoku no Moriarty Logo.png', // Yuukoku no Moriarty
    20946: 'Ore Monogatari logo.png', // Ore Monogatari!!
    21131: 'Gakusen Toshi Asterisk logo.png', // Gakusen Toshi Asterisk
    1195: 'Zero no Tsukaima logo.png', // Zero no Tsukaima
    103632: 'Kumo desu ga, Nani ka? Logo.png', // Kumo desu ga, Nani ka?
    128705: 'Blue Period Logo.png', // Blue Period
    6213: 'Toaru Kagaku no Railgun logo.svg', // Toaru Kagaku no Railgun
    16742: 'WataMote logo.png', // Watashi ga Motenai no wa Dou Kangaetemo Omaera ga Warui!
    111322: 'Tate no Yuusha no Nariagari logo (season 3).svg', // Tate no Yuusha no Nariagari Season 3
    115113: '', // Uzaki-chan wa Asobitai!
    128547: 'Odd Taxi logo.svg', // Odd Taxi
    177689: 'The summer Hikaru died logo.png', // Hikaru ga Shinda Natsu
    97863: 'Hajimete no Gal logo.png', // Hajimete no Gal
    263: 'Hajime no Ippo.png', // Hajime no Ippo: THE FIGHTING!
    195600: 'Yomi no Tsugai logo.svg', // Yomi no Tsugai
    163146: 'Blue Lock vs. U-20 Japan Logo.png', // Blue Lock VS. U-20 JAPAN
    8769: 'Oreimo franchise logo.svg', // Ore no Imouto ga Konna ni Kawaii Wake ga Nai
    20791: 'Fate Stay Night HF Logo.svg', // Fate/stay night [Heaven's Feel] I. presage flower
    2759: 'Evangelion 1.0 logo.svg', // Evangelion Shin Movie: Jo
    166794: 'Yubisaki to Renren logo.png', // Yubisaki to Renren
    97832: 'Citrus Logo.svg', // citrus
    112443: 'Jaku-Chara Tomozaki-kun Logo.png', // Jaku-Chara Tomozaki-kun
    126546: 'Seirei Gensōki Logo.png', // Seirei Gensouki
    117612: 'Genjitsushugi Yūsha no Ōkoku Saikenki Logo.png', // Genjitsu Shugi Yuusha no Oukoku Saikenki
    196187: 'Super no Ura de Yani Sū Futari logo.png', // Super no Ura de Yani Suu Futari
    112608: 'Slime Taoshite 300-nen, Shiranai Uchi ni Level Max ni Nattemashita logo.png', // Slime Taoshite 300-nen, Shiranai Uchi ni Level MAX ni Nattemashita
    99699: 'Golden Kamuy Logo.png', // Golden Kamuy
    11577: 'Steins;Gate Movie.png', // Steins;Gate: Fuka Ryouiki no Déjà vu
    104464: 'Oresuki Logo.png', // Ore wo Suki nano wa Omae dake ka yo
    2034: 'LovelyComplexLogo.png', // Lovely★Complex
    11633: 'Blood Lad logo.svg', // Blood Lad
    99420: 'Girls\' last tour (logo).png', // Shoujo Shuumatsu Ryokou
    162694: 'Kimi no Koto ga Dai Dai Dai Dai Daisuki na 100-nin no Kanojo.png', // Kimi no Koto ga Dai Dai Dai Dai Daisuki na 100-nin no Kanojo
    100298: 'Megalo Box logo.png', // Megalo Box
    101573: 'Bloom Into You logo.svg', // Yagate Kimi ni Naru
    132126: 'Sonny Boy logo.svg', // Sonny Boy
    184951: 'You and I Are Polar Opposites anime logo.png', // Seihantai na Kimi to Boku
    16067: '', // Nagi no Asukara
    171457: 'Too Many Losing Heroines! logo.svg', // Make Heroine ga Oosugiru!
    11499: 'Logo Sankarea.png', // Sankarea
    136: 'Hunter x Hunter anime (1999) logo.svg', // HUNTER×HUNTER
    135806: 'Isekai Ojisan logo.png', // Isekai Oji-san
    141911: 'Skip to Loafer logo.png', // Skip to Loafer
    97980: 'Re Creators logo.svg', // Re:CREATORS
    3784: 'Evangelion 2.0 logo.svg', // Evangelion Shin Movie: Ha
    21123: 'Drifters Logo.png', // DRIFTERS
    154116: 'Undead Unluck Logo.png', // Undead Unluck
    20955: 'Rokka no Yūsha logo.png', // Rokka no Yuusha
    128712: 'Tantei wa Mou, Shindeiru Logo.png', // Tantei wa Mou, Shindeiru.
    126192: 'Kanojo mo Kanojo logo.png', // Kanojo mo Kanojo
    14749: 'Oreshura logo.png', // Ore no Kanojo to Osananajimi ga Shuraba Sugiru
    98035: 'Fate Apocrypha logo.svg', // Fate/Apocrypha
    174788: 'Look Back (English) logo.svg', // Look Back
    155907: 'Buddy Daddies Logo.png', // Buddy Daddies
    137281: 'Aharen-san wa Hakarenai Logo.webp', // Aharen-san wa Hakarenai
    225: 'Dragon Ball GT logo.png', // Dragon Ball GT
    110354: 'BNA anime logo.svg', // BNA
    21878: 'Gabriel Dropout logo.png', // Gabriel Dropout
    127401: 'Platinum End (black) logo.png', // Platinum End
    126213: 'Shin no Nakama ja Nai to Yuusha no Party wo Oidasareta node, Henkyou de Slow Life suru Koto ni shimashita logo.svg', // Shin no Nakama ja Nai to Yuusha no Party wo Oidasareta node, Henkyou de Slow Life suru Koto ni shimashita
    151514: 'Chi. Chikyu no Undo ni Tsuite logo.webp', // Chi. Chikyuu no Undou ni Tsuite
    16417: 'Tamako Market logo.svg', // Tamako Market
    2476: '', // School Days (TV)
    18277: 'Strike the Blood logo.png', // Strike the Blood
    98251: 'Aho Girl logo.png', // Aho-Girl
    114085: 'Kemono Jihen logo.png', // Kemono Jihen
    8425: 'Gosick logo.png', // GOSICK
    116588: 'Sentōin, Hakenshimasu! Logo.png', // Sentouin, Hakenshimasu!
    139587: 'Reincarnated as a Sword-Japanese Title.svg', // Tensei Shitara Ken Deshita
    132474: 'Gaikotsu Kishi-sama, Tadaima Isekai e Odekakechuu Logo.png', // Gaikotsu Kishi-sama, Tadaima Isekai e Odekakechuu
    156067: 'Tondemo Skill de Isekai Hourou Meshi logo.svg', // Tondemo Skill de Isekai Hourou Meshi
    3785: 'Evangelion-3.0-Logo-blue-Vector.svg', // Evangelion Shin Movie: Kyuu
    107067: 'Rikei ga Koi ni Ochita no de Shōmei Shite Mita Logo.svg', // Rikei ga Koi ni Ochita no de Shoumei shitemita.
    117343: 'Munō na Nana logo.svg', // Munou na Nana
    20729: 'World Trigger anime logo.webp', // World Trigger
    145665: 'NieR Automata Ver1.1a logo.svg', // NieR:Automata Ver1.1a
    11981: 'The Rebellion Story logo.png', // Mahou Shoujo Madoka☆Magica: Hangyaku no Monogatari
    21455: 'New Game! logo.svg', // NEW GAME!
    17549: 'Non Non Biyori anime logo.png', // Non Non Biyori
    131520: 'The Quintessential Quintuplets Movie logo.png', // Go-toubun no Hanayome Movie
    3786: 'Evangelion 3.0+1.0 logo.svg', // Shin Evangelion Movie:||
    185: '', // Initial D
    132052: 'Kakkō no Iinazuke logo.png', // Kakkou no Iinazuke
    109298: 'Keep Your Hands Off Eizouken Logo.svg', // Eizouken ni wa Te wo Dasu na!
    120646: 'Senpai ga Uzai Kōhai no Hanashi.png', // Senpai ga Uzai Kouhai no Hanashi
    5681: 'Summer wars logo (ja).svg', // Summer Wars
    98320: 'Koi to Uso logo.svg', // Koi to Uso
    268: 'Golden Boy anime logo.png', // GOLDEN BOY: Sasurai no Obenkyou Yarou
    146210: 'Kinsō no Vermeil Logo.png', // Kinsou no Vermeil: Gakeppuchi Majutsushi wa Saikyou no Yakusai to Mahou Sekai wo Tsukisusumu
    112667: 'Kimi to Boku no Saigo no Senjou, Aruiwa Sekai ga Hajimaru Seisen Logo.svg', // Kimi to Boku no Saigo no Senjo, Arui wa Sekai ga Hajimaru Seisen
    66: 'Azumanga Daioh The Animation logo.svg', // Azumanga Daiou THE ANIMATION
    100722: 'Date A Live III logo.svg', // Date A Live III
    114065: 'Remake Our Life! Logo.svg', // Bokutachi no Remake
    129190: 'Tensai Ōji no Akaji Kokka Saisei Jutsu Logo.png', // Tensai Ouji no Akaji Kokka Saisei Jutsu
    143653: 'Kimi wa Hōkago Insomnia logo.png', // Kimi wa Houkago Insomnia
    140457: 'Yūsha, Yamemasu logo.png', // Yuusha, Yamemasu
    20812: 'Logo Shirobako.png', // SHIROBAKO
    20981: 'Bakemono no ko The Boy and The Beast logo.png', // Bakemono no Ko
    105932: 'Araburu Kisetsu logo.svg', // Araburu Kisetsu no Otome-domo yo.
    20652: 'Durarara!!x2.png', // Durarara!!×2 Shou
    132473: 'Saihate no Paladin logo.png', // Saihate no Paladin
    136934: 'Mamahaha no Tsurego ga Motokano datta Logo.png', // Mamahaha no Tsurego ga Motokano datta
    99425: 'PROMARE textlogo.svg', // Promare
    175977: 'Shikanoko Nokonoko Koshitantan logo.svg', // Shikanoko Nokonoko Koshitantan
    105914: 'The Helpful Fox Senko-san logo.svg', // Sewayaki Kitsune no Senko-san
    572: 'Nausicaa Logo.svg', // Kaze no Tani no Nausicaä
    156415: 'I Was Reincarnated as the 7th Prince so I Can Take My Time Perfecting My Magical Ability logo.png', // Tensei Shitara Dai Nana Ouji Datta node, Kimamani Majutsu wo Kiwamemasu
    104454: 'Isekai Quartet logo.svg', // Isekai Quartet
    158928: 'Spy × Family Code White logo.svg', // SPY×FAMILY CODE: White
    20646: 'When Supernatural Battles Became Commonplace logo.png', // Inou-Battle wa Nichijou-kei no Naka de
    103302: 'Kono oto tomare! - Anime logo.png', // Kono Oto Tomare!
    530: 'Logo Sailor Moon.png', // Bishoujo Senshi Sailor Moon
    21686: 'Watashi ga Motete Dousunda logo.svg', // Watashi ga Motete Dousunda
    107663: 'Astra Lost in Space logo.png', // Kanata no Astra
    156039: 'Bōshoku no Berserk Logo.png', // Boushoku no Berserk
    99424: 'SSSS. Gridman Logo.svg', // SSSS.GRIDMAN
    141774: 'Ya Boy Kongming English Logo.png', // Paripi Koumei
    180367: 'Witch Watch Anime Logo.svg', // Witch Watch
    20632: 'Aldnoah Zero logo.svg', // Aldnoah.Zero
    116673: 'Burn the Witch Logo.png', // BURN THE WITCH
    144553: 'Saikyō Onmyōji no Isekai Tenseiki logo.png', // Saikyou Onmyouji no Isekai Tenseiki
    10110: 'Mayo Chiki! Logo.png', // Mayo Chiki!
    8937: 'Toaru Majutsu no Index II logo.svg', // Toaru Majutsu no Index II
    97592: 'Demi-chan wa Kataritai logo.svg', // Demi-chan wa Kataritai
    101351: 'Happy Sugar Life logo.svg', // Happy Sugar Life
    21665: 'B The Beginning Logo.svg', // B: The Beginning
    145728: 'Spice and Wolf Merchant Meets The Wise Wolf logo.svg', // Ookami to Koushinryou: MERCHANT MEETS THE WISE WOLF
    101281: 'Carole Tuesday logo.svg', // Carole & Tuesday
    116242: '100-man no Inochi no Ue ni Ore wa Tatte Iru Logo.png', // 100-man no Inochi no Ue ni Ore wa Tatteiru
    110353: 'Deca-Dence logo ja.png', // Deca-Dence
    179966: 'Secrets of the Silent Witch logo.png', // Silent Witch: Chinmoku no Majo no Kakushigoto
    157198: 'Dead Mount Death Play logo.png', // Dead Mount Death Play
    129191: 'Shikkakumon no Saikyō Kenja logo.png', // Shikkakumon no Saikyou Kenja
    145260: 'Kuro no Shōkanshi Logo.png', // Kuro no Shoukanshi
    21851: 'Busou Shoujo Machiavellianism logo.svg', // Busou Shoujo Machiavellianism
    173694: 'Failure Frame Anime logo.png', // Hazure Waku no [Joutai Ijou Skill] de Saikyou ni Natta Ore ga Subete wo Juurin Suru made
    21188: 'Saijaku Muhai no Bahamut logo.png', // Saijaku Muhai no Bahamut
    101316: 'Iroduku The World in Colors Logo.png', // Irozuku Sekai no Ashita kara
    163623: 'Giji Harem logo.png', // Giji Harem
    20483: 'Mikakunin de Shinkōkei logo.png', // Mikakunin de Shinkoukei
    21220: 'Boruto Naruto the Movie logo.png', // BORUTO: NARUTO THE MOVIE
    199547: 'MARRIAGETOXIN anime logo.png', // MARRIAGETOXIN
    148969: 'Kubo-san wa Mob wo Yurusanai logo.png', // Kubo-san wa Mob wo Yurusanai
    108617: 'Somali to Mori logo.svg', // Somali to Mori no Kamisama
    97880: 'Code Geass Lelouch of the Re;surrection logo.png', // Code Geass: Fukkatsu no Lelouch
    106240: 'Hello World Movie (Wordmark) Logo.png', // HELLO WORLD
    162896: 'The Elusive Samurai logo.png', // Nige Jouzu no Wakagimi
    154967: 'Seishun Buta Yarō wa Odekake Sister no Yume wo Minai logo.png', // Seishun Buta Yarou wa Odekake Sister no Yume wo Minai
    98384: 'Bungo Stray Dogs - Dead Apple logo.png', // Bungou Stray Dogs: DEAD APPLE
    151040: 'TRIGUN STAMPEDE logo.svg', // TRIGUN STAMPEDE
    20555: 'When Marnie Was There logo.png', // Omoide no Marnie
    166617: 'Fate strange Fake anime logo.svg', // Fate/strange Fake
    10721: 'Mawaru-Penguindrum.svg', // Mawaru Penguindrum
    116605: 'Date A Live IV logo.svg', // Date A Live IV
    467: 'Ghost in the Shell Stand Alone Complex logo.png', // Koukaku Kidoutai: STAND ALONE COMPLEX
    440: 'Revolutionary Girl Utena logo 20170127.svg', // Shoujo Kakumei Utena
    235: 'Detective Conan logo.svg', // Meitantei Conan
  };

  function syncNavHeight() {
    const h = document.querySelector('#nav')?.offsetHeight;
    if (h && h >= 50) document.documentElement.style.setProperty('--af-topnav', h + 'px');
  }
  syncNavHeight();
  window.addEventListener('resize', syncNavHeight);

  function ensureStageBg() {
    if (inFrame || document.getElementById('af-stage-bg')) return;
    const bg = document.createElement('div');
    bg.id = 'af-stage-bg';
    document.body.appendChild(bg);
  }
  ensureStageBg();
  document.head.appendChild(Object.assign(document.createElement('link'), {
    rel: 'stylesheet',
    href: 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;600;700&family=Gaegu:wght@400;700&family=Inter:wght@400;600;700&family=Mali:wght@400;600;700&family=Patrick+Hand&family=Roboto:wght@400;500;700&family=Yomogi&display=swap'
  }));

  /* =========================================================================
     AWC (ANIME WATCHING CLUB) STATS FETCHER
     ========================================================================= */
  const awcCache = new Map();
  const gmGet = url => new Promise(resolve => {
    if (typeof GM_xmlhttpRequest !== 'function') return resolve(null);
    GM_xmlhttpRequest({
      method: 'GET',
      url,
      headers: { accept: 'application/json,text/html,*/*' },
      onload: res => resolve(res.status === 200 ? res.responseText : null),
      onerror: () => resolve(null)
    });
  });

  function extractAwcStats(raw, username) {
    if (!raw) return null;
    const uEsc = username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const objRe = new RegExp(`\\{"name"\\s*:\\s*"${uEsc}"[^}]*\\}`, 'i');
    const hit = raw.match(objRe)?.[0];
    if (hit) {
      try {
        const d = JSON.parse(hit);
        return {
          pos: d.place != null ? `#${d.place}` : '—',
          pts: d.points != null ? `${d.points} pts` : '0 pts',
          rank: d.rank || 'Challenger'
        };
      } catch {}
    }
    return null;
  }

  function fetchAwc(username) {
    const key = username.toLowerCase();
    if (awcCache.has(key)) return awcCache.get(key);
    const enc = encodeURIComponent(username);
    const urls = [
      `https://awc.moe/api/challenger/${enc}`,
      `https://awc.moe/api/v1/challenger/${enc}`,
      `https://api.awc.moe/challenger/${enc}`,
      `https://awc.moe/challenger/${enc}`
    ];
    const p = (async () => {
      for (const u of urls) {
        const raw = await gmGet(u);
        const parsed = extractAwcStats(raw, username);
        if (parsed) return parsed;
      }
      return null;
    })();
    awcCache.set(key, p);
    return p;
  }

  /* =========================================================================
     SHARED STUDIO LOGO PIPELINE
     ========================================================================= */
  const MY_LOGOS = {};
  const logoCache = (() => { try { return JSON.parse(localStorage.getItem('af-logos')) || {}; } catch { return {}; } })();
  const logoRequests = new Map();
  const same = (a, b) => a.toLowerCase().replace(/[^a-z0-9]/g, '') === b.toLowerCase().replace(/[^a-z0-9]/g, '');
  let lastBusy = 0; // when a site last said that it had enough requests for now
  async function getJson(url) {
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(url);
      if (r.ok) return r.json();
      if (r.status === 429) lastBusy = Date.now();
      if (attempt === 2 || (r.status !== 429 && r.status < 500)) throw new Error(r.status);
      await new Promise(done => setTimeout(done, 900 * (attempt + 1)));
    }
  }

  async function fromWikidata(name) {
    const api = 'https://www.wikidata.org/w/api.php?format=json&origin=*&';
    const hits = (await getJson(api + 'action=wbsearchentities&language=en&type=item&limit=7&search=' + encodeURIComponent(name))).search
      .filter(h => /studio|animation|anime|company/i.test(h.description ?? ''));
    if (!hits.length) return '';
    const found = (await getJson(api + 'action=wbgetentities&props=claims&ids=' + hits.map(h => h.id).join('|'))).entities;
    const file = hits.map(h => found[h.id]?.claims?.P154?.[0]?.mainsnak?.datavalue?.value).find(Boolean);
    return file ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=300` : '';
  }
  async function fromJikanProducer(name) {
    const hits = (await getJson('https://api.jikan.moe/v4/producers?limit=5&q=' + encodeURIComponent(name))).data;
    const url = hits.find(p => p.titles.some(t => same(t.title, name)))?.images?.jpg?.image_url ?? '';
    return /company_no_picture|questionmark/.test(url) ? '' : url;
  }
  async function findStudioLogo(name) {
    if (MY_LOGOS[name]) return MY_LOGOS[name];
    if (logoCache[name]) return logoCache[name];
    let url = '';
    for (const fn of [() => fromWikidata(name), () => fromJikanProducer(name)]) {
      try { url = await fn(); } catch {}
      if (url) break;
    }
    if (url) { logoCache[name] = url; try { localStorage.setItem('af-logos', JSON.stringify(logoCache)); } catch {} }
    return url;
  }
  function getStudioLogo(name) {
    if (!logoRequests.has(name)) logoRequests.set(name, findStudioLogo(name));
    return logoRequests.get(name);
  }

  /* =========================================================================
     PART 1: SETTINGS, PALETTES & OVERVIEW DECK
     ========================================================================= */
  const store = {
    get: (k, d) => { try { return localStorage.getItem('af-' + k) ?? d; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem('af-' + k, v); } catch { alert('Too large to save; it will reset on refresh.'); } }
  };
  let currentPhoto = store.get('photo', '');
  function applySettings(photo = currentPhoto) {
    currentPhoto = photo;
    const r = document.documentElement;
    r.dataset.afPalette = store.get('palette', 'orange');
    r.dataset.afFont = store.get('font', 'default');
    r.dataset.afSeam = store.get('seam', 'on');
    r.dataset.afHasPhoto = photo ? '1' : '0';
    const op = Number(store.get('cardOpacity', '96'));
    r.style.setProperty('--af-card-alpha', (Math.max(0, Math.min(100, isNaN(op) ? 96 : op)) / 100).toFixed(2));
    r.style.setProperty('--af-photo', photo ? `url("${photo.replace(/"/g, '%22')}")` : 'none');
    r.style.setProperty('--af-blur', store.get('blur', '8') + 'px');
    // all text is sized from the page's base size, so scaling that scales every font
    r.style.removeProperty('font-size');
    r.dataset.afBold = store.get('bold', 'off');
    const size = Number(store.get('size', '100')) || 100;
    if (size !== 100) r.style.setProperty('font-size', parseFloat(getComputedStyle(r).fontSize) * size / 100 + 'px', 'important');
    window.dispatchEvent(new Event('resize')); // text changed size: everything that measures it looks again
  }
  // Colors can ease from one to the next but gradients can't, so some themes used to snap. Crossfading a picture of the page treats them all alike.
  function fadeSettings(photo) {
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return applySettings(photo);
    const r = document.documentElement;
    const fade = document.startViewTransition(() => {
      r.classList.add('af-swap');  // parts with their own color easing would lag behind the crossfade
      applySettings(photo);
      r.offsetWidth;
      requestAnimationFrame(() => requestAnimationFrame(() => r.classList.remove('af-swap')));
    });
    fade.ready.catch(() => {}); fade.finished.catch(() => {}).then(() => r.classList.remove('af-swap'));
  }
  applySettings();
  window.addEventListener('load', () => applySettings());
  window.addEventListener('storage', ev => {
    if (ev.key === 'af-palette' || ev.key === 'af-font') fadeSettings();
    else if (/^af-(photo|blur|cardOpacity|seam|size|bold)$/.test(ev.key)) applySettings(store.get('photo', ''));
  });

  let apiTimes = [], apiSlowUntil = 0; // for the live feed: how busy AniList's request limit is
  async function gql(query, variables, schema = 'default', retried = false) { // 'internal' is what AniList's own pages use for submissions
    apiTimes = apiTimes.slice(-60); apiTimes.push(Date.now());
    const res = await fetch('/graphql', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        schema,
        'x-csrf-token': pageWin.al_token ?? ''
      },
      body: JSON.stringify({ query, variables })
    });
    if (res.status === 429) apiSlowUntil = Date.now() + 300000;
    if (res.status === 429 && !retried) { // AniList's rate limit: wait as long as it asks, then try once more
      await new Promise(done => setTimeout(done, Math.min(65, Number(res.headers.get('retry-after')) || 30) * 1000));
      return gql(query, variables, schema, true);
    }
    const json = await res.json();
    if (json.errors) throw new Error(json.errors[0].message);
    return json.data;
  }

  let toastTimer;
  function toast(text) {
    if (inFrame) return window.top.postMessage({ afToast: text }, location.origin);
    let t = document.querySelector('.af-toast');
    if (!t) document.body.appendChild(t = Object.assign(document.createElement('div'), { className: 'af-toast' })).setAttribute('role', 'status');
    t.textContent = text;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), 5500);
  }

  /* ---- the profile box: the notification button; Follow, Block and Report on other people's ---- */
  const isMe = name => !!name && name.toLowerCase() === myName().toLowerCase();
  const svg = path => `<svg viewBox="0 0 24 24">${path}</svg>`;
  const BOX_ICONS = {
    bell: '<path class="fill" transform="translate(0 -.25)" d="M12 2a2 2 0 0 0-2 2v.6A7 7 0 0 0 5 11v5l-2 3h18l-2-3v-5a7 7 0 0 0-5-6.400V4a2 2 0 0 0-2-2zM9.500 20a2.500 2.500 0 0 0 5 0z"/>', // the one on activity cards
    follow: '<g class="fill"><circle cx="9.500" cy="8" r="5"/><path d="M3.500 21v-2.500a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5V21z"/></g><path d="M19 3v7M15.500 6.500h7"/>',
    unfollow: '<g class="fill"><circle cx="9.500" cy="8" r="5"/><path d="M3.500 21v-2.500a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5V21z"/></g><path d="M16.500 4l5 5M21.500 4l-5 5"/>',
    block: '<path class="fill" d="M8.300 3h7.400L21 8.300v7.400L15.700 21H8.300L3 15.700V8.300z"/>',
    report: '<path class="fill" d="M10.600 2.500h2.800a1.200 1.200 0 0 1 1.200 1.300l-.8 10a1.100 1.100 0 0 1-1.100 1h-1.400a1.100 1.100 0 0 1-1.100-1l-.8-10a1.200 1.200 0 0 1 1.200-1.300z"/><circle class="fill" cx="12" cy="19.200" r="2.300"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'
  };

  // Unread notifications. The number comes from AniList's own badge in the top bar (still there, just hidden) the moment that
  // changes, and from a count asked for on every page load, on coming back to the tab, and twice a minute. Shared between tabs.
  const unread = () => store.get('notify', 'on') === 'on' ? Number(store.get('unread', '0')) || 0 : 0;
  function paintUnread() {
    const n = unread(), label = n > 99 ? '99+' : String(n || '');
    document.querySelectorAll('.af-count').forEach(el => {
      if (el.textContent !== label) el.textContent = label;
      if (el.hidden === !!n) el.hidden = !n;
    });
  }
  const setUnread = n => { store.set('unread', n); paintUnread(); };
  let counting = false;
  async function checkUnread(now = false) {
    if (counting || !myName() || document.hidden || store.get('notify', 'on') !== 'on') return;
    if (now !== true && Date.now() - Number(store.get('unread-at', '0')) < 28000) return;
    counting = true;
    try {
      const n = (await gql('{Viewer{unreadNotificationCount}}')).Viewer?.unreadNotificationCount;
      if (n != null) { setUnread(n); store.set('unread-at', Date.now()); } // after a failure the next round tries again
    } catch {}
    counting = false;
  }
  let ownDot = 0;
  function readOwnDot() {
    const dot = document.querySelector('#nav .notification-dot'), n = dot ? parseInt(dot.textContent, 10) : 0;
    if (Number.isNaN(n) || n === ownDot) return;
    ownDot = n;
    if (n) setUnread(n); else checkUnread(true);
  }
  function syncBell() {
    const bell = document.querySelector('.af-bell'), out = !isMe(parseRoute()?.user); // only beside your own picture
    if (bell && bell.hidden !== out) bell.hidden = out;
  }
  window.addEventListener('storage', ev => { if (ev.key === 'af-unread' || ev.key === 'af-notify') paintUnread(); });
  if (!inFrame) {
    setTimeout(checkUnread, 500, true);
    setInterval(checkUnread, 10000);
    setInterval(readOwnDot, 1000);
    document.addEventListener('visibilitychange', () => checkUnread(true));
    if (/^\/notifications/.test(location.pathname)) setTimeout(checkUnread, 4000, true); // opening that page marks them as read
  }

  let person = null; // whoever's profile box this is, unless it's yours: { name, id, isFollowing, isFollower, isBlocked }
  function paintPerson() {
    const head = document.querySelector('.af-sb-head'), follow = head?.querySelector('[data-box="follow"]');
    if (!head) return;
    head.classList.toggle('is-other', !!person);
    head.classList.toggle('is-fan', !!person?.isFollower);
    if (!person || !follow) return;
    const to = person.isFollowing ? 'unfollow' : 'follow';
    if (follow.dataset.icon !== to) { follow.dataset.icon = to; follow.innerHTML = svg(BOX_ICONS[to]); }
    follow.setAttribute('aria-label', `${person.isFollowing ? 'Unfollow' : 'Follow'} ${person.name}`);
    const block = head.querySelector('[data-box="block"]');
    block.dataset.tip = person.isBlocked ? 'Unblock' : 'Block';
    block.setAttribute('aria-label', `${block.dataset.tip} ${person.name}`);
    block.classList.toggle('on', !!person.isBlocked);
  }
  async function loadPerson(name) {
    try {
      const u = (await gql('query($n:String){User(name:$n){id isFollowing isFollower isBlocked}}', { n: name })).User;
      // AniList's isFollower also says yes for people who don't follow you, so your own list of followers decides.
      // Only when that list is too long to load whole is AniList's word taken for the rest
      const fans = await socData(myName()).then(me => people(me, 'followers')).catch(() => ({ list: [], more: false }));
      u.isFollower = fans.list.some(p => p.id === u.id) || (fans.more && u.isFollower);
      if (clean(document.querySelector('.af-sb-head > h1')) !== name) return; // went to someone else meanwhile
      person = { name, ...u };
      paintPerson();
      const todo = JSON.parse(sessionStorage.getItem('af-box') ?? 'null');
      if (todo && !inFrame && todo.name === name) { sessionStorage.removeItem('af-box'); nativeUserMenu(todo.act); }
    } catch {}
  }
  async function toggleFollow() {
    const p = person;
    if (!p || p.busy) return;
    p.busy = true; p.isFollowing = !p.isFollowing; paintPerson();
    try {
      const now = (await gql('mutation($id:Int){ToggleFollow(userId:$id){id isFollowing}}', { id: p.id })).ToggleFollow;
      if (now) p.isFollowing = !!now.isFollowing;
    } catch (err) { p.isFollowing = !p.isFollowing; toast('AniList said: ' + err.message); }
    p.busy = false; paintPerson();
  }
  // AniList has no public request for these two, so they press the options in its own (hidden) menu on the profile
  async function nativeUserMenu(act) {
    const find = () => [...document.querySelectorAll('.el-dropdown-menu')].map(m => [...m.querySelectorAll('.el-dropdown-menu__item')])
      .find(items => items.some(i => /\bblock/i.test(clean(i))))?.find(i => (act === 'block' ? /\b(un)?block/i : /\breport/i).test(clean(i)));
    let item;
    for (let i = 0; i < 30 && !(item = find()); i++) {
      if (i % 10 === 4) { // some menus are only built once they are opened
        const menu = document.querySelector('.user .header-wrap .el-dropdown'), opener = menu?.querySelector('.el-dropdown-selfdefine') ?? menu?.firstElementChild;
        opener?.dispatchEvent(new MouseEvent('mouseenter')); opener?.click();
      }
      await new Promise(r => setTimeout(r, 150));
    }
    if (!item) return toast(`Could not find AniList's ${act === 'block' ? 'Block' : 'Report'} option on this profile`);
    item.click();
    if (act === 'block' && person) { const { name } = person; setTimeout(loadPerson, 2000, name); setTimeout(loadPerson, 6000, name); }
  }
  function pressBox(act) {
    if (act === 'follow') return toggleFollow();
    if (!person || (act === 'block' && !person.isBlocked && !confirm(`Block ${person.name}?`))) return;
    if (!inFrame) return nativeUserMenu(act);
    // the framed sidebar is too narrow for AniList's own windows, so their profile opens first
    sessionStorage.setItem('af-box', JSON.stringify({ name: person.name, act }));
    window.top.location.assign(userUrl(person.name));
  }
  function fillBox(head, name) {
    const me = myName(), key = name + '|' + me;
    if (head.dataset.box === key) return;
    head.dataset.box = key;
    person = null;
    head.querySelectorAll('.af-rel, .af-acts').forEach(el => el.remove());
    const wrap = head.querySelector('.af-av-wrap');
    if (me && !isMe(name)) {
      wrap.insertAdjacentHTML('beforeend', '<span class="af-rel"><button type="button" class="af-av-btn" data-box="follow"></button><span class="af-fan">Follows You</span></span>');
      head.insertAdjacentHTML('beforeend', `<div class="af-acts"><button type="button" data-box="block">${svg(BOX_ICONS.block)}</button><button type="button" data-box="report" data-tip="Report" aria-label="Report">${svg(BOX_ICONS.report)}</button></div>`);
      loadPerson(name);
    }
    paintPerson();
  }
  // the header's own Follow and Follows You labels: the profile box has them now
  function hideFollowLabels() {
    document.querySelectorAll('.user .header-wrap :is(div, span, button, a):not([data-af-moved])').forEach(el => {
      if (/^(follow|following|follows you|mutual)$/i.test(clean(el))) el.dataset.afMoved = '';
    });
  }

  const awcHtml = s => s
    ? `<span class="af-awc-rank">${esc(s.rank)}</span><span class="af-awc-pos">${esc(s.pos)}</span><span class="af-awc-pts">${esc(s.pts)}</span>`
    : '<span class="af-awc-none">NO AWC PROFILE</span>';

  function syncProfileHead() {
    const av = document.querySelector('.user .header-wrap img.avatar');
    const nm = document.querySelector('.user .header-wrap h1.name');
    if (!av || !nm) return;
    let head = document.querySelector('.af-sb-head');
    if (!head) {
      head = document.createElement('div');
      head.className = 'af-sb-head';
      head.innerHTML = `<div class="af-av-wrap">
          <div class="af-av-flip">
            <div class="af-av-inner">
              <div class="af-av-front"><img></div>
              <div class="af-av-back"><span class="af-awc-none">Loading…</span></div>
            </div>
          </div>
          <a class="af-awc-btn" target="_blank" rel="noopener" data-tip="Open AWC.moe profile" aria-label="Open AWC.moe profile">
            <svg viewBox="0 0 24 24"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
          </a>
        </div><h1></h1>`;
      head.querySelector('.af-av-flip').addEventListener('click', ev => ev.currentTarget.classList.toggle('flipped'));
      head.addEventListener('click', ev => { const b = ev.target.closest('[data-box]:is(button)'); if (b) pressBox(b.dataset.box); });
      document.body.appendChild(head);
      // the scrolling part below starts exactly where this ends, also when the font size changes or a bio spoiler opens
      new ResizeObserver(() => {
        const h = Math.floor(head.getBoundingClientRect().height);
        if (h > 100) document.documentElement.style.setProperty('--af-sb-top', h + 'px');
      }).observe(head, { box: 'border-box' });
    }
    const img = head.querySelector('.af-av-front img'), h1 = head.querySelector('h1'), awcBtn = head.querySelector('.af-awc-btn');
    if (av.src && img.src !== av.src) img.src = av.src;
    const nameTxt = clean(nm);
    if (nameTxt && h1.textContent !== nameTxt) {
      h1.textContent = nameTxt;
      if (awcBtn) awcBtn.href = `https://awc.moe/challenger/${encodeURIComponent(nameTxt)}`;
      const back = head.querySelector('.af-av-back');
      head.querySelector('.af-av-flip').classList.remove('flipped');
      back.innerHTML = '<span class="af-awc-none">Loading…</span>';
      fetchAwc(nameTxt).then(stats => { if (h1.textContent === nameTxt) back.innerHTML = awcHtml(stats); });
      if (document.documentElement.dataset.afSbOut === '1') {
        requestAnimationFrame(() => delete document.documentElement.dataset.afSbOut);
      }
    }

    if (nameTxt) fillBox(head, nameTxt);
    hideFollowLabels();

    const bio = document.querySelector('.user .overview [data-af="bio"]');
    if (bio && !head.contains(bio)) {
      head.querySelectorAll('[data-af="bio"]').forEach(old => old.remove());
      head.appendChild(bio);
    }

  }

  function kind(el) {
    const text = clean(el);
    if (el.matches('.about') || el.querySelector('.about')) return 'bio';
    if (/^activity history/i.test(text) || el.querySelector('.activity-history')) return 'history';
    if (/^genre overview/i.test(text)) return 'genres';
    if (/total (anime|manga)/i.test(text)) return 'stats';
    if (el.querySelector('.favourite') || /^(anime|manga|characters|staff|studios)\b/i.test(text)) return 'favs';
    return null;
  }

  function fitHistory(panel) {
    panel.querySelectorAll(':scope > :not(.section-header)').forEach(box => {
      if (box.scrollWidth <= box.clientWidth + 1) return;
      const current = parseFloat(box.style.zoom) || 1;
      box.style.zoom = (current * box.clientWidth / box.scrollWidth * 0.96).toFixed(3);
    });
  }

  function decorateGenrePie() {
    const panel = document.querySelector('.user .overview [data-af="genres"]');
    if (!panel || panel.querySelector('.af-genre-pie')) return;
    const box = panel.querySelector(':scope > :not(.section-header)');
    if (!box) return;
    const genreEls = [...box.querySelectorAll('.genre')];
    if (!genreEls.length) return;

    const FALLBACK = ['#68d639', '#02a9ff', '#9256f3', '#f779a4', '#e85d75', '#f79a63'];
    const items = genreEls.map((el, i) => {
      const nameEl = el.querySelector('.name');
      const amtEl = el.querySelector('.amount');
      const name = clean(nameEl) || `Genre ${i + 1}`;
      const count = parseInt(clean(amtEl).replace(/[^0-9]/g, ''), 10) || 0;
      const bg = nameEl ? getComputedStyle(nameEl).backgroundColor : '';
      const color = (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') ? bg : FALLBACK[i % FALLBACK.length];
      return { name, count, color };
    }).filter(x => x.count > 0);
    if (!items.length) return;

    const total = items.reduce((s, x) => s + x.count, 0);
    const R = 42, C = 2 * Math.PI * R;
    let offset = 0;
    const arcs = items.map((it, i) => {
      const len = (it.count / total) * C;
      const arc = `<circle class="af-g-slice" data-idx="${i}" data-lbl="${esc(it.name)}" data-val="${Math.round(it.count / total * 100)}% (${it.count})" cx="56" cy="56" r="${R}" fill="none" stroke="${it.color}" stroke-width="18" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"></circle>`;
      offset += len;
      return arc;
    }).join('');

    const pie = document.createElement('div');
    pie.className = 'af-genre-pie';
    pie.innerHTML = `<svg viewBox="0 0 112 112">${arcs}</svg><div class="af-genre-legend">${items.map((it, i) =>
      `<div class="af-genre-row" data-idx="${i}"><span class="af-genre-dot" style="background:${it.color}"></span><span class="af-genre-name">${esc(it.name)}</span><span class="af-genre-cnt">${it.count}</span></div>`
    ).join('')}</div>`;
    box.style.display = 'none';
    box.after(pie);
  }

  // ---- hover text shared by the sidebar pie, stats pies and stats charts ----
  const TIP_ON = '.af-g-slice, .st-slice, .st-pt', LEGEND = '.af-genre-row, .st-pie-row';
  let tip = null;
  const hideTip = () => tip?.classList.remove('on');
  function moveTip(x, y) {
    const half = tip.offsetWidth / 2 + 8;
    // the framed sidebar is only as wide as the sidebar itself
    const right = inFrame ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--af-sb')) || 380 : innerWidth;
    tip.style.left = Math.max(half, Math.min(right - half, x)) + 'px';
    tip.style.top = y + 'px';
  }
  // beside the pointer, or under a bar, whose legend is above it
  const besidePointer = (ev, hit) => moveTip(ev.clientX, hit.matches('.md-bar *') ? hit.getBoundingClientRect().bottom + tip.offsetHeight + 24 : ev.clientY - 8);
  document.addEventListener('mouseover', ev => {
    document.querySelectorAll('.lit').forEach(s => s.classList.remove('lit'));
    const row = ev.target.closest?.(LEGEND);
    if (row) row.closest('.af-genre-pie, .st-pie-card, .md-chart')?.querySelector(`.md-bar .st-slice[data-idx="${row.dataset.idx}"], circle[data-idx="${row.dataset.idx}"]`)?.classList.add('lit');
    const hit = ev.target.closest?.(TIP_ON);
    if (!hit) return hideTip();
    tip ??= document.body.appendChild(Object.assign(document.createElement('div'), { id: 'af-tip' }));
    tip.innerHTML = `<span>${esc(hit.dataset.lbl)}</span><b>${esc(hit.dataset.val)}</b>`;
    if (hit.matches('.st-pt')) {
      const r = hit.getBoundingClientRect();
      moveTip(r.left + r.width / 2, r.top + r.height / 2);
    } else besidePointer(ev, hit);
    tip.classList.add('on');
  });
  document.addEventListener('mousemove', ev => {
    const hit = tip?.classList.contains('on') && ev.target.closest?.('.af-g-slice, .st-slice');
    if (hit) besidePointer(ev, hit);
  });
  document.documentElement.addEventListener('mouseleave', hideTip);

  function upgradeCover(cover) {
    const bg = cover.style.backgroundImage;
    const m = bg.match(/url\(["']?([^"')]+)["']?\)/);
    if (!m || cover.dataset.afHi === m[1] || !/\/cover\/(small|medium)\//.test(m[1])) return;
    cover.dataset.afHi = m[1];
    const bigUrl = m[1].replace(/\/cover\/(small|medium)\//, '/cover/large/');
    const probe = new Image();
    probe.onload = () => { if (cover.isConnected && cover.dataset.afHi === m[1]) cover.style.backgroundImage = `url("${bigUrl}")`; };
    probe.src = bigUrl;
  }

  function updateOverview() {
    syncNavHeight();
    document.querySelectorAll('.user .overview > .section > *').forEach(el => {
      const k = kind(el);
      if (!k) return;
      if (el.dataset.af !== k) el.dataset.af = k;
      if (k === 'history') fitHistory(el);
    });
    syncProfileHead();
    decorateGenrePie();
    document.querySelectorAll('.user .activity-entry .cover').forEach(upgradeCover);
  }

  const SMOOTH = 140, SEL = '.user .activity-feed';
  let feed = null, pos = 0, target = 0, last = 0, running = false, idle, lastLoad = 0;
  const cards = f => [...f.querySelectorAll(':scope > .activity-entry, :scope > .af-compose')];
  const centerOf = (f, c) => c.offsetLeft + c.offsetWidth / 2 - f.clientWidth / 2;
  const nearest = (f, x) => cards(f).reduce((best, c, i, all) =>
    Math.abs(centerOf(f, c) - x) < Math.abs(centerOf(f, all[best]) - x) ? i : best, 0);

  function frame(now) {
    if (!feed?.isConnected) { running = false; return; }
    const dt = Math.min(now - last, 50);
    last = now;
    pos += (target - pos) * (1 - Math.exp(-dt / SMOOTH));
    feed.scrollLeft = pos;
    if (feed.scrollLeft + feed.clientWidth > feed.scrollWidth - 600 && Date.now() - lastLoad > 1500) {
      const btn = feed.closest('.activity-feed-wrap')?.querySelector('.load-more');
      if (btn) { lastLoad = Date.now(); btn.click(); }
    }
    if (Math.abs(target - pos) > 0.5) requestAnimationFrame(frame);
    else { feed.scrollLeft = target; running = false; }
  }
  function glide(f, x) {
    if (feed !== f || !running) { feed = f; pos = f.scrollLeft; }
    target = Math.max(0, Math.min(f.scrollWidth - f.clientWidth, x));
    if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  }
  const glideBy = (f, dx) => glide(f, (running && feed === f ? target : f.scrollLeft) + dx);
  // cards were added or removed on the left: shift along with them, also in the middle of a glide
  function nudge(f, dx) { f.scrollLeft += dx; if (feed === f && running) { pos += dx; target += dx; } }
  function moveOverview(dir) {
    const f = document.querySelector(SEL);
    if (!f) return;
    const all = cards(f);
    const i = nearest(f, running && feed === f ? target : f.scrollLeft);
    const next = all[Math.max(0, Math.min(all.length - 1, i + dir))];
    if (next) glide(f, centerOf(f, next));
  }

  document.addEventListener('wheel', e => {
    if (document.querySelector('[data-af-focus]')) return;
    const f = e.target.closest?.(SEL);
    if (!f || e.ctrlKey || document.documentElement.dataset.afView) return;
    const inner = e.target.closest('.activity-markdown, .activity-replies, textarea');
    if (inner && inner.scrollHeight > inner.clientHeight) return;
    e.preventDefault();
    const raw = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    const from = running && feed === f ? target : f.scrollLeft;
    glide(f, from + raw * (e.deltaMode === 1 ? 40 : 1) * 1.2);
    clearTimeout(idle);
    idle = setTimeout(() => {
      const c = cards(f)[nearest(f, target)];
      if (c) glide(f, centerOf(f, c));
    }, 220);
  }, { passive: false });

  const CHEVRON = '<svg class="chev" viewBox="0 0 12 8"><path d="M1 1.5l5 5 5-5"/></svg>';
  const FONT_PREVIEW = {
    helvetica: '"Helvetica Neue", Helvetica, Arial, sans-serif', roboto: '"Roboto", sans-serif', inter: '"Inter", sans-serif', dmsans: '"DM Sans", sans-serif',
    inkfree: '"Ink Free", "Segoe Print", cursive', yomogi: 'Yomogi', gaegu: 'Gaegu', mali: 'Mali', patrick: '"Patrick Hand"'
  };
  const closeSetMenus = () => document.querySelectorAll('.af-set-menu').forEach(m => { m.hidden = true; });
  function themeDropdown(select) {
    const dd = document.createElement('div');
    dd.className = 'af-set-dd';
    dd.innerHTML = `<button type="button" class="af-set-pick"><span></span>${CHEVRON}</button><div class="af-set-menu" hidden></div>`;
    const [pick, menu] = dd.children;
    const font = (el, v) => { if (select.dataset.afSet === 'font') el.style.setProperty('font-family', FONT_PREVIEW[v] ?? '"Segoe UI", sans-serif', 'important'); };
    const sync = () => {
      pick.firstChild.textContent = select.selectedOptions[0]?.text ?? '';
      font(pick, select.value);
      [...menu.children].forEach(b => b.classList.toggle('on', b.dataset.v === select.value));
    };
    for (const o of select.options) {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: o.text });
      b.dataset.v = o.value;
      font(b, o.value);
      b.onclick = e => { e.preventDefault(); e.stopPropagation(); select.value = o.value; select.onchange(); menu.hidden = true; sync(); };
      menu.appendChild(b);
    }
    pick.onclick = e => {
      e.preventDefault(); e.stopPropagation();
      const open = menu.hidden;
      closeSetMenus();
      menu.hidden = !open;
    };
    select.style.display = 'none';
    select.after(dd);
    sync();
  }
  document.addEventListener('click', closeSetMenus);

  function addSettings() {
    ensureStageBg();
    if (inFrame || document.querySelector('.af-gear')) return;
    const gear = document.createElement('button');
    gear.className = 'af-gear';
    gear.type = 'button';
    gear.innerHTML = svg(BOX_ICONS.gear);
    gear.dataset.tip = 'Deck Settings';
    gear.setAttribute('aria-label', 'Deck Settings');
    const bell = document.createElement('a');
    bell.className = 'af-bell';
    bell.href = '/notifications';
    bell.dataset.tip = 'Notifications';
    bell.setAttribute('aria-label', 'Notifications');
    bell.innerHTML = svg(BOX_ICONS.bell) + '<b class="af-count" hidden></b>';
    const panel = document.createElement('div');
    panel.className = 'af-settings';
    panel.hidden = true;
    panel.innerHTML = `<a class="af-set-btn" href="/settings">AniList Settings</a>
      <label>Theme<select>
        <option value="orange">Orange</option>
        <option value="blue">Blue</option>
        <option value="steel">Steel</option>
        <option value="xbox">Xbox 360</option>
        <option value="yotsuba">Yotsuba&amp;!</option>
        <option value="matrix">AMOLED Matrix</option>
      </select></label>
      <label>Font<select data-af-set="font">
        <option value="default">Default (Segoe UI)</option>
        <option value="helvetica">Helvetica Neue</option>
        <option value="roboto">Roboto</option>
        <option value="inter">Inter</option>
        <option value="dmsans">DM Sans</option>
        <option value="inkfree">Ink Free</option>
        <option value="yomogi">Yomogi</option>
        <option value="gaegu">Gaegu</option>
        <option value="mali">Mali</option>
        <option value="patrick">Patrick Hand</option>
      </select></label>
      <label><span class="af-row">Font size<output></output></span><input type="range" data-af-set="size" min="80" max="140" step="5"></label>
      <label>Card Opacity<input type="range" data-af-set="cardOpacity" min="0" max="100"></label>
      <label class="af-switch">Blur under the banner<input type="checkbox" role="switch" data-af-set="seam"></label>
      <label class="af-switch">Bold text<input type="checkbox" role="switch" data-af-set="bold"></label>
      <label class="af-switch">Notification badge<input type="checkbox" role="switch" data-af-set="notify"></label>
      <label>Background image file<input type="file" accept="image/*"></label>
      <label>…or image link<input type="url" placeholder="https://"></label>
      <label>Blur<input type="range" data-af-set="blur" min="0" max="30"></label>
      <button type="button" class="af-set-btn">Remove background</button>`;
    const select = panel.querySelector('select');
    const field = name => panel.querySelector(`[data-af-set="${name}"]`);
    const size = field('size'), cardOp = field('cardOpacity'), blur = field('blur'), file = panel.querySelector('[type="file"]'), link = panel.querySelector('[type="url"]');
    select.value = store.get('palette', 'orange');
    cardOp.value = store.get('cardOpacity', '96');
    blur.value = store.get('blur', '8');
    const setPhoto = v => { store.set('photo', v); applySettings(v); };
    select.onchange = () => { store.set('palette', select.value); fadeSettings(); };
    const fontSel = panel.querySelector('[data-af-set="font"]');
    fontSel.value = store.get('font', 'default');
    fontSel.onchange = () => { store.set('font', fontSel.value); fadeSettings(); };
    const sizeOut = panel.querySelector('output');
    size.value = store.get('size', '100');
    sizeOut.textContent = size.value + '%';
    size.oninput = () => { sizeOut.textContent = size.value + '%'; store.set('size', size.value); applySettings(); };
    cardOp.oninput = () => {
      store.set('cardOpacity', cardOp.value);
      document.documentElement.style.setProperty('--af-card-alpha', (Number(cardOp.value) / 100).toFixed(2));
    };
    blur.oninput = () => { store.set('blur', blur.value); document.documentElement.style.setProperty('--af-blur', blur.value + 'px'); };
    link.onchange = () => setPhoto(link.value.trim());
    panel.querySelector('button.af-set-btn').onclick = () => setPhoto('');
    file.onchange = async () => {
      if (!file.files[0]) return;
      const img = await createImageBitmap(file.files[0]);
      const k = Math.min(1, 1920 / img.width);
      const c = Object.assign(document.createElement('canvas'), { width: img.width * k, height: img.height * k });
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      setPhoto(c.toDataURL('image/jpeg', 0.85));
    };
    const bold = field('bold');
    bold.checked = store.get('bold', 'off') === 'on';
    bold.onchange = () => { store.set('bold', bold.checked ? 'on' : 'off'); applySettings(); };
    const notify = field('notify');
    notify.checked = store.get('notify', 'on') === 'on';
    notify.onchange = () => { store.set('notify', notify.checked ? 'on' : 'off'); paintUnread(); checkUnread(true); };
    const seam = field('seam');
    seam.checked = store.get('seam', 'on') !== 'off';
    seam.onchange = () => { store.set('seam', seam.checked ? 'on' : 'off'); applySettings(); };
    panel.querySelectorAll('select').forEach(themeDropdown);
    gear.onclick = () => { panel.hidden = !panel.hidden; gear.classList.toggle('on', !panel.hidden); };
    document.body.append(gear, bell, panel);
    syncBell(); paintUnread();
  }

  const STREAK_STEPS = [6, 12, 24, 50, 100, 200, 500, 1000]; // episodes or chapters in one activity
  const streakOf = did => { // "Watched episodes 1 - 12" -> flame tier
    const range = did.match(/(?:watched|rewatched|read|reread)\s+(?:episodes?|chapters?)\s+(\d+)[\s\u2060]*[-–][\s\u2060]*(\d+)/i);
    const count = range ? Math.abs(range[2] - range[1]) + 1 : 0;
    return STREAK_STEPS.filter(s => count >= s).length;
  };
  const tidyAct = s => s.trim().replace(/\s+of$/i, '').replace(/\b(episode|chapter)(?= \d+\s*[-–])/i, '$1s').replace(/(\d)\s*([-–])\s*(?=\d)/, '$1\u00a0\u2060$2\u2060\u00a0'); // ranges never split over two lines
  function decorateCards() {
    document.querySelectorAll('.user .activity-entry > .wrap > .time > :not(.actions)').forEach(el => {
      if (el.matches('.extras-dropdown')) return;
      const keep = el.matches('time, .fa-bell') || el.querySelector('time, .fa-bell') || /ago|now/i.test(el.textContent);
      if (!keep) el.dataset.af = 'junk';
    });
    document.querySelectorAll('.user .activity-entry').forEach(card => {
      const stTxt = clean(card.querySelector('.status'));
      if (/^completed\b/i.test(stTxt)) card.dataset.afCompleted = '1';
      else delete card.dataset.afCompleted;
      const tier = streakOf(stTxt);
      if (!tier) delete card.dataset.afStreak;
      else if (card.dataset.afStreak !== String(tier)) card.dataset.afStreak = tier;
      const cover = card.querySelector('.cover');
      if (!cover) return;
      const titleEl = card.querySelector('.status .title'), actions = card.querySelector(':scope > .wrap .actions');
      if (titleEl && actions) {
        const name = clean(titleEl), at = stTxt.lastIndexOf(name);
        const did = tidyAct(at < 0 ? stTxt : stTxt.slice(0, at));
        let act = actions.querySelector(':scope > .af-act');
        if (!act) {
          act = Object.assign(document.createElement('span'), { className: 'af-act' });
          act.setAttribute('aria-hidden', 'true'); // the full sentence is still in the card for screen readers
          actions.prepend(act);
        }
        if (act.textContent !== did) act.textContent = did;
      }
      let wrap = cover.closest('.af-cover-wrap');
      if (!wrap) {
        wrap = document.createElement('div');
        wrap.className = 'af-cover-wrap';
        cover.before(wrap);
        wrap.appendChild(cover);
      }
      const statusDrop = card.querySelector('.wrap > .list > .el-dropdown, .wrap > .list > .list-editor, .wrap > .list > .details > .el-dropdown');
      if (statusDrop && statusDrop.parentElement !== wrap) {
        statusDrop.dataset.afStatusDrop = '';
        wrap.appendChild(statusDrop);
      }
      if (card.dataset.afCompleted === '1' && !card.dataset.afTiltWired) {
        card.dataset.afTiltWired = '1';
        card.addEventListener('mousemove', ev => {
          if ('afFocus' in card.dataset || !card.dataset.afCompleted) return;
          const r = card.getBoundingClientRect();
          const px = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
          const py = Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height));
          const rx = (0.5 - py) * 14;
          const ry = (px - 0.5) * 16;
          card.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
          card.style.setProperty('--my', (py * 100).toFixed(1) + '%');
          const wrap = card.querySelector(':scope > .wrap');
          if (wrap) wrap.style.transform = `rotateX(${rx.toFixed(1)}deg) rotateY(${ry.toFixed(1)}deg) scale(1.02)`;
        });
        card.addEventListener('mouseleave', () => {
          const wrap = card.querySelector(':scope > .wrap');
          if (wrap) wrap.style.transform = '';
        });
      }
    });
    fitTitles();
  }

  // Long titles shrink until they fit in the space of two full-size lines (smaller text can use three or four)
  const fitted = new WeakMap();
  let fitRound = 0;
  function fitTitles(again = false) {
    if (again) fitRound++;
    document.querySelectorAll('.user .activity-entry:not([data-af-focus]) .status .title, #af-home .hm-title, #af-media .hm-title').forEach(t => {
      const width = t.clientWidth, key = `${fitRound}|${width}|${t.closest('.activity-entry, .hm-card').dataset.afStreak ?? ''}|${t.textContent}`;
      if (!width || fitted.get(t) === key) return;
      fitted.set(t, key);
      t.style.setProperty('transition', 'none', 'important'); // AniList animates links, size included: without this we would measure the old size
      t.style.fontSize = ''; t.style.webkitLineClamp = 'none';
      const css = getComputedStyle(t), pad = parseFloat(css.paddingTop), base = parseFloat(css.fontSize), room = base * 2.36 + 1;
      let size = base;
      while (t.scrollHeight - pad > room && size > base * 0.4) t.style.fontSize = (size -= base * 0.04) + 'px';
      t.style.webkitLineClamp = Math.max(2, Math.floor(room / (size * 1.18)));
    });
  }
  let fitTimer;
  const refit = () => { clearTimeout(fitTimer); fitTimer = setTimeout(() => fitTitles(true), 120); };
  window.addEventListener('resize', refit);
  document.fonts?.addEventListener?.('loadingdone', refit);

  const ICONS = {
    overview: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>',
    'anime list': '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9l5 3-5 3z"/>',
    'manga list': '<path d="M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zv14"/>',
    favorites: '<path d="M12 20S3 14.500 3 8.500A4.500 4.500 0 0 1 12 6a4.500 4.500 0 0 1 9 2.500C21 14.500 12 20 12 20z"/>',
    stats: '<path d="M5 20v-8M12 20V4M19 20v-11"/>',
    social: '<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M18 14a6 6 0 0 1 3 6"/>',
    reviews: '<path d="M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"/>',
    submissions: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>'
  };

  function syncNavHighlight() {
    const view = (inFrame ? window.top.document.documentElement.dataset.afView : document.documentElement.dataset.afView) || 'OVERVIEW';
    document.querySelectorAll('.af-nav button').forEach(b => {
      const on = viewOfTab(b.dataset.tip.toLowerCase()) === view;
      b.classList.toggle('on', on);
    });
    if (!inFrame) {
      document.querySelectorAll('#af-side iframe').forEach(f => {
        try { f.contentWindow?.postMessage({ afSyncNav: true }, location.origin); } catch {}
      });
    }
  }

  function addNavButtons() {
    const head = document.querySelector('.af-sb-head');
    const links = [...document.querySelectorAll('.user .nav-wrap .link')];
    if (!head || !links.length) return;
    let bar = head.querySelector('.af-nav');
    if (bar && bar.children.length === links.length) { syncNavHighlight(); return; }
    bar?.remove();
    bar = document.createElement('div');
    bar.className = 'af-nav';
    links.forEach(link => {
      const name = clean(link), low = name.toLowerCase();
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.tip = name; b.setAttribute('aria-label', name);
      b.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[low] ?? '<circle cx="12" cy="12" r="7"/>'}</svg>`;
      b.onclick = ev => {
        const u = parseRoute()?.user, view = viewOfTab(low);
        if (!u) return;
        ev.preventDefault(); ev.stopPropagation();
        if (inFrame) {
          if (view && view !== 'OVERVIEW') window.top.postMessage({ afNav: view, user: u }, location.origin);
          else window.top.location.assign(userUrl(u, view ? '' : low.replace(/\s+/g, '')));
        } else if (view) switchSpace(u, view, true);
        else { closeAllDecks(); link.click(); }
      };
      bar.appendChild(b);
    });
    const h1 = head.querySelector('h1');
    if (h1) h1.after(bar);
    else head.appendChild(bar);
    syncNavHighlight();
    syncProfileHead();
  }

  function decorateFavoriteStudios() {
    document.querySelectorAll('.user .overview [data-af="favs"]').forEach(block => {
      const links = [...block.querySelectorAll('a[href*="/studio/"]')];
      if (!links.length) return;
      const box = links[0].parentElement;
      if (box) box.dataset.afStudios = '';
      links.forEach(link => {
        if (link.dataset.afLogoDone) return;
        const name = clean(link);
        if (!name) return;
        link.dataset.afLogoDone = '1';
        getStudioLogo(name).then(url => {
          if (!url || !link.isConnected) return;
          const img = new Image(); img.alt = img.title = name;
          img.onload = () => link.replaceChildren(img);
          img.src = url;
        });
      });
    });
  }

  // timestamps say the exact day and time, in our own hover style instead of the browser's
  const fullTime = d => d.toLocaleString([], { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  document.addEventListener('mouseover', ev => {
    const t = ev.target.closest?.('.user .activity-entry time');
    if (!t) return;
    const d = new Date(t.dateTime || NaN), tip = isNaN(d) ? t.title : fullTime(d);
    if (tip) { t.dataset.tip = tip; t.removeAttribute('title'); }
  });

  const isReplyButton = a => a.matches('.replies') || a.querySelector('.fa-comments, [data-icon="comments"]');
  function addOverlay(wrap) {
    const backdrop = document.createElement('div');
    backdrop.className = 'af-backdrop';
    backdrop.onclick = closeFocus;
    const closeBtn = document.createElement('button');
    closeBtn.className = 'af-close';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    closeBtn.onclick = closeFocus;
    wrap.append(backdrop, closeBtn);
  }
  function openFocus(card) {
    const wrap = card.closest('.activity-feed-wrap');
    const spacer = document.createElement('div');
    spacer.className = 'af-spacer';
    card.before(spacer);
    card.dataset.afFocus = '';
    addOverlay(wrap);
  }
  function closeFocus() {
    const card = document.querySelector('[data-af-focus]');
    if (card) delete card.dataset.afFocus;
    const comp = document.querySelector('[data-af-compose-open]');
    if (comp) delete comp.dataset.afComposeOpen;
    document.querySelectorAll('.af-spacer, .af-backdrop, .af-close').forEach(n => n.remove());
  }
  function openComposeModal(box, wrap) {
    closeFocus();
    box.dataset.afComposeOpen = '';
    addOverlay(wrap);
    box.querySelector('textarea')?.focus();
    if (!box.dataset.afModalWired) {
      box.dataset.afModalWired = '1';
      box.addEventListener('click', ev => {
        const btn = ev.target.closest('button, .button, .el-button');
        if (btn && /^(cancel|publish|post)$/i.test(btn.textContent.trim())) {
          setTimeout(closeFocus, 250);
        }
      });
    }
  }
  document.addEventListener('click', e => {
    const action = e.target.closest?.('.user .activity-entry > .wrap .action');
    if (!action || !isReplyButton(action)) return;
    const card = action.closest('.activity-entry');
    const open = card.querySelector('.activity-replies');
    if (!('afFocus' in card.dataset)) openFocus(card);
    if (open) { e.stopPropagation(); e.preventDefault(); }
  }, true);

  function decorateOverview() {
    syncProfileHead();
    addNavButtons();
    decorateCards();
    decorateFavoriteStudios();
    decorateGenrePie();
    const wrap = document.querySelector('.user .activity-feed-wrap');
    const f = wrap?.querySelector('.activity-feed');
    if (wrap) addSettings();

    const actHdr = wrap?.querySelector(':scope > .section-header');
    if (actHdr && !actHdr.querySelector('.af-hdr-bar')) {
      const txtNode = [...actHdr.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
      const label = txtNode ? txtNode.textContent.trim() : 'Activity';
      if (txtNode) txtNode.remove();
      const bar = document.createElement('span');
      bar.className = 'af-hdr-bar';
      const mask = document.createElement('span');
      mask.className = 'af-hdr-mask';
      mask.innerHTML = `<span class="af-hdr-txt">${esc(label)}</span>`;
      actHdr.prepend(bar, mask);
    }

    if (wrap && f) {
      if (!wrap.dataset.afZoneWired) {
        wrap.dataset.afZoneWired = '1';
        wrap.addEventListener('mousemove', ev => {
          const r = wrap.getBoundingClientRect();
          const rel = (ev.clientX - r.left) / r.width;
          if (rel < 0.33) wrap.dataset.afZone = 'left';
          else if (rel > 0.67) wrap.dataset.afZone = 'right';
          else delete wrap.dataset.afZone;
        });
        wrap.addEventListener('mouseleave', () => { delete wrap.dataset.afZone; });
      }
      if (!wrap.querySelector('.af-arrow')) {
        const ARROWS = [
          ['af-prev', '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>', -1],
          ['af-next', '<svg viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg>', 1]
        ];
        for (const [cls, svg, dir] of ARROWS) {
          const b = document.createElement('button');
          b.className = 'af-arrow ' + cls; b.innerHTML = svg;
          b.onclick = () => moveOverview(dir);
          wrap.appendChild(b);
        }
      }
      const real = [...wrap.querySelectorAll('textarea')].find(t => !t.closest('.activity-feed'));
      let box = real;
      while (box && box.parentElement !== wrap) box = box.parentElement;
      if (box && !f.querySelector('.af-compose')) {
        box.dataset.afSource = '';
        const card = document.createElement('div');
        card.className = 'af-compose';
        card.innerHTML = '<span class="af-plus"><svg viewBox="0 0 24 24"><path d="M12 4v16M4 12h16"/></svg></span><span>NEW STATUS</span>';
        card.onclick = () => openComposeModal(box, wrap);
        f.prepend(card);
      }
      if (!f.dataset.afInit && f.querySelector('.activity-entry')) {
        f.dataset.afInit = '1';
        f.scrollLeft = centerOf(f, f.querySelector('.activity-entry'));
      }
    }
    const hasArt = el => /url\(/.test(el.style.backgroundImage) || el.querySelector('[style*="url("], img');
    document.querySelectorAll('.user .overview > .section > :not(.activity-feed-wrap, [data-af="genres"], [data-af="history"]) *').forEach(el => {
      if (el.dataset.afStudios !== undefined) return;
      if (el.children.length >= 2 && [...el.children].every(hasArt)) el.dataset.afRow = '';
    });
  }

  let queued = false;
  const matters = m => m.type === 'childList' || m.target.matches('.cover, .overview [style*="url("]'); // not card tilt or flames
  new MutationObserver(changes => {
    if (queued || document.documentElement.dataset.afView || !changes.some(matters)) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; updateOverview(); decorateOverview(); });
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
  updateOverview();
  decorateOverview();

  // ---- sidebar favorites: one cover per wheel notch ----
  window.addEventListener('wheel', e => {
    const row = e.target.closest?.('.user [data-af-row]');
    if (!row) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (Date.now() - (row.afAt || 0) < 130) return;
    row.afAt = Date.now();
    const items = [...row.children];
    row.style.position = 'relative';
    const spot = c => c.offsetLeft + c.offsetWidth / 2 - row.clientWidth / 2 + 90;
    const now = items.reduce((best, c, i) => Math.abs(spot(c) - row.scrollLeft) < Math.abs(spot(items[best]) - row.scrollLeft) ? i : best, 0);
    const from = Date.now() - (row.afSet || 0) < 500 ? row.afIndex : now;
    row.afIndex = Math.max(0, Math.min(items.length - 1, from + Math.sign(e.deltaY || e.deltaX)));
    row.afSet = Date.now();
    row.scrollTo({ left: spot(items[row.afIndex]), behavior: 'smooth' });
  }, { capture: true, passive: false });

  if (inFrame) {
    window.addEventListener('message', ev => {
      if (ev.origin === location.origin && ev.data?.afSyncNav) syncNavHighlight();
    });
    return;
  }

  /* =========================================================================
     PART 2: ANIME & MANGA LISTS, FAVORITES, STATS, SOCIAL
     ========================================================================= */
  const listCss = `
  /* Themed scrollbars for list, favorites & stats panels */
  #afl .box, #af-favs .fav-scroll, #af-stats .st-scroll { scrollbar-width: thin; scrollbar-color: rgba(var(--af-accent,255,150,70),.48) transparent; }
  #afl .box::-webkit-scrollbar, #af-favs .fav-scroll::-webkit-scrollbar, #af-stats .st-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
  #afl .box::-webkit-scrollbar-track, #af-favs .fav-scroll::-webkit-scrollbar-track, #af-stats .st-scroll::-webkit-scrollbar-track { background: transparent; margin: 8px 0; }
  #afl .box::-webkit-scrollbar-thumb, #af-favs .fav-scroll::-webkit-scrollbar-thumb, #af-stats .st-scroll::-webkit-scrollbar-thumb {
    background: rgba(var(--af-accent,255,150,70),.42); border-radius: 999px;
    border: 2px solid transparent; background-clip: content-box;
  }
  #afl .box::-webkit-scrollbar-thumb:hover, #af-favs .fav-scroll::-webkit-scrollbar-thumb:hover, #af-stats .st-scroll::-webkit-scrollbar-thumb:hover {
    background: rgba(var(--af-accent,255,150,70),.75); border: 2px solid transparent; background-clip: content-box;
  }

  .af-mag-word{font-size:1.85rem;font-weight:900;font-style:italic;line-height:1.05;text-transform:uppercase;letter-spacing:.02em;color:#fff;-webkit-text-stroke:4px #000;paint-order:stroke fill}

  #afl{position:fixed;top:var(--af-topnav,75px);left:var(--af-sb,380px);right:0;bottom:0;z-index:30;display:flex;overflow:hidden;background:transparent;color:rgb(var(--color-text,230,230,230));font-size:1.3rem;opacity:0;pointer-events:none;transition:opacity .25s ease}
  #afl.open{opacity:1;pointer-events:auto}
  #afl.full{left:0;z-index:90;display:grid;grid-template-columns:var(--af-sb,380px) 1fr}
  #afl *{box-sizing:border-box}
  #afl input[type=number]::-webkit-inner-spin-button,#afl input[type=number]::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
  #afl input[type=number]{-moz-appearance:textfield}
  #afl input,#afl select,#afl textarea{width:100%;background:rgba(0,0,0,.42);color:inherit;border:var(--af-border,1px solid rgba(255,255,255,.14));box-shadow:inset 0 2px 5px rgba(0,0,0,.55);border-radius:var(--af-radius-s);padding:8px 10px;font:inherit;outline:none;transition:border-color .15s}
  #afl input:focus,#afl textarea:focus{border-color:rgba(var(--af-accent,255,150,70),.65)}
  #afl button{background:var(--af-gloss),var(--af-btn,#4a2814);color:inherit;border:0;border-radius:var(--af-radius-s);padding:8px 12px;cursor:pointer;font:inherit;box-shadow:inset 0 1px 0 var(--af-spec,rgba(255,255,255,.16))}
  #afl button.on{background:var(--af-gloss-on),var(--af-hi,#8f4718);color:var(--af-on)}
  #afl main{position:relative;flex:1;display:grid;grid-template-rows:50% 50%;min-width:0;min-height:0;overflow:hidden}
  #afl .stage{position:relative;overflow:hidden;perspective:1100px}
  #afl .item{position:absolute;left:50%;top:5%;height:70%;aspect-ratio:2/3;margin-left:calc(var(--w) / -2);width:var(--w);cursor:pointer;transition:transform .38s cubic-bezier(.2,.8,.2,1),filter .35s,opacity .35s}
  #afl .item.af-shuffle-out{transition:transform .85s cubic-bezier(.55,.05,.75,.15),opacity .75s ease-in}
  #afl .item img{width:100%;height:100%;object-fit:cover;border-radius:var(--af-radius-s);display:block;box-shadow:0 10px 26px rgba(0,0,0,.6)}
  #afl .item img+img{transform:scaleY(-1);height:36%;object-position:bottom;margin-top:4px;opacity:.26;box-shadow:none;-webkit-mask-image:linear-gradient(to top,rgba(0,0,0,.9),transparent 78%);mask-image:linear-gradient(to top,rgba(0,0,0,.9),transparent 78%);transition:opacity .22s ease}
  #afl:not(.ui-ready) .item img+img{opacity:0}
  #afl .caption{position:absolute;bottom:8px;width:100%;text-align:center;font-size:1.75rem;font-weight:800;z-index:100;text-shadow:0 2px 10px #000;letter-spacing:.01em;opacity:0;transition:opacity .4s ease}
  #afl.ui-ready .caption{opacity:1}
  #afl .bottom{display:grid;grid-template-columns:2fr 1fr;gap:14px;padding:0 14px 14px;min-height:0;transform:translateY(105%);transition:transform .62s cubic-bezier(.22,1,.36,1)}
  #afl.ui-ready .bottom{transform:translateY(0)}
  #afl .bottom .box{opacity:0;transition:opacity .45s ease}
  #afl.ui-ready .bottom .box{opacity:1}
  #afl .box{overflow-y:auto;overflow-x:hidden;min-height:0;padding:16px;background:var(--af-card);backdrop-filter:blur(10px);border:var(--af-border,1px solid rgba(255,255,255,.14));box-shadow:var(--af-shine);border-radius:var(--af-radius)}
  :is(#afl,#af-media) h3{margin:18px 0 10px;font-size:1.35rem;font-weight:800;text-transform:uppercase;letter-spacing:.12em;color:rgb(var(--af-accent,255,150,70));border-left:3px solid rgb(var(--af-accent,255,150,70));padding-left:10px}
  #afl .descwrap + h3{margin-top:8px}

  #afl .info{padding:0}
  #afl .info .body{padding:10px 24px 28px;transition:opacity .24s ease}
  #afl .info.fading .body{opacity:0}
  #afl .descwrap{position:relative;z-index:10;display:flex;flex-direction:column;align-items:center}
  #afl .more{width:100%;height:26px;padding:0;margin:0;display:grid;place-items:center;background:none;box-shadow:none;color:rgb(var(--af-accent,255,150,70));border-radius:var(--af-radius-s);opacity:.78;transition:background .15s,opacity .15s}
  #afl .more:hover{background:rgba(var(--af-accent,255,150,70),.12);opacity:1}
  #afl .more .chev{width:16px;height:10px;transition:transform .25s ease}
  #afl .more.open .chev{transform:rotate(180deg)}
  #afl .desc{display:none;width:100%;margin-top:10px;margin-bottom:6px;font-size:1.7rem;font-weight:500;line-height:1.68;color:rgb(var(--color-text-bright,245,248,255));letter-spacing:.005em}
  #afl .desc.open{display:block}

  :is(#afl,#af-media) .strip{display:flex;overflow-x:auto;overflow-y:visible;scrollbar-width:none}
  :is(#afl,#af-media) .strip::-webkit-scrollbar{display:none}
  :is(#afl,#af-media) .strip[data-fade="right"]{-webkit-mask-image:linear-gradient(to right,#000 0%,#000 calc(100% - 34px),transparent 100%);mask-image:linear-gradient(to right,#000 0%,#000 calc(100% - 34px),transparent 100%)}
  :is(#afl,#af-media) .strip[data-fade="left"]{-webkit-mask-image:linear-gradient(to right,transparent 0%,#000 34px,#000 100%);mask-image:linear-gradient(to right,transparent 0%,#000 34px,#000 100%)}
  :is(#afl,#af-media) .strip[data-fade="both"]{-webkit-mask-image:linear-gradient(to right,transparent 0%,#000 34px,#000 calc(100% - 34px),transparent 100%);mask-image:linear-gradient(to right,transparent 0%,#000 34px,#000 calc(100% - 34px),transparent 100%)}
  :is(#afl,#af-media) .strip[data-fade="none"]{-webkit-mask-image:none;mask-image:none}

  :is(#afl,#af-media) .strip.rel-strip{gap:14px;padding:18px 24px 36px;margin:-10px -24px -22px}
  :is(#afl,#af-media) .rel-card{position:relative;flex:0 0 calc(112px*var(--s,1));height:calc(158px*var(--s,1));display:flex;overflow:hidden;border-radius:var(--af-radius);background:var(--af-inset);box-shadow:0 6px 16px rgba(0,0,0,.55);text-decoration:none;color:rgb(var(--color-text-bright));transition:flex-basis .28s cubic-bezier(.22,1,.36,1),box-shadow .2s}
  :is(#afl,#af-media) .strip.rel-strip:not(.scrolling) .rel-card.open{flex-basis:calc(112px*var(--s,1) + 173px);box-shadow:0 12px 24px rgba(0,0,0,.72);z-index:10}
  :is(#afl,#af-media) .rel-card{margin-left:0;transition:flex-basis .28s cubic-bezier(.22,1,.36,1),margin-left .28s cubic-bezier(.22,1,.36,1),box-shadow .2s}
  :is(#afl,#af-media) .strip.rel-strip:not(.scrolling) .rel-card:first-child{margin-left:calc(var(--back,0px) * -1)}
  :is(#afl,#af-media) .rel-cover{position:relative;flex:0 0 calc(112px*var(--s,1));width:calc(112px*var(--s,1));height:calc(158px*var(--s,1))}
  :is(#afl,#af-media) .rel-cover img{width:100%;height:100%;object-fit:cover;display:block}
  :is(#afl,#af-media) .rel-badge{position:absolute;left:0;right:0;bottom:0;padding:7px 6px;border-radius:0 0 var(--af-radius) var(--af-radius);text-align:center;font-size:1.02rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#fff;background:rgba(0,0,0,.76);backdrop-filter:blur(4px);transition:opacity .18s ease}
  :is(#afl,#af-media) .strip.rel-strip:not(.scrolling) .rel-card.open .rel-badge{opacity:0}
  :is(#afl,#af-media) .rel-meta{flex:1;min-width:160px;padding:12px 14px;display:flex;flex-direction:column;justify-content:space-between;opacity:0;transition:opacity .22s ease .06s}
  :is(#afl,#af-media) .strip.rel-strip:not(.scrolling) .rel-card.open .rel-meta{opacity:1}
  :is(#afl,#af-media) .rel-type{font-size:1.05rem;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:rgb(var(--af-accent))}
  :is(#afl,#af-media) .rel-title{font-size:1.25rem;font-weight:700;line-height:1.3;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
  :is(#afl,#af-media) .rel-sub{font-size:1.02rem;color:rgb(var(--color-text-light));text-transform:uppercase;letter-spacing:.04em}

  :is(#afl,#af-media) .strip.staff-strip{gap:20px;padding:18px 24px 28px;margin:-10px -24px -14px}
  :is(#afl,#af-media) .staff-card{flex:0 0 calc(104px*var(--s,1) + 4px);display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px;text-decoration:none;color:rgb(var(--color-text-bright));transition:transform .22s cubic-bezier(.22,1,.36,1)}
  :is(#afl,#af-media) .staff-card:hover{transform:translateY(-4px);z-index:10}
  :is(#afl,#af-media) .staff-card img{width:calc(104px*var(--s,1));height:calc(104px*var(--s,1));object-fit:cover;border-radius:50%;display:block;border:2px solid rgba(255,255,255,.16);box-shadow:0 6px 16px rgba(0,0,0,.55);transition:border-color .2s,box-shadow .2s}
  :is(#afl,#af-media) .staff-card:hover img{border-color:rgba(var(--af-accent),.75);box-shadow:0 10px 22px rgba(0,0,0,.75),0 0 12px rgba(var(--af-accent),.3)}
  :is(#afl,#af-media) .staff-card span{font-size:1.12rem;font-weight:700;line-height:1.2}
  :is(#afl,#af-media) .char-frame canvas{position:absolute;z-index:3;pointer-events:none}
  :is(#afl,#af-media) .staff-card small{font-size:.98rem;color:rgb(var(--color-text-light))}

  :is(#afl,#af-media) .strip.char-strip{gap:22px;padding:92px 24px 26px;margin:-72px -24px -10px}
  :is(#afl,#af-media) .char-card{position:relative;flex:0 0 calc(128px*var(--s,1));display:flex;flex-direction:column;gap:8px;text-decoration:none;color:rgb(var(--color-text-bright))}
  :is(#afl,#af-media) .char-card:hover{z-index:20}
  :is(#afl,#af-media) .char-frame{position:relative;width:calc(128px*var(--s,1));height:calc(180px*var(--s,1));border-radius:var(--af-radius);padding:2px;background:rgba(255,255,255,.14);box-shadow:0 8px 18px rgba(0,0,0,.55);transform-style:preserve-3d;transition:transform .22s cubic-bezier(.22,1,.36,1);will-change:transform}
  :is(#afl,#af-media) .char-card:not([data-tier="0"]) .char-frame{background:transparent;box-shadow:none}
  :is(#afl,#af-media) .char-frame img{position:relative;z-index:2;width:100%;height:100%;object-fit:cover;border-radius:var(--af-radius-s);display:block}
  :is(#afl,#af-media) .char-card:not([data-tier="0"]) .char-frame img{
    -webkit-mask-image:radial-gradient(ellipse 96% 96% at 50% 50%,#000 84%,rgba(0,0,0,.55) 95%,transparent 100%);
    mask-image:radial-gradient(ellipse 96% 96% at 50% 50%,#000 84%,rgba(0,0,0,.55) 95%,transparent 100%);
  }
  :is(#afl,#af-media) .char-frame::after{content:"";position:absolute;inset:0;z-index:3;border-radius:var(--af-radius);pointer-events:none;opacity:0;background:radial-gradient(circle at var(--mx,50%) var(--my,50%),rgba(255,255,255,.4),rgba(255,255,255,.06) 44%,transparent 72%);mix-blend-mode:overlay;transition:opacity .2s ease}
  :is(#afl,#af-media) .char-card:hover .char-frame::after{opacity:1}
  :is(#afl,#af-media) .char-fav{position:absolute;right:7px;bottom:7px;z-index:5;padding:2px 7px;border-radius:999px;background:rgba(0,0,0,.8);backdrop-filter:blur(4px);border:1px solid rgba(255,255,255,.18);font-size:1rem;font-weight:700;color:#fff;letter-spacing:.02em}
  :is(#afl,#af-media) .char-name{font-size:1.18rem;font-weight:700;line-height:1.25}
  :is(#afl,#af-media) .char-card[data-tier="1"] .char-fav{border-color:#d68c54;color:#ffd8b8}
  :is(#afl,#af-media) .char-card[data-tier="2"] .char-fav{border-color:#cbd5e1;color:#f1f5f9}
  :is(#afl,#af-media) .char-card[data-tier="3"] .char-fav{border-color:#ffd43b;color:#fff3bf}
  :is(#afl,#af-media) .char-card[data-tier="4"] .char-fav{background:#422c00;border-color:#fde047;color:#fef08a}
  :is(#afl,#af-media) .char-card[data-tier="5"] .char-fav{background:linear-gradient(135deg,#664100,#c28515);border-color:#ffe985;color:#fffbe0}
  :is(#afl,#af-media) .char-card[data-tier="6"] .char-fav{background:linear-gradient(135deg,#7f1d1d,#dc2626);border-color:#fde047;color:#fef08a}
  :is(#afl,#af-media) .char-card[data-tier="7"] .char-fav{background:linear-gradient(135deg,#1e3a8a,#0284c7);border-color:#bae6fd;color:#ffffff}
  :is(#afl,#af-media) .char-card[data-tier="8"] .char-fav{background:linear-gradient(135deg,#4c1d95,#be185d,#d97706);border-color:#fff;color:#fff}

  /* 1-Column Frosted Console Dock */
  #afl aside{position:absolute;left:0;top:12px;z-index:200;width:294px;height:calc(50% - 26px);display:flex;flex-direction:column;gap:10px}
  #afl aside h2{margin:0;width:100%;display:flex;align-items:center;font-size:2.6rem;font-weight:900;text-transform:uppercase;letter-spacing:.1em;white-space:nowrap;color:rgb(var(--af-accent,255,150,70))}
  #afl .af-lbar{width:3px;height:2.4rem;border-radius:0;flex:none;background:rgb(var(--af-accent,255,150,70));transform:scaleY(0);opacity:0;transition:transform .24s ease .22s,opacity .2s ease .22s}
  #afl .af-lmask{overflow:hidden;display:inline-flex;align-items:center;flex:1;padding:26px 32px 26px 14px;margin:-26px -32px -26px 0}
  #afl .af-ltxt{display:inline-block;text-shadow:var(--af-head-shadow);transform:translateX(-115%);opacity:0;transition:transform .34s cubic-bezier(.55,.05,.67,.19) 0s,opacity .24s ease 0s}
  #afl.aside-in .af-lbar{transform:scaleY(1);opacity:1;transition:transform .26s ease 0s,opacity .22s ease 0s}
  #afl.aside-in .af-ltxt{transform:translateX(0);opacity:1;transition:transform .48s cubic-bezier(.22,1,.36,1) .16s,opacity .35s ease .16s}

  #afl .af-controls{flex:1;min-height:0;margin-left:14px;display:flex;flex-direction:column;gap:7px;padding:12px;border-radius:var(--af-radius);background:var(--af-card);backdrop-filter:blur(12px);border:var(--af-border);box-shadow:var(--af-shine);overflow-y:auto;scrollbar-width:none;transform:translateX(-320px);opacity:0;transition:transform .42s cubic-bezier(.55,.05,.67,.19),opacity .3s ease}
  #afl .af-controls::-webkit-scrollbar{display:none}
  #afl.aside-in .af-controls{transform:translateX(0);opacity:1;transition:transform .52s cubic-bezier(.22,1,.36,1) .14s,opacity .4s ease .14s}
  #afl .af-controls input[data-f="q"]{height:36px;font-size:1.3rem;padding:0 12px;border-radius:var(--af-radius-s);flex:none}
  #afl .af-pills{display:flex;flex-wrap:wrap;gap:5px;flex:none}
  #afl .af-pills button{padding:4px 9px;border-radius:999px;font-size:1.1rem;background:rgba(0,0,0,.38);border:var(--af-border);box-shadow:none}
  #afl .af-pills button.on{background:var(--af-hi,#8f4718);border-color:rgba(var(--af-accent),.55);color:var(--af-on)}
  #afl .af-stack{display:flex;flex-direction:column;gap:6px;flex:none}
  #afl .af-stack .pick{height:32px;padding:0 10px;font-size:1.18rem;border-radius:7px;background:rgba(0,0,0,.44);border:var(--af-border);box-shadow:inset 0 1px 4px rgba(0,0,0,.5)}

  #afl .af-yr-wrap{display:flex;flex-direction:column;gap:5px;padding:6px 4px 2px;flex:none}
  #afl .af-yr-head{display:flex;justify-content:space-between;font-size:1.1rem;color:rgb(var(--color-text-light));font-weight:600}
  #afl .af-yr-head b{color:rgb(var(--af-accent,255,150,70))}
  #afl .af-dual{position:relative;height:20px;display:flex;align-items:center}
  #afl .af-dual-track{position:absolute;left:0;right:0;height:4px;border-radius:999px;background:rgba(255,255,255,.14)}
  #afl .af-dual-fill{position:absolute;height:4px;border-radius:999px;background:rgb(var(--af-accent,255,150,70));box-shadow:0 0 8px rgba(var(--af-accent,255,150,70),.6)}
  #afl .af-dual input[type=range]{position:absolute;left:0;right:0;width:100%;margin:0;padding:0;background:none;border:0;box-shadow:none;pointer-events:none;-webkit-appearance:none;appearance:none}
  #afl .af-dual input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;pointer-events:auto;width:14px;height:14px;border-radius:50%;background:rgb(var(--af-accent,255,150,70));border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.7);cursor:pointer}
  #afl .af-dual input[type=range]::-moz-range-thumb{pointer-events:auto;width:14px;height:14px;border-radius:50%;background:rgb(var(--af-accent,255,150,70));border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.7);cursor:pointer}

  #afl .af-foot{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:auto;padding-top:4px;flex:none}
  #afl .af-foot button{padding:6px 10px;font-size:1.15rem;text-align:center;border-radius:7px}

  #afl .chev{width:12px;height:8px;flex:none;fill:none;stroke:currentColor;stroke-width:1.6}
  #afl .pick span:first-child{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  #afl .box.form{padding:0;font-size:1.3rem;container-type:inline-size}
  #afl .head{position:relative;display:flex;align-items:flex-end;gap:14px;padding:0 24px;height:170px}
  #afl .head .art{position:absolute;inset:0;background:center/cover;filter:brightness(.58);-webkit-mask-image:linear-gradient(#000 55%,transparent);mask-image:linear-gradient(#000 55%,transparent)}
  #afl .head>:not(.art){position:relative}
  #afl .head .studio{flex:1;min-width:0;display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:18px}
  :is(#afl,#af-media) :is(.studio a,.head>.season){display:flex;align-items:center;padding:12px 18px;margin:-12px -18px;color:#fff;font-size:1.7rem;font-weight:800;text-shadow:0 2px 10px #000;text-decoration:none;background:radial-gradient(ellipse 68% 64% at 50% 50%,rgba(255,255,255,.16),transparent 72%)}
  #afl .head>.season{position:absolute;left:24px;top:24px;gap:7px;letter-spacing:.02em}
  :is(#afl,#af-media) .af-season{flex:none;width:1.25em;height:1.25em;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
  :is(#afl,#af-media) .af-season .fill{fill:currentColor;stroke:none}
  :is(#afl,#af-media) .season .af-season{filter:drop-shadow(0 2px 8px rgba(0,0,0,.9))}
  #afl :is(.pick span,.pop button)>.af-season{margin-right:8px;vertical-align:-.25em}
  :is(#afl,#af-media) .studio img{max-width:100%;max-height:70px;width:auto;height:auto;object-fit:contain;filter:drop-shadow(0 2px 8px rgba(0,0,0,.9))}
  :is(#afl,#af-media) .studio .af-mag-word{font-size:2.1rem}
  #afl .head button{margin-bottom:18px;border-radius:var(--af-radius-s)}
  #afl .heart{background:#555;color:#eee}
  #afl .heart.on{background:#e8294c;color:#fff}
  #afl button.save{background:rgb(var(--af-accent,255,150,70));color:var(--af-on-accent);font-weight:700;padding:8px 18px}
  #afl .fields{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) minmax(120px,.9fr);gap:22px 18px;padding:34px 24px 24px;align-items:start}
  #afl .field{display:flex;flex-direction:column;gap:7px;position:relative;font-size:1.18rem;color:rgb(var(--color-text-light,190,170,150))}
  #afl .field input,#afl .field textarea,#afl .pick{width:100%;height:38px;padding:0 12px;border-radius:var(--af-radius-s);background:rgba(0,0,0,.44);color:rgb(var(--color-text,230,230,230))}
  #afl .lab{display:flex;align-items:center;justify-content:space-between;gap:6px}
  #afl .steps{display:flex;flex:none;gap:5px;margin:-6px 0}
  #afl .steps button{width:22px;height:22px;padding:0;border-radius:50%;display:grid;place-items:center;background:var(--af-btn);color:rgb(var(--af-accent));box-shadow:inset 0 0 0 1.5px rgba(var(--af-accent),.55);transition:background .15s,color .15s,transform .1s}
  #afl .steps button:hover{background:rgb(var(--af-accent));color:var(--af-on-accent)}
  #afl .steps button:active{transform:scale(.88)}
  #afl .steps svg{width:10px;height:10px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
  #afl .field textarea{height:auto;padding:10px 12px;resize:vertical}
  #afl .pick{display:flex;align-items:center;gap:8px;text-align:left;box-shadow:inset 0 2px 5px rgba(0,0,0,.5);border:var(--af-border)}
  #afl .pick.end{justify-content:space-between}
  #afl .date{position:relative}
  #afl .date .x{position:absolute;right:4px;top:4px;background:none;box-shadow:none;opacity:0}
  #afl .date:hover .x,#afl .date .x:focus-visible{opacity:1}
  #afl .lists{grid-column:4;grid-row:1/span 3;display:flex;flex-direction:column;gap:11px}
  #afl .lists hr{width:100%;margin:0;border:0;border-top:1px solid rgba(255,255,255,.15)}
  #afl .check{display:flex;gap:8px;align-items:center;cursor:pointer}
  #afl .check input{width:14px;height:14px;accent-color:rgb(var(--af-accent,255,150,70));box-shadow:none}
  #afl .notes{grid-column:1/span 3}
  #afl .del{grid-column:4;justify-self:end;background:rgba(0,0,0,.42)}
  @container (max-width:540px){
    #afl .fields{grid-template-columns:repeat(2,minmax(0,1fr))}
    #afl .lists{grid-column:1/-1;grid-row:auto;order:1}
    #afl .notes{grid-column:1/-1}
    #afl .del{grid-column:2;order:2}
  }
  #afl .pop{position:fixed;z-index:300;overflow-y:auto;padding:6px 0;border-radius:var(--af-radius-s);background:var(--af-panel,#21120a);border:var(--af-border);box-shadow:0 12px 32px rgba(0,0,0,.8),inset 0 1px 0 var(--af-spec);display:flex;flex-direction:column}
  #afl .pop button{background:none;box-shadow:none;border-radius:0;text-align:left;padding:9px 18px}
  #afl .pop button:hover{background:rgba(255,255,255,.07)}
  #afl .pop button.on{color:rgb(var(--af-accent,255,150,70));font-weight:700}
  #afl .pop.cal{display:grid;grid-template-columns:repeat(7,38px);padding:12px;gap:2px;text-align:center}
  #afl .cal .top{grid-column:1/-1;display:flex;align-items:center}
  #afl .cal .top b{flex:1;font-size:1.5rem}
  #afl .cal small{padding:8px 0;border-bottom:1px solid rgba(255,255,255,.3);margin-bottom:6px}
  #afl .pop.cal button{padding:9px 0;text-align:center}
  #afl .cal .top button{padding:6px 8px}
  #afl .pop.cal button.dim{opacity:.4}
  #afl .pop.cal button.today{color:rgb(var(--af-accent,255,150,70));font-weight:700}
  #afl .pop.cal button.on{background:rgb(var(--af-accent,255,150,70));color:#0a0a0a;border-radius:4px}
  #afl.solo{inset:0;z-index:100;display:block}
  #afl .solo-win{position:fixed;z-index:70;left:calc(var(--af-sb,380px) + var(--af-space) / 2);top:calc(50% + var(--af-topnav,75px) / 2);translate:-50% -50%;width:min(720px,calc(var(--af-space) * .92));border-radius:var(--af-radius);background:var(--af-panel);box-shadow:0 24px 64px rgba(0,0,0,.8)}
  #afl .solo-win .form{max-height:calc(100vh - var(--af-topnav,75px) - 48px);background:none;backdrop-filter:none}
  #afl .solo-name{flex:1;min-width:0;display:flex;align-items:center;gap:14px;margin-bottom:18px;padding-top:26px}
  #afl .solo-cover{flex:none;width:63px;height:90px;object-fit:cover;border-radius:var(--af-radius-s);box-shadow:0 6px 16px rgba(0,0,0,.55)}
  #afl .solo-title{color:#fff;font-size:2rem;font-weight:800;line-height:1.25;overflow-wrap:anywhere;text-shadow:0 2px 10px #000,0 0 3px #000}
  #afl .solo-win .af-close{position:absolute;top:16px;right:16px;padding:0;border:var(--af-border);border-radius:50%;background:var(--af-btn);color:rgb(var(--color-text-bright));box-shadow:0 4px 12px rgba(0,0,0,.55),inset 0 1px 0 var(--af-spec)}
  #afl .solo-win .af-close:hover{background:var(--af-hi);color:var(--af-on)}
  #afl .prof, #af-favs .prof, #af-stats .prof{position:relative;overflow:hidden;z-index:45;background:var(--af-bg1,#06142e)}
  #afl .prof iframe, #af-favs .prof iframe, #af-stats .prof iframe{position:absolute;left:0;border:0;max-width:none;opacity:0;transition:opacity .3s}
  #afl .prof p, #af-favs .prof p, #af-stats .prof p{position:absolute;top:40%;width:100%;text-align:center}
  html.afl-cold{overflow:hidden!important}
  html.afl-cold .medialist,html.afl-cold .favourites,html.afl-cold .stats-wrap,html.afl-cold .user .nav-wrap,html.afl-cold .user .header-wrap,html.afl-cold .el-slider__button-wrapper,html.afl-cold .el-tooltip__popper{display:none!important}
  #afl-open{position:fixed;right:16px;bottom:16px;z-index:91;padding:10px 16px;border:0;border-radius:var(--af-radius-s);background:var(--af-hi,#8f4718);color:var(--af-on);cursor:pointer}

  /* ===== FAVORITES 5-CAROUSEL DECK ===== */
  #af-favs{position:fixed;top:var(--af-topnav,75px);left:var(--af-sb,380px);right:0;bottom:0;z-index:30;display:flex;overflow:hidden;opacity:0;pointer-events:none;transition:opacity .25s ease}
  #af-favs.open{opacity:1;pointer-events:auto}
  #af-favs.full{left:0;z-index:90;display:grid;grid-template-columns:var(--af-sb,380px) 1fr}
  #af-favs .fav-scroll{flex:1;min-width:0;height:100%;overflow-y:auto;overflow-x:hidden;padding:12px 0 70px;box-sizing:border-box}
  #af-favs h2{margin:0 0 8px;width:100%;display:flex;align-items:center;font-size:2.6rem;font-weight:900;text-transform:uppercase;letter-spacing:.1em;white-space:nowrap;color:rgb(var(--af-accent,255,150,70))}
  #af-favs .af-lbar{width:3px;height:2.4rem;border-radius:0;flex:none;background:rgb(var(--af-accent,255,150,70));transform:scaleY(0);opacity:0;transition:transform .24s ease .22s,opacity .2s ease .22s}
  #af-favs .af-lmask{overflow:hidden;display:inline-flex;align-items:center;flex:1;padding:26px 32px 26px 14px;margin:-26px -32px -26px 0}
  #af-favs .af-ltxt{display:inline-block;text-shadow:var(--af-head-shadow);transform:translateX(-115%);opacity:0;transition:transform .34s cubic-bezier(.55,.05,.67,.19) 0s,opacity .24s ease 0s}
  #af-favs.hdr-in .af-lbar{transform:scaleY(1);opacity:1;transition:transform .26s ease 0s,opacity .22s ease 0s}
  #af-favs.hdr-in .af-ltxt{transform:translateX(0);opacity:1;transition:transform .48s cubic-bezier(.22,1,.36,1) .16s,opacity .35s ease .16s}

  :is(#af-favs,#af-home) .fav-sec{margin-bottom:26px;padding:0;background:none;border:0;box-shadow:none}
  :is(#af-favs,#af-home) .fav-div{height:1px;margin:6px 48px 12px;background:linear-gradient(to right,transparent,rgba(var(--af-accent,255,150,70),.42) 18%,rgba(var(--af-accent,255,150,70),.42) 82%,transparent);opacity:0;transform:scaleX(.6);transition:opacity .45s ease,transform .55s cubic-bezier(.22,1,.36,1)}
  :is(#af-favs,#af-home) .fav-sec.sec-in .fav-div{opacity:1;transform:scaleX(1)}
  :is(#af-favs,#af-home) .fav-sec h3{margin:0 0 8px 18px;display:inline-flex;align-items:center;gap:10px;font-size:1.55rem;font-weight:900;text-transform:uppercase;letter-spacing:.12em;color:rgb(var(--af-accent,255,150,70));text-shadow:var(--af-head-shadow);border-left:3px solid rgb(var(--af-accent,255,150,70));padding-left:10px;opacity:0;transform:translateX(-14px);transition:opacity .42s ease .08s,transform .45s cubic-bezier(.22,1,.36,1) .08s}
  :is(#af-favs,#af-home) .fav-sec.sec-in h3{opacity:1;transform:translateX(0)}

  :is(#af-favs,#af-home) .fav-stage{position:relative;height:474px;margin:-34px 0 -20px;overflow:hidden;perspective:1200px;perspective-origin:50% 48%}
  :is(#af-favs,#af-home) .fav-item{position:absolute;left:50%;top:46px;height:294px;width:196px;margin-left:-98px;cursor:pointer;transition:transform .38s cubic-bezier(.2,.8,.2,1),filter .35s,opacity .35s}
  :is(#af-favs,#af-home) .fav-item.af-shuffle-out{transition:transform .82s cubic-bezier(.55,.05,.75,.15),opacity .72s ease-in}
  :is(#af-favs,#af-home) .fav-item img{width:100%;height:100%;object-fit:cover;border-radius:var(--af-radius-s);display:block;box-shadow:0 10px 26px rgba(0,0,0,.6)}
  :is(#af-favs,#af-home) .fav-item img+img{transform:scaleY(-1);height:36%;object-position:bottom;margin-top:4px;opacity:.26;box-shadow:none;-webkit-mask-image:linear-gradient(to top,rgba(0,0,0,.9),transparent 78%);mask-image:linear-gradient(to top,rgba(0,0,0,.9),transparent 78%)}

  :is(#af-favs,#af-home) .fav-item.staff-card{width:234px;height:234px;margin-left:-117px;top:74px}
  :is(#af-favs,#af-home) .fav-item.staff-card img{border-radius:50%;border:2px solid rgba(255,255,255,.18)}
  :is(#af-favs,#af-home) .fav-item.staff-card img+img{border-radius:50%;border:0;height:42%;margin-top:6px}

  :is(#af-favs,#af-home) .fav-item.studio-card{width:348px;height:228px;margin-left:-174px;top:78px}
  :is(#af-favs,#af-home) .fav-item.studio-card .st-box{position:relative;width:100%;height:100%;border-radius:var(--af-radius);overflow:hidden;display:grid;place-items:center;background:var(--af-deep);box-shadow:0 10px 26px rgba(0,0,0,.6)}
  :is(#af-favs,#af-home) .fav-item.studio-card .st-bg{position:absolute;inset:-14px;background:center/cover no-repeat;filter:blur(7px) brightness(.55);z-index:1}
  :is(#af-favs,#af-home) .fav-item.studio-card .st-fg{position:relative;z-index:2;width:100%;height:100%;display:grid;place-items:center;text-align:center;color:#fff;font-size:2rem;font-weight:900;text-shadow:0 2px 10px #000;background:radial-gradient(ellipse 68% 64% at 50% 50%,rgba(255,255,255,.16),transparent 72%)}
  :is(#af-favs,#af-home) .fav-item.studio-card .st-fg img{max-width:78%;max-height:98px;width:auto;height:auto;object-fit:contain;box-shadow:none;border-radius:0;filter:drop-shadow(0 2px 8px rgba(0,0,0,.9))}
  :is(#af-favs,#af-home) .fav-item.studio-card .st-ref{width:100%;height:36%;margin-top:4px;border-radius:var(--af-radius);background:center bottom/cover no-repeat;transform:scaleY(-1);filter:blur(7px) brightness(.55);opacity:.26;-webkit-mask-image:linear-gradient(to top,rgba(0,0,0,.9),transparent 78%);mask-image:linear-gradient(to top,rgba(0,0,0,.9),transparent 78%)}

  :is(#af-favs,#af-home) .fav-cap{position:absolute;bottom:14px;left:0;right:0;text-align:center;font-size:1.65rem;font-weight:800;color:rgb(var(--color-text-bright));text-shadow:0 2px 10px #000;z-index:30;pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:16px 28px;opacity:0;transition:opacity .4s ease}
  :is(#af-favs,#af-home) .fav-sec.sec-in .fav-cap{opacity:1}
  html:is([data-af-palette="xbox"], [data-af-palette="yotsuba"]) :is(#af-favs,#af-home) .fav-cap{text-shadow:0 1px 8px #fff,0 0 4px #fff}
  :is(#af-favs,#af-home) .fav-empty{padding:40px 0;text-align:center;color:rgb(var(--color-text-light));font-size:1.3rem}

  /* ===== STATS DECK ===== */
  #af-stats{position:fixed;top:var(--af-topnav,75px);left:var(--af-sb,380px);right:0;bottom:0;z-index:30;display:flex;overflow:hidden;opacity:0;pointer-events:none;transition:opacity .28s ease}
  #af-stats.open{opacity:1;pointer-events:auto}
  #af-stats.full{left:0;z-index:90;display:grid;grid-template-columns:var(--af-sb,380px) 1fr}
  #af-stats .st-scroll{flex:1;min-width:0;height:100%;display:flex;flex-direction:column;overflow-y:auto;overflow-x:hidden;padding:12px 24px 20px 0;box-sizing:border-box}
  #af-stats.is-overview .st-scroll{overflow:hidden;padding-bottom:14px}

  #af-stats .st-top{display:flex;align-items:center;gap:14px;margin-bottom:10px;flex:none}
  #af-stats h2{margin:0;display:flex;align-items:center;font-size:2.6rem;font-weight:900;text-transform:uppercase;letter-spacing:.1em;white-space:nowrap;color:rgb(var(--af-accent,255,150,70))}
  #af-stats .af-lbar{width:3px;height:2.4rem;flex:none;background:rgb(var(--af-accent,255,150,70));transform:scaleY(0);opacity:0;transition:transform .24s ease .22s,opacity .2s ease .22s}
  #af-stats .af-lmask{overflow:hidden;display:inline-flex;align-items:center;padding:20px 26px 20px 14px;margin:-20px -26px -20px 0}
  #af-stats .af-ltxt{display:inline-block;text-shadow:var(--af-head-shadow);transform:translateX(-115%);opacity:0;transition:transform .34s cubic-bezier(.55,.05,.67,.19),opacity .24s ease}
  #af-stats.hdr-in .af-lbar{transform:scaleY(1);opacity:1}
  #af-stats.hdr-in .af-ltxt{transform:translateX(0);opacity:1;transition:transform .48s cubic-bezier(.22,1,.36,1) .14s,opacity .35s ease .14s}

  #af-stats .st-bar{margin-left:auto;display:flex;align-items:center;gap:10px}
  #af-stats .st-seg{display:inline-flex;align-items:center;padding:4px;border-radius:var(--af-radius-s);background:color-mix(in srgb,var(--af-panel,#21120a) 86%,transparent);border:var(--af-border);backdrop-filter:blur(10px)}
  #af-stats .st-seg button{padding:6px 13px;margin:0 2px;border:0;border-radius:7px;background:transparent;color:rgb(var(--color-text-light));font-size:1.18rem;font-weight:700;white-space:nowrap;overflow:hidden;cursor:pointer;max-width:130px;opacity:1;transition:max-width .34s cubic-bezier(.22,1,.36,1),padding .34s cubic-bezier(.22,1,.36,1),margin .34s cubic-bezier(.22,1,.36,1),opacity .22s ease,background .15s,color .15s}
  #af-stats .st-seg button:hover{color:rgb(var(--color-text-bright))}
  #af-stats .st-seg button.on{background:var(--af-hi,#8f4718);color:var(--af-on);box-shadow:inset 0 1px 0 var(--af-spec)}
  #af-stats[data-skind="manga"] .st-tabs button.anime-only{max-width:0;padding-left:0;padding-right:0;margin:0;opacity:0;pointer-events:none}

  #af-stats .st-body{flex:1;min-height:0;padding-left:24px;display:flex;flex-direction:column;gap:14px;transform:translateX(36px);transition:transform .42s cubic-bezier(.22,1,.36,1)}
  #af-stats .st-body :is(.st-kpi,.st-pies,.st-chart,.st-card,.st-panel,.st-sort){transition:opacity .32s ease}
  #af-stats:not(.ready) .st-body :is(.st-kpi,.st-pies,.st-chart,.st-card,.st-panel,.st-sort){opacity:0}
  #af-stats.is-overview .st-body{display:grid;grid-template-rows:minmax(240px,40%) 1fr;gap:14px}
  #af-stats.ready .st-body{transform:translateX(0)}

  #af-stats .st-ov-top{min-height:0;display:grid;grid-template-columns:minmax(320px,1fr) 2.35fr;gap:22px;align-items:stretch}
  #af-stats .st-kpis{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:12px;min-height:0}
  #af-stats .st-kpi{position:relative;padding:12px 10px 28px;border-radius:var(--af-radius);background:var(--af-card);backdrop-filter:blur(10px);border:var(--af-border);box-shadow:var(--af-shine);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;overflow:hidden}
  #af-stats .st-kpi b{font-size:clamp(3.6rem,4.6vw,5.2rem);font-weight:900;color:rgb(var(--af-accent,255,150,70));line-height:1}
  #af-stats .st-kpi span{position:absolute;bottom:10px;left:8px;right:8px;text-align:center;font-size:1.05rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:rgb(var(--color-text-light))}
  #af-stats .st-kpi.has-alt .kpi-main,#af-stats .st-kpi.has-alt .kpi-alt{position:absolute;inset:0;padding:12px 10px 28px;display:flex;flex-direction:column;align-items:center;justify-content:center;transition:opacity .2s ease,transform .22s ease}
  #af-stats .st-kpi.has-alt .kpi-alt{opacity:0;transform:translateY(6px);pointer-events:none}
  #af-stats .st-kpi.has-alt:hover .kpi-main{opacity:0;transform:translateY(-6px)}
  #af-stats .st-kpi.has-alt:hover .kpi-alt{opacity:1;transform:translateY(0)}

  :is(#af-stats,#af-media) .st-pies{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;min-height:0;align-items:center}
  :is(#af-stats,#af-media) .st-pie-card{padding:4px 6px;background:none;border:0;box-shadow:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;height:100%}
  :is(#af-stats,#af-media) .st-pie-card h4{margin:0;font-size:1.2rem;font-weight:800;text-transform:uppercase;letter-spacing:.14em;color:rgb(var(--af-accent,255,150,70));text-shadow:var(--af-head-shadow)}
  :is(#af-stats,#af-media) .st-pie-inner{display:flex;align-items:center;justify-content:center;gap:16px;width:100%;min-height:0}
  :is(#af-stats,#af-media) .st-pie-inner svg{width:clamp(144px,13.5vw,192px);height:clamp(144px,13.5vw,192px);flex:none;transform:rotate(-90deg);overflow:visible;filter:drop-shadow(0 6px 14px rgba(0,0,0,.55))}
  :is(#af-stats,#af-media) .st-slice{cursor:pointer;transition:filter .18s ease,stroke-width .18s ease}
  :is(#af-stats,#af-media) .st-slice:hover,:is(#af-stats,#af-media) .st-slice.lit{stroke-width:21;filter:drop-shadow(0 0 7px rgba(255,255,255,.95))}
  :is(#af-stats,#af-media) .st-pie-leg{flex:1;min-width:0;max-width:150px;display:flex;flex-direction:column;gap:7px;font-size:1.12rem}
  :is(#af-stats,#af-media) .st-pie-row{display:flex;align-items:center;gap:7px;cursor:pointer}
  :is(#af-stats,#af-media) .st-pie-dot{width:10px;height:10px;border-radius:50%;flex:none;box-shadow:0 0 6px rgba(0,0,0,.5)}
  :is(#af-stats,#af-media) .st-pie-lbl{flex:1;font-weight:700;color:rgb(var(--color-text-bright));overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-shadow:0 1px 4px rgba(0,0,0,.6)}
  :is(#af-stats,#af-media) .st-pie-pct{color:rgb(var(--color-text-light));font-weight:700}

  #af-stats .st-charts{min-height:0;display:grid;grid-template-rows:repeat(4,1fr);gap:8px}
  :is(#af-stats,#af-media) .st-chart{padding:6px 16px 4px;border-radius:var(--af-radius);background:var(--af-card);backdrop-filter:blur(8px);border:var(--af-border);box-shadow:var(--af-shine);display:flex;flex-direction:column;min-height:0}
  :is(#af-stats,#af-media) .st-chart-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:2px;flex:none}
  :is(#af-stats,#af-media) .st-chart-head h4{margin:0;font-size:1rem;font-weight:800;text-transform:uppercase;letter-spacing:.1em;color:rgb(var(--af-accent,255,150,70));border-left:3px solid rgb(var(--af-accent,255,150,70));padding-left:8px}
  :is(#af-stats,#af-media) .st-svg-wrap{position:relative;flex:1;min-height:0;width:100%}
  :is(#af-stats,#af-media) .st-svg-wrap svg{position:absolute;inset:0;width:100%;height:100%;display:block}
  :is(#af-stats,#af-media) .st-pt{position:absolute;width:24px;height:24px;transform:translate(-50%,-50%);display:grid;place-items:center;cursor:pointer;z-index:2}
  :is(#af-stats,#af-media) .st-dot{width:8px;height:8px;border-radius:50%;background:rgb(var(--af-accent,255,150,70));border:1.5px solid var(--af-panel);transition:transform .16s cubic-bezier(.22,1,.36,1),background .16s,box-shadow .16s}
  :is(#af-stats,#af-media) .st-pt:hover .st-dot{transform:scale(1.85);background:#fff;box-shadow:0 0 10px rgb(var(--af-accent,255,150,70))}
  :is(#af-stats,#af-media) .st-val{position:absolute;transform:translate(-50%,-100%) translateY(-7px);font-size:1.05rem;font-weight:700;color:rgb(var(--color-text-bright));pointer-events:none;white-space:nowrap}
  :is(#af-stats,#af-media) .st-xlbl{position:absolute;bottom:0;transform:translateX(-50%);font-size:1.02rem;font-weight:700;color:rgb(var(--color-text-light));pointer-events:none;white-space:nowrap}

  #af-stats .st-sort{display:flex;justify-content:flex-end;margin-bottom:-4px}
  #af-stats .st-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:16px;padding-bottom:140px}
  #af-stats .st-card{position:relative;z-index:1;padding:16px 18px;border-radius:var(--af-radius);background:var(--af-card);backdrop-filter:blur(10px);box-shadow:var(--af-shine);display:flex;flex-direction:column;gap:12px;transition:opacity .32s ease}
  #af-stats .st-card:hover{z-index:40}
  #af-stats .st-card.has-drawer:not(.is-studio):hover{border-radius:var(--af-radius) var(--af-radius) 0 0}
  #af-stats .st-card.has-drawer:hover::after{border-radius:var(--af-radius)}
  #af-stats .st-drawer{position:absolute;left:0;right:0;top:100%;z-index:41;padding:10px 16px 14px;border-radius:0 0 14px 14px;background:color-mix(in srgb,var(--af-panel,#21120a) 96%,transparent);backdrop-filter:blur(14px);box-shadow:0 16px 32px rgba(0,0,0,.78);display:grid;grid-template-columns:repeat(4,1fr);gap:8px;opacity:0;pointer-events:none;transform:translateY(-6px);transition:opacity .2s ease,transform .22s cubic-bezier(.22,1,.36,1)}
  #af-stats .st-card:hover .st-drawer{opacity:1;pointer-events:auto;transform:translateY(0)}
  #af-stats .st-drawer a{position:relative;aspect-ratio:2/3;border-radius:7px;overflow:hidden;transition:transform .16s}
  #af-stats .st-drawer a:hover{transform:translateY(-3px)}
  #af-stats .st-drawer img{width:100%;height:100%;object-fit:cover;display:block}

  #af-stats .st-chead{display:flex;align-items:center;gap:12px}
  #af-stats .st-avatar{width:54px;height:54px;border-radius:50%;object-fit:cover;flex:none;border:2px solid rgba(var(--af-accent,255,150,70),.45)}
  #af-stats .st-ctitle{font-size:1.5rem;font-weight:800;color:rgb(var(--color-text-bright));text-decoration:none;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #af-stats .st-rank{width:28px;height:28px;border-radius:50%;flex:none;display:grid;place-items:center;background:rgb(var(--af-accent,255,150,70));color:#0a0a0a;font-size:1.15rem;font-weight:900}
  #af-stats .st-cnums{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
  #af-stats .st-cnums div{display:flex;flex-direction:column}
  #af-stats .st-cnums b{font-size:1.35rem;font-weight:800;color:rgb(var(--color-text-bright))}
  #af-stats .st-cnums small{font-size:1rem;color:rgb(var(--color-text-light));text-transform:uppercase;letter-spacing:.05em}

  #af-stats .st-card.is-studio{min-height:114px;padding:12px 16px;flex-direction:row;align-items:center;gap:12px;background:var(--af-deep)}
  #af-stats .st-sbg-wrap{position:absolute;inset:0;border-radius:inherit;overflow:hidden;pointer-events:none;z-index:0}
  #af-stats .st-sbg{position:absolute;inset:-14px;background:center/cover no-repeat;filter:blur(7px) brightness(.45)}
  #af-stats .st-card.is-studio > :not(.st-sbg-wrap):not(.st-drawer){position:relative;z-index:2}
  #af-stats .st-slogo{flex:1;min-width:0;display:grid;place-items:center;padding:12px 8px;margin:-12px -8px;text-decoration:none;color:#fff;font-size:1.7rem;font-weight:900;text-align:center;text-shadow:0 2px 10px #000;background:radial-gradient(ellipse 68% 64% at 50% 50%,rgba(255,255,255,.16),transparent 72%)}
  #af-stats .st-slogo img{max-width:100%;max-height:54px;width:auto;height:auto;object-fit:contain;filter:drop-shadow(0 2px 8px rgba(0,0,0,.9))}
  #af-stats .st-sstats{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:3px;text-align:right;text-shadow:0 1px 6px #000}
  #af-stats .st-sstats span{font-size:1.05rem;font-weight:800;color:rgb(var(--color-text-bright));white-space:nowrap}
  #af-stats .st-sstats small{font-size:.9rem;font-weight:700;color:rgb(var(--af-accent,255,150,70));margin-left:4px;text-transform:uppercase}
  #af-stats .st-panel{padding:18px 22px;border-radius:var(--af-radius);background:var(--af-card);border:var(--af-border);box-shadow:var(--af-shine)}`;
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: listCss }));

  const ENTRY_FIELDS = 'id mediaId status score progress progressVolumes repeat private hiddenFromStatusLists notes customLists(asArray:true) startedAt{year month day} completedAt{year month day} updatedAt', MEDIA_FIELDS = 'id idMal siteUrl studios{edges{isMain node{name siteUrl isAnimationStudio}}} title{userPreferred romaji english} coverImage{extraLarge} bannerImage format season seasonYear startDate{year} genres countryOfOrigin isFavourite episodes chapters volumes';
  const LIST_Q = `query($name:String,$type:MediaType){MediaListCollection(userName:$name,type:$type){user{mediaListOptions{scoreFormat}} lists{name isCustomList entries{${ENTRY_FIELDS} media{${MEDIA_FIELDS}}}}}}`;
  const DETAIL_Q = `query($id:Int){Media(id:$id){description(asHtml:true) siteUrl bannerImage relations{edges{relationType(version:2) node{siteUrl format status title{userPreferred} coverImage{extraLarge}}}} characters(sort:[ROLE,RELEVANCE],perPage:12){edges{role node{siteUrl name{userPreferred} image{large} favourites} voiceActors(language:JAPANESE){name{userPreferred}}}} staff(perPage:9,sort:[RELEVANCE]){edges{role node{siteUrl name{userPreferred} image{large}}}}}}`;
  const FAVS_Q = `query($name:String){User(name:$name){favourites{
    anime(perPage:25){nodes{siteUrl title{userPreferred} coverImage{extraLarge}}}
    manga(perPage:25){nodes{siteUrl title{userPreferred} coverImage{extraLarge}}}
    characters(perPage:25){nodes{siteUrl name{userPreferred} image{large}}}
    staff(perPage:25){nodes{siteUrl name{userPreferred} image{large}}}
    studios(perPage:25){nodes{siteUrl name media(sort:POPULARITY_DESC,perPage:1){nodes{coverImage{extraLarge} bannerImage}}}}
  }}}`;
  const STATS_Q = `query($name:String){User(name:$name){statistics{
    anime{count meanScore standardDeviation minutesWatched episodesWatched
      scores{score count meanScore minutesWatched}
      lengths{length count meanScore minutesWatched}
      formats{format count meanScore minutesWatched}
      statuses{status count meanScore minutesWatched}
      countries{country count meanScore minutesWatched}
      releaseYears{releaseYear count meanScore minutesWatched}
      startYears{startYear count meanScore minutesWatched}
      genres{genre count meanScore minutesWatched mediaIds}
      tags{tag{name} count meanScore minutesWatched mediaIds}
      voiceActors{voiceActor{name{userPreferred} image{large} siteUrl} count meanScore minutesWatched mediaIds}
      studios{studio{name siteUrl} count meanScore minutesWatched mediaIds}
      staff{staff{name{userPreferred} image{large} siteUrl} count meanScore minutesWatched mediaIds}}
    manga{count meanScore standardDeviation chaptersRead volumesRead
      scores{score count meanScore chaptersRead}
      lengths{length count meanScore chaptersRead}
      formats{format count meanScore chaptersRead}
      statuses{status count meanScore chaptersRead}
      countries{country count meanScore chaptersRead}
      releaseYears{releaseYear count meanScore chaptersRead}
      startYears{startYear count meanScore chaptersRead}
      genres{genre count meanScore chaptersRead mediaIds}
      tags{tag{name} count meanScore chaptersRead mediaIds}
      staff{staff{name{userPreferred} image{large} siteUrl} count meanScore chaptersRead mediaIds}}
  }}}`;
  const TYPES = { status: 'MediaListStatus', score: 'Float', progress: 'Int', progressVolumes: 'Int', repeat: 'Int', private: 'Boolean', hiddenFromStatusLists: 'Boolean', notes: 'String', customLists: '[String]', startedAt: 'FuzzyDateInput', completedAt: 'FuzzyDateInput' };

  let root = null, favRoot = null, statsRoot = null, statsUser = null, listUser = null, favUser = null, mediaType = 'ANIME', currentView = 'OVERVIEW', data = null, mine = false, activeList = null;
  let solo = null; // the list editor on its own, opened from an activity card
  let shown = [], index = 0, infoTimer = null, logoTimer = null, seqTimers = [], closing = false, menus = {}, popAnchor = null;
  let yrBoundMin = 1970, yrBoundMax = new Date().getFullYear();
  // "Normal list" is a real page load, so the choice has to survive it
  let native = (() => { try { return sessionStorage.getItem('af-native') === '1'; } catch { return false; } })();
  const setNative = on => { native = on; try { on ? sessionStorage.setItem('af-native', '1') : sessionStorage.removeItem('af-native'); } catch {} };
  const nodes = new Map(), details = new Map(), drafts = new Map(), listCache = new Map(), listLoads = new Map(), favCache = new Map(), statsCache = new Map();
  const SEASONS = {
    WINTER: ['Winter', '<path d="M12 2v20M3.300 7l17.400 10M20.700 7L3.300 17M9.500 3.500L12 6l2.500-2.500M9.500 20.500L12 18l2.500 2.500M3.200 10.300l3.500-.900-.900-3.500M20.800 13.700l-3.500.900.900 3.500M20.800 10.300l-3.500-.900.900-3.500M3.200 13.700l3.500.900-.900 3.500"/>'],
    SPRING: ['Spring', `<g class="fill">${[0, 72, 144, 216, 288].map(a => `<path transform="rotate(${a} 12 12)" d="M12 10.800C8.300 8.500 8.200 4.200 10.600 1.800L12 3.400l1.400-1.600c2.400 2.400 2.300 6.700-1.400 9z"/>`).join('')}</g>`],
    SUMMER: ['Summer', '<circle class="fill" cx="12" cy="12" r="4.600"/><path d="M12 1.800v2.600M12 19.600v2.600M1.800 12h2.600M19.600 12h2.600M4.800 4.800l1.800 1.800M17.400 17.400l1.800 1.800M19.200 4.800l-1.800 1.800M6.600 17.400l-1.800 1.800"/>'],
    FALL: ['Fall', '<path class="fill" d="M12 1.500l2 3.900 2.500-1.300-.9 5.200 3.100-2.700.7 2 3.100-.5-1.300 3.200 1.500 1.100-5 4 .6 1.900-5.500-.7V22.500h-1.600V17.600l-5.500.7.600-1.900-5-4 1.500-1.100L1.500 8.100l3.100.5.7-2 3.100 2.700-.9-5.200L10 5.400z"/>']
  };
  const seasonIcon = k => SEASONS[k] ? `<svg class="af-season" viewBox="0 0 24 24">${SEASONS[k][1]}</svg>` : '';
  const filters = { q: '', season: '', format: '', genres: '', countryOfOrigin: '', status: '', yearMin: 0, yearMax: 9999, sort: 'score' };
  const $l = s => root?.querySelector(s);
  const allEntries = () => [...new Map(data.lists.flatMap(l => l.entries).map(e => [e.id, e])).values()];
  const clearSeq = () => { seqTimers.forEach(clearTimeout); seqTimers = []; };

  // one shared loader for every deck that needs a list, so "is this mine?" is always worked out the same way
  let viewer = null;
  const viewerName = () => viewer ??= gql('{Viewer{name}}').then(d => d.Viewer?.name.toLowerCase() ?? '', () => { viewer = null; return ''; });
  const listKey = (u, type) => `${u.toLowerCase()}:${type}`;
  function fetchList(u, type, fresh = false) {
    const key = listKey(u, type);
    if (fresh) { listCache.delete(key); listLoads.delete(key); }
    if (!listLoads.has(key)) {
      const load = Promise.all([gql(LIST_Q, { name: u, type }), viewerName()]).then(([d, me]) => {
        const got = { data: d.MediaListCollection, mine: me === u.toLowerCase() };
        listCache.set(key, got);
        return got;
      });
      listLoads.set(key, load);
      load.catch(() => listLoads.delete(key));
    }
    return listLoads.get(key);
  }

  // pages without a profile on them borrow yours in a frame. There is one, shared by every deck, so it stays put while they change
  function mountColdSidebar(user) {
    document.documentElement.classList.add('afl-cold');
    let side = document.getElementById('af-side');
    if (!side) document.body.appendChild(side = Object.assign(document.createElement('div'), { id: 'af-side' }));
    if (side.dataset.user === user.toLowerCase()) return;
    side.dataset.user = user.toLowerCase();
    const navH = document.querySelector('#nav')?.offsetHeight || 75;
    const frame = document.createElement('iframe');
    frame.style.cssText = `top:-${navH}px;width:${innerWidth}px;height:${innerHeight}px`;
    frame.src = `/user/${encodeURIComponent(user)}/`;
    side.replaceChildren(Object.assign(document.createElement('p'), { textContent: 'Loading profile…' }), frame);
    const watch = setInterval(() => {
      if (!frame.isConnected) return clearInterval(watch);
      try {
        if (frame.contentDocument?.querySelector('.overview')) {
          side.querySelector('p')?.remove();
          frame.style.opacity = 1;
          clearInterval(watch);
        }
      } catch {}
    }, 250);
  }

  function mainStudio(media) {
    const all = media.studios?.edges || [];
    return (all.find(x => x.isMain && x.node.isAnimationStudio) ?? all.find(x => x.node.isAnimationStudio) ?? all.find(x => x.isMain) ?? all[0])?.node;
  }
  function preloadEntryLogo(e) {
    if (!e || mediaType !== 'ANIME') return;
    const name = mainStudio(e.media)?.name;
    if (name) getStudioLogo(name).then(url => { if (url) new Image().src = url; });
  }
  // the studio's logo and the season, the same in the list editor and on the anime and manga pages
  function studioHtml(studio) {
    if (!studio) return '';
    const url = MY_LOGOS[studio.name] || logoCache[studio.name], name = esc(studio.name);
    return `<a href="${esc(studio.siteUrl)}" target="_blank" data-studio="${name}">${url ? `<img src="${esc(url)}" alt="${name}" title="${name}">` : `<span class="af-mag-word">${name}</span>`}</a>`;
  }
  const seasonHtml = m => SEASONS[m.season] && m.seasonYear ? `<span class="season" title="${SEASONS[m.season][0]} ${m.seasonYear}">${seasonIcon(m.season)}'${String(m.seasonYear).slice(-2)}</span>` : '';
  function addLogos(box) { // names stand in until their logo is found
    box?.querySelectorAll('[data-studio]').forEach(async link => {
      if (link.querySelector('img')) return;
      const name = link.dataset.studio;
      const url = await getStudioLogo(name);
      if (!url || !link.isConnected) return;
      const img = new Image(); img.alt = img.title = name;
      img.onload = () => link.replaceChildren(img);
      img.src = url;
    });
  }
  const logoFailed = ev => { // a logo that fails to load falls back to its name
    if (ev.target.matches?.('.studio img')) ev.target.replaceWith(Object.assign(document.createElement('span'), { className: 'af-mag-word', textContent: ev.target.alt }));
  };

  async function loadList(keep, enterFromRight = false) {
    const key = listKey(listUser, mediaType);
    const deck = root, got = await fetchList(listUser, mediaType, !!keep);
    if (!root || root !== deck || key !== listKey(listUser, mediaType)) return; // switched away while it loaded
    ({ data, mine } = got);
    const yrs = allEntries().map(e => e.media.seasonYear ?? e.media.startDate?.year).filter(Boolean);
    const untouched = !keep || (filters.yearMin === yrBoundMin && filters.yearMax === yrBoundMax);
    yrBoundMin = yrs.length ? Math.min(...yrs) : 1970;
    yrBoundMax = yrs.length ? Math.max(...yrs) : new Date().getFullYear();
    if (untouched) { filters.yearMin = yrBoundMin; filters.yearMax = yrBoundMax; }
    if (mediaType === 'MANGA') lookUpMagazines(listUser);
    drawSidebar();
    applyFilters(keep, enterFromRight);
  }

  function applyFilters(keep, enterFromRight = false) {
    const source = activeList ? data.lists.find(l => l.name === activeList)?.entries ?? [] : allEntries();
    const yMin = filters.yearMin || yrBoundMin;
    const yMax = filters.yearMax || yrBoundMax;
    const yrFiltered = yMin > yrBoundMin || yMax < yrBoundMax;
    shown = source.filter(e => {
      const m = e.media, yr = m.seasonYear ?? m.startDate?.year ?? 0;
      return m.title.userPreferred.toLowerCase().includes(filters.q.toLowerCase())
        && (!filters.format || String(m.format) === filters.format)
        && (!filters.countryOfOrigin || String(m.countryOfOrigin) === filters.countryOfOrigin)
        && (!filters.season || m.season === filters.season)
        && (!yrFiltered || (yr && yr >= yMin && yr <= yMax))
        && (!filters.genres || m.genres.includes(filters.genres))
        && (!filters.status || e.status === filters.status);
    }).sort((a, b) => filters.sort === 'title'
      ? a.media.title.userPreferred.localeCompare(b.media.title.userPreferred)
      : (b[filters.sort] ?? 0) - (a[filters.sort] ?? 0));
    const at = keep ? shown.findIndex(e => e.mediaId === keep) : 0;
    index = Math.max(0, at < 0 ? Math.min(index, shown.length - 1) : at); // after a delete, stay where you were
    for (const el of nodes.values()) el.remove();
    nodes.clear();
    if (!$l('.stage .caption')) {
      const cap = document.createElement('div');
      cap.className = 'caption';
      $l('.stage').appendChild(cap);
    }
    showCarousel(enterFromRight);
  }

  function updateYearFill() {
    const fill = $l('.af-dual-fill'), lbl = $l('.af-yr-val');
    if (!fill || !lbl) return;
    const span = Math.max(1, yrBoundMax - yrBoundMin);
    const p1 = ((filters.yearMin - yrBoundMin) / span) * 100;
    const p2 = ((filters.yearMax - yrBoundMin) / span) * 100;
    fill.style.left = p1 + '%';
    fill.style.right = (100 - p2) + '%';
    lbl.textContent = `${filters.yearMin} – ${filters.yearMax}`;
  }

  function drawSidebar() {
    const all = allEntries();
    const list_ = values => [...new Set(values)].filter(Boolean).sort().map(v => [String(v), String(v).replace(/_/g, ' ')]);
    menus = {
      format: ['Format', list_(all.map(e => e.media.format))],
      ...(mediaType === 'ANIME' && { season: ['Season', Object.keys(SEASONS).filter(k => all.some(e => e.media.season === k)).map(k => [k, SEASONS[k][0]])] }),
      status: ['Status', list_(all.map(e => e.status))],
      genres: ['Genre', list_(all.flatMap(e => e.media.genres))],
      countryOfOrigin: ['Country', list_(all.map(e => e.media.countryOfOrigin))],
      sort: ['Sort', [['score', 'Score'], ['title', 'Title'], ['progress', 'Progress'], ['updatedAt', 'Updated']]]
    };
    const drop = ([key, [label, values]]) => `<button class="pick end" data-menu="${key}"><span>${key === 'season' ? seasonIcon(filters.season) : ''}${esc(values.find(v => v[0] === filters[key])?.[1] ?? label)}</span>${CHEVRON}</button>`;
    const controls = $l('.af-controls');
    if (controls) {
      controls.innerHTML = `<input data-f="q" placeholder="Search..." value="${esc(filters.q)}">
        <div class="af-pills">${['', ...data.lists.map(l => l.name)].map(n => `<button data-list="${esc(n)}" class="${n === (activeList ?? '') ? 'on' : ''}">${esc(n || 'All')}</button>`).join('')}</div>
        <div class="af-stack">${Object.entries(menus).map(drop).join('')}</div>
        <div class="af-yr-wrap">
          <div class="af-yr-head"><span>Year Range</span><b class="af-yr-val">${filters.yearMin} – ${filters.yearMax}</b></div>
          <div class="af-dual">
            <div class="af-dual-track"></div><div class="af-dual-fill"></div>
            <input type="range" data-yr="min" min="${yrBoundMin}" max="${yrBoundMax}" value="${filters.yearMin}">
            <input type="range" data-yr="max" min="${yrBoundMin}" max="${yrBoundMax}" value="${filters.yearMax}">
          </div>
        </div>
        <div class="af-foot"><button data-act="shuffle">Shuffle</button><button data-act="normal">Normal list</button></div>`;
      updateYearFill();
    }
  }

  function showCarousel(enterFromRight = false) {
    const stage = $l('.stage');
    const w = (stage.clientHeight || 320) * 0.7 * 2 / 3;
    stage.style.setProperty('--w', w + 'px');
    const keep = new Set();
    const entering = [];
    let order = 0;

    for (let i = Math.max(0, index - 7); i <= Math.min(shown.length - 1, index + 7); i++) {
      const e = shown[i];
      keep.add(e.id);
      let el = nodes.get(e.id);
      const d = i - index, s = Math.sign(d), n = Math.abs(d);
      const targetTf = d ? `translateX(${s * (w * 0.95 + (n - 1) * w * 0.34)}px) translateZ(-170px) rotateY(${-s * 58}deg)` : 'translateZ(60px)';
      const targetFilter = d ? `brightness(${Math.max(0.15, 0.45 - n * 0.05)}) blur(${Math.min(3, n * 0.7)}px)` : 'none';
      const targetOp = n > 6 ? 0 : 1;

      if (!el) {
        el = document.createElement('div');
        el.className = 'item';
        el.innerHTML = `<img src="${esc(e.media.coverImage.extraLarge)}"><img src="${esc(e.media.coverImage.extraLarge)}">`;
        el.style.zIndex = 20 - n;
        if (enterFromRight) {
          el.style.transition = 'none';
          el.style.transform = `translateX(${w * 5.6 + order * w * 0.45}px) translateZ(-170px) rotateY(-58deg)`;
          el.style.opacity = 0;
          stage.appendChild(el);
          nodes.set(e.id, el);
          entering.push({ el, delay: order * 45, targetTf, targetFilter, targetOp });
          order++;
        } else {
          el.style.opacity = 0;
          stage.appendChild(el);
          nodes.set(e.id, el);
          el.offsetWidth;
          el.style.transform = targetTf;
          el.style.filter = targetFilter;
          el.style.opacity = targetOp;
        }
      } else {
        el.style.transition = '';
        el.style.transitionDelay = '';
        el.style.transform = targetTf;
        el.style.filter = targetFilter;
        el.style.opacity = targetOp;
        el.style.zIndex = 20 - n;
      }
      el.onclick = () => i === index ? window.open(e.media.siteUrl, '_blank', 'noopener') : go(i);
    }

    if (entering.length) {
      stage.offsetWidth;
      requestAnimationFrame(() => {
        entering.forEach(({ el, delay, targetTf, targetFilter, targetOp }) => {
          el.style.transition = `transform .95s cubic-bezier(.16, 1, .3, 1) ${delay}ms, filter .75s ease-out ${delay}ms, opacity .65s ease-out ${delay}ms`;
          el.style.transform = targetTf;
          el.style.filter = targetFilter;
          el.style.opacity = targetOp;
          setTimeout(() => { if (el.isConnected) { el.style.transition = ''; el.style.transitionDelay = ''; } }, 1100 + delay);
        });
      });
    }

    for (const [id, el] of nodes) if (!keep.has(id)) { el.remove(); nodes.delete(id); }
    const e = shown[index];
    $l('.caption').textContent = e ? `${e.media.title.userPreferred}  (${index + 1}/${shown.length})` : 'Nothing here';
    drawEditor(e);
    drawInfo(e);
    [-2, -1, 1, 2].forEach(offset => preloadEntryLogo(shown[index + offset]));
  }
  function go(i) {
    const next = Math.max(0, Math.min(shown.length - 1, i));
    if (next !== index) { index = next; showCarousel(false); }
  }

  function cleanHtml(html) {
    const doc = new DOMParser().parseFromString(html ?? '', 'text/html');
    doc.querySelectorAll('script,style,iframe,object,embed,form,input,button,textarea,select,link,meta,base,svg,math,template').forEach(n => n.remove());
    const OK = new Set(['href', 'src', 'alt', 'title', 'class', 'width', 'height', 'controls', 'loop', 'muted', 'type', 'align']);
    doc.body.querySelectorAll('*').forEach(el => {
      for (const a of [...el.attributes]) {
        let keep = OK.has(a.name);
        if (keep && (a.name === 'href' || a.name === 'src')) {
          try { keep = /^https?:$/.test(new URL(a.value, location.origin).protocol); } catch { keep = false; }
        }
        if (!keep) el.removeAttribute(a.name);
      }
      if (el.matches('a')) { el.target = '_blank'; el.rel = 'noopener'; }
      if (el.matches('img')) el.loading = 'lazy';
    });
    return doc.body.innerHTML;
  }
  // Posts arrive as typed. AniList's ready-made HTML skips markdown inside other tags (centered posts, for one),
  // so they are converted here: first AniList's own additions, then regular markdown.
  let marked = null;
  function toHtml(text) {
    if (!marked) {
      marked = loadMarked();
      marked.setOptions({ gfm: true, tables: true, breaks: true, smartLists: true, mangle: false });
      new marked.Lexer().rules.heading = /^ *(#{1,6}) *([^\n]+?) *#* *(?:\n+|$)/; // "#Title" without a space counts too
    }
    const link = '((?:[^\\s()]|\\([^\\s()]*\\))+)', attr = url => url.replace(/["'<>]/g, encodeURIComponent).replace(/'/g, '%27');
    const typed = text
      .replace(/http(:[/.\w-]*\.(?:jpe?g|gif|png|mp4|webm))/gi, 'https$1')
      .replace(new RegExp(`img\\s?(\\d+%?)?\\s?\\(${link}\\)`, 'gi'), (_, width, url) => `<img${width ? ` width="${width}"` : ''} src="${attr(url)}">`)
      .replace(/(^|>| )@([A-Za-z0-9]+)/gm, '$1<a href="https://anilist.co/user/$2">@$2</a>')
      .replace(/youtube\s?\(([^()]*)\)/gi, (all, url) => {
        const id = url.match(/[-\w]{10,15}/)?.[0];
        return id ? `<a href="https://www.youtube.com/watch?v=${id}"><img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg"></a>` : all;
      })
      .replace(new RegExp(`webm\\s?\\(${link}\\)`, 'gi'), (_, url) => `<video controls loop muted src="${attr(url)}"></video>`)
      .replace(/~!([^]*?)!~/g, '<div rel="spoiler">$1</div>')
      .replace(/~~~([^]*?)~~~/g, '<br data-c>$1<br data-c>'); // ~~~ would start a code block
    return marked(typed).replace(/<br data-c>(?:\s|<br>)*([^]*?)(?:\s|<br>)*<br data-c>/g, '<center>$1</center>').replace(/&lt;br data-c&gt;/g, '~~~');
  }
  function postHtml(text) {
    text = String(text ?? '');
    let html;
    try { html = toHtml(text); } catch { html = esc(text).replace(/\n/g, '<br>'); }
    const { body } = new DOMParser().parseFromString(html, 'text/html');
    body.querySelectorAll('[class]').forEach(el => el.removeAttribute('class')); // a post can't borrow the deck's styles
    body.querySelectorAll('div[rel="spoiler"]').forEach(el => {
      const inner = document.createElement('div');
      inner.append(...el.childNodes);
      el.append(inner);
      el.className = 'markdown_spoiler';
    });
    body.querySelectorAll('a > img[src^="https://i.ytimg.com/vi/"]').forEach(img => { img.parentElement.className = 'soc-yt'; });
    body.querySelectorAll('p').forEach(p => { if (!p.childNodes.length) p.remove(); });
    return cleanHtml(body.innerHTML);
  }
  function drawInfo(e) {
    clearTimeout(infoTimer);
    const box = $l('.info');
    if (!e) return (box.innerHTML = '');
    const cached = details.get(e.mediaId);
    if (cached) return renderInfo(cached);
    box.innerHTML = '<div class="body">Rest here to load details…</div>';
    infoTimer = setTimeout(async () => {
      try {
        const m = (await gql(DETAIL_Q, { id: e.mediaId })).Media;
        details.set(e.mediaId, m);
        if (root && shown[index]?.id === e.id) renderInfo(m);
      } catch (err) { if (shown[index]?.id === e.id) box.textContent = 'Could not load: ' + err.message; }
    }, 900);
  }

  function favTier(n) {
    if (n >= 30000) return 8;
    if (n >= 20000) return 7;
    if (n >= 15000) return 6;
    if (n >= 10000) return 5;
    if (n >= 9000) return 4;
    if (n >= 7000) return 3;
    if (n >= 6000) return 2;
    if (n >= 5000) return 1;
    return 0;
  }
  const fmtFav = n => n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(n);

  function wireStripScroll(strip) {
    let cur = strip.scrollLeft, tgt = strip.scrollLeft, anim = false, lastT = 0, scrollEndTimer = null;

    const syncFade = () => {
      const max = strip.scrollWidth - strip.clientWidth;
      if (max <= 4) { strip.dataset.fade = 'none'; return; }
      const atL = strip.scrollLeft <= 4;
      const atR = strip.scrollLeft >= max - 4;
      strip.dataset.fade = atL && atR ? 'none' : atL ? 'right' : atR ? 'left' : 'both';
    };
    syncFade();
    strip.addEventListener('scroll', syncFade, { passive: true });

    const step = now => {
      if (!strip.isConnected) { anim = false; return; }
      const dt = Math.min(now - lastT, 50);
      lastT = now;
      cur += (tgt - cur) * (1 - Math.exp(-dt / 120));
      strip.scrollLeft = cur;
      syncFade();
      if (Math.abs(tgt - cur) > 0.6) requestAnimationFrame(step);
      else { strip.scrollLeft = tgt; anim = false; syncFade(); }
    };

    strip.addEventListener('wheel', ev => {
      const max = strip.scrollWidth - strip.clientWidth;
      if (max <= 4) return;
      const delta = (Math.abs(ev.deltaY) > Math.abs(ev.deltaX) ? ev.deltaY : ev.deltaX) * (ev.deltaMode === 1 ? 40 : 1);
      if (!delta) return;
      ev.preventDefault();
      ev.stopPropagation();

      strip.classList.add('scrolling');
      clearTimeout(scrollEndTimer);
      scrollEndTimer = setTimeout(() => strip.classList.remove('scrolling'), 220);

      if (!anim) { cur = strip.scrollLeft; tgt = cur; }
      tgt = Math.max(0, Math.min(max, tgt + delta * 1.15));
      if (!anim) { anim = true; lastT = performance.now(); requestAnimationFrame(step); }
    }, { passive: false });
  }

  // a relation that would open past the right edge opens to the left instead: the whole row makes room by moving over
  function openInView(strip) {
    const cards = [...strip.children];
    let rest;
    const open = (card, back) => { cards.forEach(c => c.classList.toggle('open', c === card)); strip.style.setProperty('--back', `${back}px`); };
    strip.addEventListener('mouseleave', () => { clearTimeout(rest); open(null, 0); });
    strip.addEventListener('mouseover', ev => {
      const card = ev.target.closest('.rel-card'), i = cards.indexOf(card);
      clearTimeout(rest);
      if (i < 0) { rest = setTimeout(open, 350, null, 0); return; } // only crossing the gap to the next one: nothing moves for a moment
      if (card.classList.contains('open')) return;
      const css = getComputedStyle(strip), wide = 112 * (parseFloat(css.getPropertyValue('--s')) || 1); // a closed card; an open one adds 173
      const left = parseFloat(css.paddingLeft) + i * (wide + parseFloat(css.columnGap)) - strip.scrollLeft; // where it rests, whatever is still moving
      open(card, Math.max(0, left + wide + 173 - (strip.clientWidth - 24)));
    });
  }

  // the strips of a title, the same on the list pages and on the anime and manga pages
  const charStripHtml = m => m.characters.edges.length ? `<div class="strip char-strip">${m.characters.edges.map(x => {
      const favs = x.node.favourites ?? 0;
      return `<a class="char-card" data-tier="${favTier(favs)}" href="${esc(x.node.siteUrl)}" target="_blank">
            <div class="char-frame"><img loading="lazy" src="${esc(x.node.image.large)}">${favs ? `<span class="char-fav">♥ ${fmtFav(favs)}</span>` : ''}</div>
            <span class="char-name">${esc(x.node.name.userPreferred)}</span><small>${esc(x.voiceActors[0]?.name.userPreferred ?? x.role)}</small></a>`;
    }).join('')}</div>` : '';
  const relStripHtml = m => m.relations.edges.length ? `<div class="strip rel-strip">${m.relations.edges.map(x => {
      const type = x.relationType.replace(/_/g, ' ');
      const sub = [x.node.format, x.node.status].filter(Boolean).map(s => s.replace(/_/g, ' ')).join(' · ');
      return `<a class="rel-card" href="${esc(x.node.siteUrl)}" target="_blank">
            <div class="rel-cover"><img loading="lazy" src="${esc(x.node.coverImage.extraLarge)}"><span class="rel-badge">${esc(type)}</span></div>
            <div class="rel-meta"><span class="rel-type">${esc(type)}</span><span class="rel-title">${esc(x.node.title.userPreferred)}</span><span class="rel-sub">${esc(sub)}</span></div>
          </a>`;
    }).join('')}</div>` : '';
  const staffStripHtml = m => m.staff.edges.length ? `<div class="strip staff-strip">${m.staff.edges.map(x =>
      `<a class="staff-card" href="${esc(x.node.siteUrl)}" target="_blank"><img loading="lazy" src="${esc(x.node.image.large)}"><span>${esc(x.node.name.userPreferred)}</span><small>${esc(x.role)}</small></a>`
    ).join('')}</div>` : '';
  function wireStrips(box) {
    box.querySelectorAll('.strip').forEach(wireStripScroll);
    box.querySelectorAll('.rel-strip').forEach(openInView);
    box.querySelectorAll('.char-card').forEach(card => {
      const frame = card.querySelector('.char-frame');
      if (!frame) return;
      card.addEventListener('mousemove', ev => {
        const r = frame.getBoundingClientRect();
        const px = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
        const py = Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height));
        frame.style.transform = `perspective(700px) rotateX(${((0.5 - py) * 24).toFixed(1)}deg) rotateY(${((px - 0.5) * 26).toFixed(1)}deg) scale(1.06)`;
        frame.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
        frame.style.setProperty('--my', (py * 100).toFixed(1) + '%');
      });
      card.addEventListener('mouseleave', () => { frame.style.transform = ''; });
    });
  }

  function renderInfo(m) {
    const descHtml = cleanHtml(m.description).replace(/(<br\s*\/?>\s*){3,}/g, '<br><br>').replace(/(\s|&nbsp;|<br\s*\/?>)+$/, '');
    const descBlock = descHtml
      ? `<div class="descwrap"><button class="more" data-act="more" title="Show description">${CHEVRON}</button><div class="desc">${descHtml}</div></div>`
      : '';

    const part = (title, strip) => strip && `<h3>${title}</h3>${strip}`;
    const charStrip = part('Characters', charStripHtml(m)), relStrip = part('Relations', relStripHtml(m)), staffStrip = part('Staff', staffStripHtml(m));

    const box = $l('.info');
    box.classList.add('fading');
    const html = `<div class="body">${descBlock}${charStrip}${relStrip}${staffStrip}</div>`;
    setTimeout(() => {
      if (!box.isConnected) return;
      box.innerHTML = html;
      wireStrips(box);
      box.scrollTop = 0;
      requestAnimationFrame(() => box.classList.remove('fading'));
    }, 120);
  }

  const STATUSES_A = { CURRENT: 'Watching', PLANNING: 'Plan to watch', COMPLETED: 'Completed', REPEATING: 'Rewatching', PAUSED: 'Paused', DROPPED: 'Dropped' };
  const STATUSES_M = { CURRENT: 'Reading', PLANNING: 'Plan to read', COMPLETED: 'Completed', REPEATING: 'Rereading', PAUSED: 'Paused', DROPPED: 'Dropped' };
  const statusMap = () => mediaType === 'ANIME' ? STATUSES_A : STATUSES_M;
  const closePops = () => root?.querySelectorAll('.pop').forEach(n => n.remove());
  const toDate = d => d?.year && d.month && d.day ? `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}` : '';
  const parseDate = iso => { const [year, month, day] = iso ? iso.split('-').map(Number) : [null, null, null]; return { year, month, day }; };

  function setValue(k, value) {
    const e = shown[index];
    drafts.set(e.id, { ...drafts.get(e.id), [k]: value });
    closePops(); // picked
    drawEditor(e);
  }
  function popup(anchor, cls) {
    closePops(); popAnchor = anchor;
    const pop = Object.assign(document.createElement('div'), { className: 'pop ' + cls });
    root.appendChild(pop);
    requestAnimationFrame(() => place(pop, anchor));
    return pop;
  }
  function place(pop, anchor) {
    const a = anchor.getBoundingClientRect(), below = innerHeight - a.bottom - 14, above = a.top - 14;
    const up = below < Math.min(pop.scrollHeight, 320) && above > below;
    pop.style.maxHeight = Math.max(below, above) + 'px';
    pop.style.minWidth = a.width + 'px';
    pop.style.left = Math.min(a.left, innerWidth - pop.offsetWidth - 8) + 'px';
    pop.style.top = (up ? Math.max(8, a.top - pop.offsetHeight - 6) : a.bottom + 6) + 'px';
  }
  function filterMenu(anchor) {
    const key = anchor.dataset.menu, [label, values] = menus[key];
    const all = key === 'sort' ? values : [['', 'Any ' + label.toLowerCase()], ...values];
    const pop = popup(anchor, '');
    pop.innerHTML = all.map(([v, n]) => `<button data-filter="${key}" data-to="${esc(v)}" class="${v === filters[key] ? 'on' : ''}">${key === 'season' ? seasonIcon(v) : ''}${esc(n)}</button>`).join('');
    place(pop, anchor);
  }
  function statusMenu(anchor) {
    const e = shown[index], now = drafts.get(e.id)?.status ?? e.status;
    popup(anchor, '').innerHTML = Object.entries(statusMap()).map(([k, n]) => `<button data-val="${k}" class="${k === now ? 'on' : ''}">${n}</button>`).join('');
  }
  function calendar(anchor, k, year, month) {
    const e = shown[index], value = toDate((drafts.get(e.id) ?? {})[k] ?? e[k]);
    const base = value ? new Date(value + 'T12:00') : new Date();
    const first = new Date(year ?? base.getFullYear(), month ?? base.getMonth(), 1);
    const y = first.getFullYear(), m = first.getMonth();
    const iso = d => toDate({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() });
    const nav = (label, ny, nm) => `<button data-go="${ny},${nm}" data-key="${k}">${label}</button>`;
    let days = '';
    for (let i = 0; i < 42; i++) {
      const d = new Date(y, m, 1 - first.getDay() + i);
      const cls = [d.getMonth() !== m && 'dim', iso(d) === iso(new Date()) && 'today', iso(d) === value && 'on'].filter(Boolean).join(' ');
      days += `<button data-day="${iso(d)}" data-key="${k}" class="${cls}">${d.getDate()}</button>`;
    }
    popup(anchor, 'cal').innerHTML = `<div class="top">${nav('«', y - 1, m)}${nav('‹', y, m - 1)}<b>${y}&emsp;${first.toLocaleString('en', { month: 'long' })}</b>${nav('›', y, m + 1)}${nav('»', y + 1, m)}</div>`
      + ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => `<small>${d}</small>`).join('') + days;
  }

  function drawEditor(e) {
    const form = $l('.form');
    if (!e) return (form.innerHTML = '');
    const v = { ...e, ...drafts.get(e.id) };
    const lists = drafts.get(e.id)?.customLists ?? e.customLists?.filter(c => c.enabled).map(c => c.name) ?? [];
    const max = { POINT_100: 100, POINT_10_DECIMAL: 10, POINT_10: 10, POINT_5: 5, POINT_3: 3 }[data.user.mediaListOptions.scoreFormat];
    const dis = mine ? '' : 'disabled';
    const date = (k, label) => `<div class="field">${label}<div class="date"><button class="pick" data-cal="${k}" ${dis}><span>▦</span>${toDate(v[k])}</button>${mine && toDate(v[k]) ? `<button class="x" data-day="" data-key="${k}" title="Clear">×</button>` : ''}</div></div>`;
    const stepBtn = (k, by, label) => `<button type="button" data-step="${by}" data-for="${k}" aria-label="${label} ${by > 0 ? 'up' : 'down'} by one"><svg viewBox="0 0 12 12"><path d="M2 6h8${by > 0 ? 'M6 2v8' : ''}"/></svg></button>`;
    const num = (k, label, extra) => `<div class="field"><div class="lab"><label for="af-${k}">${label}</label>${mine ? `<span class="steps">${stepBtn(k, -1, label)}${stepBtn(k, 1, label)}</span>` : ''}</div><input id="af-${k}" type="number" min="0" ${extra} data-k="${k}" value="${v[k] ?? 0}" ${dis}></div>`;
    const check = (attr, label, on) => `<label class="check"><input type="checkbox" ${attr} ${on ? 'checked' : ''} ${dis}>${esc(label)}</label>`;
    const banner = e.media.bannerImage, studio = mediaType === 'ANIME' ? mainStudio(e.media) : null;

    const headBrand = solo?.named ? `<img class="solo-cover" alt="" src="${esc(e.media.coverImage?.extraLarge)}"><b class="solo-title">${esc(e.media.title.userPreferred)}</b>` : mediaType === 'MANGA' ? magazineHtml(e.media) : studioHtml(studio);

    const progLabel = mediaType === 'ANIME' ? 'Episode Progress' : 'Chapter Progress';
    const progMax = mediaType === 'ANIME' ? e.media.episodes : e.media.chapters;
    const repLabel = mediaType === 'ANIME' ? 'Total Rewatches' : 'Total Rereads';

    form.innerHTML = `<div class="head"><div class="art" ${banner ? `style="background-image:url('${esc(banner)}')"` : ''}></div>
        ${seasonHtml(e.media)}
        <div class="${solo?.named ? 'solo-name' : 'studio'}">${headBrand}</div>
        ${mine ? `<button class="heart ${e.media.isFavourite ? 'on' : ''}" data-act="fav" title="Favorite">♥</button><button class="save" data-act="save">Save</button>` : ''}</div>
      <div class="fields">
        <div class="field">Status<button class="pick end" data-act="status" ${dis}>${statusMap()[v.status] ?? 'Not on your list'}${CHEVRON}</button></div>
        ${num('score', 'Score', `max="${max}" step="${max === 10 ? 0.1 : 1}"`)}
        ${num('progress', progLabel, progMax ? `max="${progMax}"` : '')}
        <div class="lists">Custom Lists${(e.customLists ?? []).map(c => check(`data-custom="${esc(c.name)}"`, c.name, lists.includes(c.name))).join('')}<hr>
          ${check('data-k="hiddenFromStatusLists"', 'Hide from status lists', v.hiddenFromStatusLists)}${check('data-k="private"', 'Private', v.private)}</div>
        ${date('startedAt', 'Start Date')}${date('completedAt', 'Finish Date')}${num('repeat', repLabel, '')}
        <label class="field notes">Notes<textarea rows="3" data-k="notes" ${dis}>${esc(v.notes)}</textarea></label>
        ${!mine ? '<p class="del">Read only</p>' : e.isNew ? '' : '<button class="del" data-act="delete">Delete</button>'}
      </div>`;
    clearTimeout(logoTimer);
    if (solo?.named) shrink($l('.solo-title'), el => el.offsetHeight <= 78, .6);
    else if (mediaType === 'MANGA') logoTimer = setTimeout(() => showMagazine(e.media, () => shown[index] === e && mediaType === 'MANGA' && $l('.head .studio')), 150);
    else logoTimer = setTimeout(() => addLogos(root), 120);
  }

  function editEntry(t) {
    const e = shown[index], k = t.dataset.k;
    const draft = drafts.get(e.id) ?? {};
    if (t.dataset.custom !== undefined) draft.customLists = [...root.querySelectorAll('[data-custom]:checked')].map(x => x.dataset.custom);
    else draft[k] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? Number(t.value) : t.value;
    drafts.set(e.id, draft);
    $l('[data-act="save"]').textContent = 'Save changes';
  }

  async function actList(name) {
    if (name === 'normal') { setNative(true); location.assign(userUrl(listUser, VIEWS[mediaType].path)); return; }
    if (name === 'shuffle') return go(Math.floor(Math.random() * shown.length));
    const e = shown[index], from = root;
    try {
      if (name === 'save') {
        const draft = drafts.get(e.id);
        if (!draft) return closeEntry();
        if (e.isNew && !draft.status) return toast('Choose a status first'); // AniList would pick one by itself
        const keys = Object.keys(draft);
        await gql(`mutation($mediaId:Int,${keys.map(k => `$${k}:${TYPES[k]}`).join(',')}){SaveMediaListEntry(mediaId:$mediaId,${keys.map(k => `${k}:$${k}`).join(',')}){id}}`, { mediaId: e.mediaId, ...draft });
        drafts.delete(e.id);
      } else if (name === 'fav') {
        const arg = mediaType === 'ANIME' ? 'animeId' : 'mangaId';
        await gql(`mutation($id:Int){ToggleFavourite(${arg}:$id){${mediaType.toLowerCase()}{pageInfo{total}}}}`, { id: e.mediaId });
      } else if (name === 'delete') {
        if (!confirm(`Remove "${e.media.title.userPreferred}" from your list?`)) return;
        await gql('mutation($id:Int){DeleteMediaListEntry(id:$id){deleted}}', { id: e.id });
        drafts.delete(e.id);
      }
      if (root !== from) return; // closed while it was saving
      if (solo) {
        for (const t of ['ANIME', 'MANGA']) { listCache.delete(listKey(solo.user, t)); listLoads.delete(listKey(solo.user, t)); } // the list decks fetch the change
        if (name !== 'fav') return closeEntry();
        e.media.isFavourite = !e.media.isFavourite;
        return drawEditor(e);
      }
      await loadList(e.mediaId);
    } catch (err) { toast('AniList said: ' + err.message); }
  }

  let lastStep = 0, wheelSum = 0;
  function ensureDeck(cold) {
    addSettings();
    closeEntry();
    if (root) {
      if (!!root.querySelector('.prof') === cold) return;
      root.remove(); root = null; nodes.clear();
    }
    root = document.createElement('div');
    root.id = 'afl';
    if (cold) root.classList.add('full');
    const initTitle = mediaType === 'ANIME' ? 'ANIME LIST' : 'MANGA LIST';
    root.innerHTML = `${cold ? '<div class="prof"></div>' : ''}<main><aside><h2><span class="af-lbar"></span><span class="af-lmask"><span class="af-ltxt">${initTitle}</span></span></h2><div class="af-controls">Loading…</div></aside><div class="stage"><div class="caption"></div></div><div class="bottom"><div class="box info"></div><div class="box form"></div></div></main>`;
    document.body.appendChild(root);
    wireList();
    $l('.stage').addEventListener('wheel', ev => {
      ev.preventDefault();
      wheelSum += ev.deltaY * (ev.deltaMode === 1 ? 40 : 1);
      if (Math.abs(wheelSum) < 30 || Date.now() - lastStep < 90) return;
      lastStep = Date.now();
      go(index + Math.sign(wheelSum));
      wheelSum = 0;
    }, { passive: false });

    if (cold) mountColdSidebar(listUser);
  }
  function wireList() {
    root.addEventListener('click', ev => {
      const b = ev.target.closest('button');
      if (solo && (b ? b.dataset.act === 'close' : ev.target.matches('.af-backdrop') && !$l('.pop'))) return closeEntry();
      if (!b) return ev.target.closest('.pop') ? undefined : closePops();
      const d = b.dataset;
      if (d.list !== undefined) { activeList = d.list || null; drawSidebar(); applyFilters(); }
      else if (d.step) {
        const box = $l(`[data-k="${d.for}"]`), to = Math.round((Number(box.value) + Number(d.step)) * 10) / 10;
        const next = Math.max(0, Math.min(box.max === '' ? Infinity : Number(box.max), to));
        if (next !== Number(box.value)) { box.value = next; editEntry(box); }
      }
      else if (d.act === 'status') statusMenu(b);
      else if (d.menu) filterMenu(b);
      else if (d.filter) { filters[d.filter] = d.to; closePops(); drawSidebar(); applyFilters(); }
      else if (d.act === 'more') {
        const open = $l('.desc')?.classList.toggle('open');
        b.classList.toggle('open', !!open);
        b.title = open ? 'Hide description' : 'Show description';
      }
      else if (d.val) setValue('status', d.val);
      else if (d.cal) calendar(b, d.cal);
      else if (d.go) { const [y, m] = d.go.split(',').map(Number); calendar(popAnchor, d.key, y, m); }
      else if (d.day !== undefined) setValue(d.key, parseDate(d.day));
      else if (d.act) actList(d.act);
    });
    root.addEventListener('input', ev => {
      const t = ev.target;
      if (t.dataset.yr) {
        const v = Number(t.value);
        if (t.dataset.yr === 'min') { filters.yearMin = Math.min(v, filters.yearMax); t.value = filters.yearMin; }
        else { filters.yearMax = Math.max(v, filters.yearMin); t.value = filters.yearMax; }
        updateYearFill();
        applyFilters();
      } else if (t.dataset.f) { filters[t.dataset.f] = t.value; applyFilters(); }
      else if (t.dataset.k || t.dataset.custom !== undefined) editEntry(t);
    });
    root.addEventListener('error', logoFailed, true);
  }

  /* ===== THE LIST EDITOR AS A WINDOW: "Open List Editor" on an activity card opens the same editor the lists use ===== */
  let entryRound = 0;
  async function openEntry(id, type) {
    const round = ++entryRound, lists = type === 'ANIME' ? 'animeList' : 'mangaList';
    try {
      const { Media: m, Viewer: me } = await gql(`query($id:Int){Media(id:$id){${MEDIA_FIELDS} mediaListEntry{${ENTRY_FIELDS}}} Viewer{name mediaListOptions{scoreFormat ${lists}{customLists}}}}`, { id });
      if (round !== entryRound || !['OVERVIEW', 'MEDIA'].includes(currentView) || !parseRoute()) return; // you went somewhere else
      const { mediaListEntry: own, ...media } = m;
      const e = own ? { ...own, media } : { id: 'new-' + id, mediaId: id, isNew: true, media, customLists: (me.mediaListOptions[lists]?.customLists ?? []).map(name => ({ name, enabled: false })) };
      closeEntry();
      closeListDeck(true); // a closed list deck is built again when you go back to it
      solo = { user: me.name, type: mediaType, focus: document.activeElement, named: currentView === 'MEDIA' }; // named: the page already shows the logo, so the head has the cover and title instead
      mediaType = type; mine = true;
      data = { user: { mediaListOptions: me.mediaListOptions }, lists: [{ name: '', entries: [e] }] };
      shown = [e]; index = 0;
      root = document.createElement('div');
      root.id = 'afl';
      root.className = 'solo open';
      root.innerHTML = `<div class="af-backdrop"></div><div class="solo-win" role="dialog" aria-modal="true" aria-label="${esc(media.title.userPreferred)}"><div class="box form"></div><button type="button" class="af-close" data-act="close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`;
      document.body.appendChild(root);
      wireList();
      drawEditor(e);
      $l('.af-close').focus({ preventScroll: true });
    } catch (err) { if (round === entryRound) toast('Could not open the list editor. AniList said: ' + err.message); }
  }
  function closeEntry() {
    if (!solo) return;
    const { type, focus } = solo;
    solo = null;
    shown.forEach(e => drafts.delete(e.id)); // closing without saving forgets the changes
    clearTimeout(logoTimer);
    root.remove(); root = null;
    mediaType = type; shown = []; index = 0;
    focus?.focus?.({ preventScroll: true });
  }
  let lastDrop = null; // the status button used last: AniList puts its menu at the end of the page, away from the card
  document.addEventListener('pointerover', ev => { lastDrop = ev.target.closest?.('.activity-entry [data-af-status-drop], .activity-entry .entry-dropdown') ?? lastDrop; }, true);
  document.addEventListener('click', ev => {
    const item = ev.target.closest?.('.el-dropdown-menu__item');
    if (!item || !/open list editor/i.test(item.textContent)) return;
    const menu = item.closest('.el-dropdown-menu'), opener = menu?.id && document.querySelector(`[aria-controls="${CSS.escape(menu.id)}"]`);
    const card = (opener || lastDrop)?.closest('.activity-entry') ?? item.closest('.activity-entry');
    const found = [...card?.querySelectorAll('.title[href], .cover[href]') ?? []].map(a => a.getAttribute('href').match(/\/(anime|manga)\/(\d+)/)).find(Boolean);
    if (!found) return; // not a card we know: AniList's own editor opens
    ev.preventDefault();
    ev.stopImmediatePropagation();
    for (const el of [menu, opener || lastDrop]) { // AniList closes its menu when the mouse leaves it, or on Escape
      el?.dispatchEvent(new MouseEvent('mouseleave'));
      el?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27 }));
    }
    openEntry(Number(found[2]), found[1].toUpperCase());
  }, true);

  /* ===== MANGA MAGAZINE LOGOS: looked up in the background, then remembered ===== */
  const MY_SERIES = { "JoJo's Bizarre Adventure: Steel Ball Run": 'Ultra Jump' }; // title: magazine
  const MY_MAGAZINES = {};                                                        // magazine: link to a logo
  const loadJson = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
  const saveJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const series = loadJson('af-mag3'); // media id -> { name, at }
  const logos = loadJson('af-logo3'); // magazine -> { url, at }
  const WEEK = 6048e5;
  const flat = t => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const wikiApi = host => `https://${host}/w/api.php?format=json&origin=*&`;
  const WIKI = wikiApi('en.wikipedia.org'), JAWIKI = wikiApi('ja.wikipedia.org'), DATA = wikiApi('www.wikidata.org');
  const NOT_A_LOGO = /commons|wiki|wikt|oojs|flag|icon|stub|edit|symbol|ambox|question|crystal|padlock|folder|book|portal|disambig|cover|issue|vol\d|tankobon/i;
  let jikanAt = 0;
  async function jikan(url) { // stays under Jikan's per-minute limit
    const turn = jikanAt = Math.max(Date.now(), jikanAt + 1100);
    await new Promise(r => setTimeout(r, turn - Date.now()));
    return getJson(url);
  }
  const tidyMagazine = name => {
    const often = name.match(/\((Weekly|Monthly)\)/)?.[1];
    return ((often ? often + ' ' : '') + name.replace(/\s*\(.*?\)/g, '')).replace(/Shounen/g, 'Shonen').replace(/Shoujo/g, 'Shojo').trim();
  };

  async function nameFromJikan(m) {
    const all = (await jikan('https://api.jikan.moe/v4/manga/' + m.idMal)).data?.serializations ?? [];
    return all.length ? tidyMagazine(all[all.length - 1].name) : '';
  }
  async function nameFromWikipedia(m) {
    const title = m.title.english || m.title.romaji;
    const hit = (await getJson(WIKI + 'action=query&list=search&srlimit=1&srsearch=' + encodeURIComponent(title + ' manga'))).query.search[0];
    if (!hit) return '';
    const a = flat(hit.title.replace(/\(.*?\)/g, '')), b = flat(title);
    if (!a.includes(b) && !b.includes(a)) return '';
    const page = (await getJson(WIKI + 'action=parse&prop=wikitext&page=' + encodeURIComponent(hit.title))).parse.wikitext['*'];
    const line = page.match(/\|\s*magazine\s*=([^\n]*(?:\n\s*\*[^\n]*)*)/i)?.[1] ?? '';
    const last = [...line.matchAll(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g)].pop();
    return last ? (last[2] ?? last[1]).replace(/'/g, '').replace(/ō/g, 'o').replace(/ū/g, 'u').trim() : '';
  }
  async function nameFromWikidata(m) {
    const hit = (await getJson(DATA + 'action=query&list=search&srsearch=' + encodeURIComponent('haswbstatement:P4087=' + m.idMal))).query.search[0];
    if (!hit) return '';
    const claims = (await getJson(DATA + 'action=wbgetentities&props=claims&ids=' + hit.title)).entities[hit.title].claims;
    const id = (claims.P1433 ?? claims.P123)?.[0]?.mainsnak.datavalue?.value.id;
    if (!id) return '';
    return (await getJson(DATA + 'action=wbgetentities&props=labels&languages=en&ids=' + id)).entities[id].labels.en?.value ?? '';
  }

  async function wikiFile(api, search, words) {
    const hit = (await getJson(api + 'action=query&list=search&srlimit=1&srsearch=' + encodeURIComponent(search))).query.search[0];
    if (!hit) return '';
    const page = Object.values((await getJson(api + 'action=query&prop=images&imlimit=60&titles=' + encodeURIComponent(hit.title))).query.pages)[0];
    const file = (page.images ?? []).map(i => i.title).find(t => !NOT_A_LOGO.test(t) && (/logo|ロゴ/i.test(t)
      ? !words.length || words.some(w => flat(t).includes(w)) || /[^\x00-\x7f]/.test(t.split(':')[1])
      : /\.svg$/i.test(t) && words.some(w => flat(t).includes(w))));
    if (!file) return '';
    const pic = Object.values((await getJson(api + 'action=query&prop=imageinfo&iiprop=url&iiurlwidth=320&titles=' + encodeURIComponent(file))).query.pages)[0];
    return pic.imageinfo?.[0]?.thumburl ?? '';
  }
  async function wikidataMagazine(name) {
    const hits = (await getJson(DATA + 'action=wbsearchentities&language=en&type=item&limit=6&search=' + encodeURIComponent(name))).search;
    const hit = hits.find(h => /magazine|manga|anthology|periodical|imprint/i.test(h.description ?? ''));
    return hit ? (await getJson(DATA + 'action=wbgetentities&props=claims|sitelinks&ids=' + hit.id)).entities[hit.id] : null;
  }
  async function findMagazineLogo(name) {
    if (MY_MAGAZINES[name]) return MY_MAGAZINES[name];
    const item = await wikidataMagazine(name).catch(() => null);
    const file = item?.claims?.P154?.[0]?.mainsnak.datavalue?.value;
    if (file && !NOT_A_LOGO.test(file)) return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=320`;
    const words = name.toLowerCase().split(/\W+/).filter(w => w.length > 2 && !['weekly', 'monthly', 'magazine', 'comic', 'comics'].includes(w));
    return await wikiFile(WIKI, name + ' manga magazine', words).catch(() => '')
      || (item?.sitelinks?.jawiki ? wikiFile(JAWIKI, item.sitelinks.jawiki.title, words).catch(() => '') : '');
  }

  const lookups = new Map();
  function once(key, job) {
    if (!lookups.has(key)) lookups.set(key, job().finally(() => lookups.delete(key)));
    return lookups.get(key);
  }
  const fresh = (old, value) => old && (value || Date.now() - old.at < WEEK); // misses are retried after a week
  async function magazineLogo(name) {
    const key = flat(name);
    if (fresh(logos[key], logos[key]?.url)) return logos[key].url;
    return once('logo:' + key, async () => {
      const began = Date.now(), url = await findMagazineLogo(name).catch(() => '');
      if (!url && lastBusy >= began) return ''; // refused, which doesn't mean that there is none
      logos[key] = { url, at: Date.now() };
      saveJson('af-logo3', logos);
      if (url) new Image().src = url;
      return url;
    });
  }
  async function magazineOf(media) {
    if (fresh(series[media.id], series[media.id]?.name)) return series[media.id].name;
    return once('series:' + media.id, async () => {
      let name = MY_SERIES[media.title.english] || MY_SERIES[media.title.romaji] || '', failed = false;
      for (const source of [nameFromJikan, nameFromWikipedia, nameFromWikidata]) {
        if (name || (source !== nameFromWikipedia && !media.idMal)) continue;
        name = await source(media).catch(() => { failed = true; return ''; });
      }
      if (name || !failed) { series[media.id] = { name, at: Date.now() }; saveJson('af-mag3', series); }
      return name;
    });
  }
  let magazinesFor = '';
  async function lookUpMagazines(user) {
    if (magazinesFor === user) return;
    magazinesFor = user;
    for (const e of allEntries()) {
      const name = await magazineOf(e.media);
      if (name) await magazineLogo(name);
    }
  }
  function magazineHtml(media) {
    const name = series[media.id]?.name;
    if (!name) return '';
    const url = logos[flat(name)]?.url;
    return `<a href="${esc(media.siteUrl)}" target="_blank" title="${esc(name)}">${url ? `<img src="${esc(url)}" alt="${esc(name)}">` : `<span class="af-mag-word">${esc(name)}</span>`}</a>`;
  }
  async function showMagazine(media, spot) { // spot(): where the logo goes, or nothing once you've moved on
    const paint = () => {
      const holder = spot(), html = magazineHtml(media);
      if (holder && holder.dataset.html !== html) { holder.innerHTML = html; holder.dataset.html = html; }
    };
    const had = series[media.id]?.name && logos[flat(series[media.id].name)]?.url;
    if (had) return;
    const name = await magazineOf(media);
    if (!name) return;
    paint();
    if (await magazineLogo(name)) paint();
  }

  /* ===== FAVORITES 5-CAROUSEL DECK ===== */
  let favTimers = [];
  const clearFavTimers = () => { favTimers.forEach(clearTimeout); favTimers = []; };

  function buildFavCarousel(title, items, mode = 'cover', showDivider = true) {
    const isStudio = mode === 'studio';
    const isStaff = mode === 'staff';
    const sec = document.createElement('section');
    sec.className = 'fav-sec';
    sec.innerHTML = `${showDivider ? '<div class="fav-div"></div>' : ''}<h3>${esc(title)}</h3>`;
    if (!items.length) {
      sec.innerHTML += '<div class="fav-empty">No favorites yet</div>';
      sec.afAnimateIn = delay => favTimers.push(setTimeout(() => sec.classList.add('sec-in'), delay));
      sec.afAnimateOut = () => sec.classList.remove('sec-in');
      return sec;
    }

    const stage = document.createElement('div');
    stage.className = 'fav-stage';
    const cap = document.createElement('div');
    cap.className = 'fav-cap';
    stage.appendChild(cap);
    sec.appendChild(stage);

    let idx = 0, wSum = 0, lastW = 0;
    const isProgress = mode === 'progress';
    let w = isStudio ? 348 : isStaff ? 234 : isProgress ? 130 : 196;

    const targetOf = i => {
      const d = i - idx, s = Math.sign(d), n = Math.abs(d);
      const shift = isStudio ? (w * 0.86 + (n - 1) * w * 0.44) : (w * 1.16 + (n - 1) * w * 0.50);
      return {
        tf: d ? `translateX(${s * shift}px) translateZ(-170px) rotateY(${-s * 54}deg)` : 'translateZ(60px)',
        flt: d ? `brightness(${Math.max(0.18, 0.52 - n * 0.05)}) blur(${Math.min(2.8, n * 0.55)}px)` : 'none',
        op: n > 8 ? 0 : 1,
        z: 20 - n,
        pe: n > 8 ? 'none' : 'auto'
      };
    };

    const els = items.map((it, i) => {
      const el = document.createElement('div');
      el.className = 'fav-item' + (isStudio ? ' studio-card' : isStaff ? ' staff-card' : isProgress ? ' prog-card' : '');
      if (isStudio) {
        const bgUrl = it.media?.nodes?.[0]?.coverImage?.extraLarge || it.media?.nodes?.[0]?.bannerImage || '';
        el.innerHTML = `<div class="st-box"><div class="st-bg" ${bgUrl ? `style="background-image:url('${esc(bgUrl)}')"` : ''}></div><div class="st-fg"><span class="af-mag-word">${esc(it.name)}</span></div></div><div class="st-ref" ${bgUrl ? `style="background-image:url('${esc(bgUrl)}')"` : ''}></div>`;
        getStudioLogo(it.name).then(url => {
          if (!url || !el.isConnected) return;
          const img = new Image(); img.alt = it.name;
          img.onload = () => el.querySelector('.st-fg')?.replaceChildren(img);
          img.src = url;
        });
      } else {
        const imgUrl = it.coverImage?.extraLarge || it.image?.large || '';
        el.innerHTML = `<img loading="lazy" src="${esc(imgUrl)}"><img loading="lazy" src="${esc(imgUrl)}">`;
      }
      if (isProgress) {
        const bar = Object.assign(document.createElement('div'), { className: 'prog-bar', innerHTML: progressBar(it.entry) });
        bar.onclick = ev => { ev.stopPropagation(); if (ev.target.closest('button')) addProgress(it, bar); };
        el.appendChild(bar);
      }
      el.onclick = () => i === idx ? window.open(it.siteUrl, '_blank', 'noopener') : render(i);
      stage.appendChild(el);
      return el;
    });

    function render(nextIdx) {
      idx = Math.max(0, Math.min(items.length - 1, nextIdx));
      els.forEach((el, i) => {
        const t = targetOf(i);
        el.classList.remove('af-shuffle-out');
        el.style.transition = '';
        el.style.transitionDelay = '';
        el.style.transform = t.tf;
        el.style.filter = t.flt;
        el.style.opacity = t.op;
        el.style.zIndex = t.z;
        el.style.pointerEvents = t.pe;
        el.classList.toggle('cur', i === idx);
      });
      const cur = items[idx];
      cap.textContent = cur?.title?.userPreferred || cur?.name?.userPreferred || cur?.name || '';
    }

    sec.afPrepRight = () => {
      sec.classList.remove('sec-in');
      els.forEach((el, i) => {
        const t = targetOf(i);
        el.classList.remove('af-shuffle-out');
        el.style.transition = 'none';
        el.style.transform = `translateX(${w * 6.2 + i * w * 0.45}px) translateZ(-170px) rotateY(-54deg)`;
        el.style.opacity = 0;
        el.style.zIndex = t.z;
      });
    };

    sec.afAnimateIn = baseDelay => {
      sec.afPrepRight();
      const cur = items[idx];
      cap.textContent = cur?.title?.userPreferred || cur?.name?.userPreferred || cur?.name || '';
      favTimers.push(setTimeout(() => {
        if (!sec.isConnected) return;
        sec.classList.add('sec-in');
        stage.offsetWidth;
        els.forEach((el, i) => {
          const t = targetOf(i);
          const d = Math.min(i, 8) * 45;
          el.style.transition = `transform .95s cubic-bezier(.16, 1, .3, 1) ${d}ms, filter .75s ease-out ${d}ms, opacity .65s ease-out ${d}ms`;
          el.style.transform = t.tf;
          el.style.filter = t.flt;
          el.style.opacity = t.op;
          el.style.pointerEvents = t.pe;
          favTimers.push(setTimeout(() => {
            if (el.isConnected) { el.style.transition = ''; el.style.transitionDelay = ''; }
          }, 1100 + d));
        });
      }, baseDelay));
    };

    sec.afAnimateOut = (dir = 1) => {
      sec.classList.remove('sec-in');
      els.forEach((el, i) => {
        el.classList.add('af-shuffle-out');
        el.style.transitionDelay = `${Math.min(i, 8) * 35}ms`;
        el.style.transform = `translateX(${dir * (w * 6.2 + i * w * 0.45)}px) translateZ(-170px) rotateY(${-dir * 54}deg)`;
        el.style.opacity = 0;
      });
    };

    if (isProgress) {
      // covers move under a mouse that stands still, and browsers only notice a hover once it moves. So remember where it is:
      // whichever cover is in front shows its count while the pointer is on that spot
      const point = ev => {
        const r = stage.getBoundingClientRect(), x = Math.abs(ev.clientX - r.left - r.width / 2), y = ev.clientY - r.top;
        stage.classList.toggle('hot', x < w * .53 && y > 8 && y < 13 + w * 1.55);
      };
      stage.addEventListener('mousemove', point);
      stage.addEventListener('wheel', point, { passive: true });
      stage.addEventListener('mouseleave', () => stage.classList.remove('hot'));
      els[0].classList.add('cur');
      new ResizeObserver(() => { const now = els[0].offsetWidth; if (now && now !== w) { w = now; if (sec.classList.contains('sec-in')) render(idx); } }).observe(stage);
    }

    stage.addEventListener('wheel', ev => {
      const sr = stage.getBoundingClientRect();
      const relX = (ev.clientX - sr.left) / sr.width;
      if (!isProgress && (relX < 0.25 || relX > 0.75)) return;
      if (items.length <= 1) return;
      const dy = (Math.abs(ev.deltaY) > Math.abs(ev.deltaX) ? ev.deltaY : ev.deltaX) * (ev.deltaMode === 1 ? 40 : 1);
      if (!dy) return;
      ev.preventDefault();
      ev.stopPropagation();
      wSum += dy;
      if (Math.abs(wSum) < 28 || Date.now() - lastW < 85) return;
      lastW = Date.now();
      render(idx + Math.sign(wSum));
      wSum = 0;
    }, { passive: false });

    return sec;
  }

  async function openFavDeck(u, baseDelay = 0, cold = false) {
    addSettings();
    clearFavTimers();
    if (favRoot && !!favRoot.querySelector('.prof') !== cold) {
      favRoot.remove(); favRoot = null;
    }
    if (!favRoot) {
      favRoot = document.createElement('div');
      favRoot.id = 'af-favs';
      if (cold) favRoot.classList.add('full');
      favRoot.innerHTML = `${cold ? '<div class="prof"></div>' : ''}<div class="fav-scroll"></div>`;
      document.body.appendChild(favRoot);
      if (cold) mountColdSidebar(u);
    }

    const scroller = favRoot.querySelector('.fav-scroll');
    const headerHtml = '<h2><span class="af-lbar"></span><span class="af-lmask"><span class="af-ltxt">FAVORITES</span></span></h2>';
    if (favUser !== u || !scroller.querySelector('.fav-sec')) {
      favUser = u;
      scroller.innerHTML = headerHtml + '<div class="fav-empty">Loading favorites…</div>';
      try {
        let favs = favCache.get(u.toLowerCase());
        if (!favs) {
          favs = (await gql(FAVS_Q, { name: u })).User?.favourites;
          if (favs) favCache.set(u.toLowerCase(), favs);
        }
        if (favUser !== u || !favRoot.isConnected) return;
        scroller.innerHTML = headerHtml;
        if (!favs) { scroller.innerHTML += '<div class="fav-empty">Could not load favorites.</div>'; return; }
        scroller.append(
          buildFavCarousel('Anime', favs.anime?.nodes || [], 'cover', true),
          buildFavCarousel('Manga', favs.manga?.nodes || [], 'cover', true),
          buildFavCarousel('Characters', favs.characters?.nodes || [], 'cover', true),
          buildFavCarousel('Staff', favs.staff?.nodes || [], 'staff', true),
          buildFavCarousel('Studios', favs.studios?.nodes || [], 'studio', true)
        );
      } catch (err) {
        if (scroller) scroller.innerHTML = `${headerHtml}<div class="fav-empty">Error: ${esc(err.message)}</div>`;
        return;
      }
    }

    const secs = [...scroller.querySelectorAll('.fav-sec')];
    secs.forEach(s => s.afPrepRight?.());
    scroller.scrollTop = 0;
    favTimers.push(setTimeout(() => {
      if (!favRoot || currentView !== 'FAVORITES') return;
      favRoot.classList.add('open', 'hdr-in');
      secs.forEach((s, i) => s.afAnimateIn?.(i * 500));
    }, baseDelay));
  }

  function closeFavDeck(hard = false, dir = 1, onDone = null) {
    clearFavTimers();
    if (!favRoot) { onDone?.(); return; }
    if (hard) {
      favRoot.classList.remove('open', 'hdr-in');
      favRoot.remove(); favRoot = null;
      onDone?.();
      return;
    }
    favRoot.classList.remove('hdr-in');
    favRoot.querySelectorAll('.fav-sec').forEach(s => s.afAnimateOut?.(dir));
    favTimers.push(setTimeout(() => {
      favRoot?.classList.remove('open');
      onDone?.();
    }, 680));
  }

  /* ===== STATS DECK ===== */
  let stKind = 'anime', stTab = 'overview', stSort = 'count', statsTimers = [];
  const clearStatsTimers = () => { statsTimers.forEach(clearTimeout); statsTimers = []; };
  const fmtMins = m => { const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60); return d ? `${d}d ${h}h` : `${h}h`; };
  const PIE_COLORS = ['#f97316', '#38bdf8', '#a855f7', '#22c55e', '#f43f5e', '#eab308'];

  function mediaLookup(u, type) {
    const map = new Map();
    const cached = listCache.get(listKey(u, type.toUpperCase()))?.data;
    cached?.lists?.forEach(l => l.entries.forEach(e => map.set(e.mediaId, e.media)));
    return map;
  }

  // full: every row in the legend; ordered: the rows keep their order, with colors of their own
  // what a pie and a bar have in common: the shares, their colors and the legend
  function shareParts(rows, key, { full = false, color = i => PIE_COLORS[i % PIE_COLORS.length], ordered = false } = {}) {
    const tot = Math.max(1, rows.reduce((a, b) => a + b.count, 0));
    const sorted = ordered ? rows : [...rows].sort((a, b) => b.count - a.count);
    const name = r => esc(String(r[key]).replace(/_/g, ' ')), pct = r => { const p = r.count / tot * 100; return p && p < .5 ? '<1%' : Math.round(p) + '%'; };
    const step = i => ordered ? `--step:${((i + 1) / sorted.length).toFixed(2)};` : ''; // for AMOLED Matrix, which has one color
    const data = (r, i) => `data-idx="${i}" data-lbl="${name(r)}" data-val="${esc(pct(r))} (${r.count.toLocaleString()})"`;
    const leg = (full ? sorted : sorted.slice(0, 4)).map((r, i) =>
      `<div class="st-pie-row" data-idx="${i}" style="${step(i)}"><span class="st-pie-dot" style="background:${color(i)}"></span><span class="st-pie-lbl">${name(r)}</span><span class="st-pie-pct">${esc(pct(r))}</span></div>`).join('');
    return { tot, sorted, color, step, pct, data, leg: `<div class="st-pie-leg">${leg}</div>` };
  }
  function buildPieCard(title, rows, key, options) {
    const { tot, sorted, color, step, data, leg } = shareParts(rows, key, options), R = 36, C = 2 * Math.PI * R;
    let off = 0;
    const arcs = sorted.map((r, i) => {
      const len = (r.count / tot) * C;
      const el = `<circle class="st-slice" ${data(r, i)} style="${step(i)}" cx="48" cy="48" r="${R}" fill="none" stroke="${color(i)}" stroke-width="18" stroke-dasharray="${(len + 0.4).toFixed(2)} ${Math.max(0, C - len - 0.4).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"/>`;
      off += len;
      return el;
    }).join('');
    return `<div class="st-pie-card"><h4>${title}</h4><div class="st-pie-inner"><svg viewBox="0 0 96 96">${arcs}</svg>${leg}</div></div>`;
  }
  function buildShareBar(title, rows, key, options) {
    const { sorted, color, step, data, leg } = shareParts(rows, key, { full: true, ...options });
    return `<div class="md-chart" tabindex="0" aria-label="${title}"><h4>${title}</h4><div class="md-bar">${sorted.map((r, i) => `<i class="st-slice" ${data(r, i)} style="${step(i)}--slice:${color(i)};flex-grow:${r.count}"></i>`).join('')}</div>${leg}</div>`;
  }

  function buildLineChart(title, points, id, close = false) { // close: the lowest value sits near the bottom instead of zero
    if (!points.length) return `<div class="st-chart"><div class="st-chart-head"><h4>${title}</h4></div><div class="st-svg-wrap"></div></div>`;
    const W = 1000, H = 100, px = 30, pyTop = 22, pyBot = 22;
    const maxV = Math.max(1, ...points.map(p => p.v)), least = Math.min(...points.map(p => p.v)), minV = close ? least - ((maxV - least) || 2) * .3 : 0;
    const coords = points.map((p, i) => {
      const x = points.length === 1 ? W / 2 : px + (i / (points.length - 1)) * (W - px * 2);
      const y = pyTop + (1 - (p.v - minV) / (maxV - minV)) * (H - pyTop - pyBot);
      return { x, y, xp: (x / W * 100).toFixed(2), yp: (y / H * 100).toFixed(2), ...p };
    });

    let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 0; i < coords.length - 1; i++) {
      const a = coords[i], b = coords[i + 1], mx = ((a.x + b.x) / 2).toFixed(1);
      d += ` C ${mx} ${a.y.toFixed(1)}, ${mx} ${b.y.toFixed(1)}, ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    }
    const baseY = H - pyBot;
    const areaD = `${d} L ${coords[coords.length - 1].x.toFixed(1)} ${baseY} L ${coords[0].x.toFixed(1)} ${baseY} Z`;
    const step = points.length > 18 ? Math.ceil(points.length / 14) : 1;

    const overlay = coords.map((c, i) => {
      const last = coords.length - 1, showLbl = i === last || (i % step === 0 && last - i >= step); // the last one always, without running into the one before it
      return `<div class="st-pt" style="left:${c.xp}%;top:${c.yp}%" data-lbl="${esc(c.l)}" data-val="${close ? c.v.toLocaleString() : c.v}"><span class="st-dot"></span></div>`
        + (showLbl ? `<span class="st-val" style="left:${c.xp}%;top:${c.yp}%">${close ? c.v.toLocaleString() : c.v}</span>` : '')
        + (showLbl ? `<span class="st-xlbl" style="left:${c.xp}%">${esc(c.l)}</span>` : '');
    }).join('');

    return `<div class="st-chart"><div class="st-chart-head"><h4>${title}</h4></div><div class="st-svg-wrap">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <defs><linearGradient id="afg-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="rgb(var(--af-accent,255,150,70))" style="stop-opacity:var(--af-chart-top)"/><stop offset="100%" stop-color="rgb(var(--af-accent,255,150,70))" style="stop-opacity:var(--af-chart-end)"/></linearGradient></defs>
        <path d="${areaD}" fill="url(#afg-${id})"/>
        <path d="${d}" fill="none" stroke="rgb(var(--af-accent,255,150,70))" stroke-width="2.4" vector-effect="non-scaling-stroke"/>
      </svg>${overlay}</div></div>`;
  }

  function renderStatsView() {
    if (!statsRoot) return;
    hideTip();
    const all = statsCache.get(statsUser?.toLowerCase());
    const body = statsRoot.querySelector('.st-body');
    if (!all || !body) return;
    const s = all[stKind];
    const isA = stKind === 'anime';
    if (!isA && (stTab === 'voiceActors' || stTab === 'studios')) stTab = 'overview';

    statsRoot.dataset.skind = stKind;
    statsRoot.classList.toggle('is-overview', stTab === 'overview');
    statsRoot.querySelectorAll('.st-kind button').forEach(b => b.classList.toggle('on', b.dataset.skind === stKind));
    statsRoot.querySelectorAll('.st-tabs button').forEach(b => b.classList.toggle('on', b.dataset.stab === stTab));

    if (stTab === 'overview') {
      const k1 = isA ? [s.count, 'Total Anime'] : [s.count, 'Total Manga'];
      const k2 = isA ? [s.episodesWatched, 'Episodes Watched'] : [s.chaptersRead, 'Chapters Read'];
      const k3 = isA ? [(s.minutesWatched / 1440).toFixed(1), 'Days Watched'] : [s.volumesRead, 'Volumes Read'];

      const scores = [...(s.scores || [])].sort((a, b) => a.score - b.score).map(x => ({ l: String(x.score), v: x.count }));
      const lenOrder = ['1', '2-6', '7-16', '17-28', '29-55', '56-100', '101+'];
      const lengths = [...(s.lengths || [])].filter(x => x.length)
        .sort((a, b) => (lenOrder.indexOf(a.length) + 99) - (lenOrder.indexOf(b.length) + 99))
        .map(x => ({ l: x.length, v: x.count }));
      const relYrs = [...(s.releaseYears || [])].filter(x => x.releaseYear).sort((a, b) => a.releaseYear - b.releaseYear).map(x => ({ l: String(x.releaseYear), v: x.count }));
      const watchYrs = [...(s.startYears || [])].filter(x => x.startYear).sort((a, b) => a.startYear - b.startYear).map(x => ({ l: String(x.startYear), v: x.count }));

      body.innerHTML = `<div class="st-ov-top">
          <div class="st-kpis">
            <div class="st-kpi"><b>${esc(k1[0])}</b><span>${k1[1]}</span></div>
            <div class="st-kpi"><b>${esc(k2[0])}</b><span>${k2[1]}</span></div>
            <div class="st-kpi"><b>${esc(k3[0])}</b><span>${k3[1]}</span></div>
            <div class="st-kpi has-alt">
              <div class="kpi-main"><b>${(s.meanScore || 0).toFixed(2)}</b><span>Mean Score</span></div>
              <div class="kpi-alt"><b>${(s.standardDeviation || 0).toFixed(2)}</b><span>Std Deviation</span></div>
            </div>
          </div>
          <div class="st-pies">
            ${buildPieCard('Format', s.formats || [], 'format')}
            ${buildPieCard('Status', s.statuses || [], 'status')}
            ${buildPieCard('Country', s.countries || [], 'country')}
          </div>
        </div>
        <div class="st-charts">
          ${buildLineChart('Score Distribution', scores, 'sc')}
          ${buildLineChart(isA ? 'Episode Count' : 'Chapter Count', lengths, 'len')}
          ${buildLineChart('Release Year', relYrs, 'rel')}
          ${buildLineChart(isA ? 'Watch Year' : 'Read Year', watchYrs, 'wt')}
        </div>`;
    } else {
      const type = stKind.toUpperCase();
      if (!listCache.has(listKey(statsUser, type))) {
        fetchList(statsUser, type).then(() => { if (currentView === 'STATS' && stTab !== 'overview') renderStatsView(); }, () => {});
      }

      const mMap = mediaLookup(statsUser, stKind);
      const thirdKey = isA ? 'minutesWatched' : 'chaptersRead';
      const thirdLbl = isA ? 'Time Watched' : 'Chapters Read';
      const rows = [...(s[stTab] || [])].sort((a, b) => (b[stSort] ?? 0) - (a[stSort] ?? 0)).slice(0, 30);

      body.innerHTML = `<div class="st-sort"><div class="st-seg">
          <button data-ssort="count" class="${stSort === 'count' ? 'on' : ''}">Count</button>
          <button data-ssort="meanScore" class="${stSort === 'meanScore' ? 'on' : ''}">Mean Score</button>
          <button data-ssort="${thirdKey}" class="${stSort === thirdKey ? 'on' : ''}">${thirdLbl}</button>
        </div></div>
        <div class="st-cards">${rows.map((r, i) => {
          const name = r.genre || r.tag?.name || r.voiceActor?.name?.userPreferred || r.studio?.name || r.staff?.name?.userPreferred || '';
          const url = r.voiceActor?.siteUrl || r.studio?.siteUrl || r.staff?.siteUrl || '';
          const av = r.voiceActor?.image?.large || r.staff?.image?.large || '';
          const covers = (r.mediaIds || []).map(id => mMap.get(id)).filter(Boolean).slice(0, 4);
          const thirdVal = isA ? fmtMins(r.minutesWatched || 0) : (r.chaptersRead || 0);
          const drawer = covers.length ? `<div class="st-drawer">${covers.map(m => `<a href="${esc(m.siteUrl)}" target="_blank" title="${esc(m.title.userPreferred)}"><img loading="lazy" src="${esc(m.coverImage.extraLarge)}"></a>`).join('')}</div>` : '';

          if (stTab === 'studios') {
            const bgUrl = covers[0]?.coverImage?.extraLarge || covers[0]?.bannerImage || '', logo = MY_LOGOS[name] || logoCache[name];
            const studioDrawer = covers.length
              ? `<div class="st-drawer st-d-studio">${covers.map(m => `<a href="${esc(m.siteUrl)}" target="_blank" title="${esc(m.title.userPreferred)}"><img loading="lazy" src="${esc(m.coverImage.extraLarge)}"></a>`).join('')}</div>`
              : '';
            return `<div class="st-card is-studio ${covers.length ? 'has-drawer' : ''}">
              <div class="st-sbg-wrap"><div class="st-sbg" ${bgUrl ? `style="background-image:url('${esc(bgUrl)}')"` : ''}></div></div>
              <span class="st-rank">${i + 1}</span>
              <a class="st-slogo" href="${esc(url)}" target="_blank" data-st-studio="${esc(name)}">${logo ? `<img decoding="sync" src="${esc(logo)}" alt="${esc(name)}">` : `<span class="af-mag-word">${esc(name)}</span>`}</a>
              <div class="st-sstats">
                <span>${r.count}<small>cnt</small></span>
                <span>${(r.meanScore || 0).toFixed(1)}%<small>avg</small></span>
                <span>${esc(thirdVal)}</span>
              </div>
              ${studioDrawer}
            </div>`;
          }

          return `<div class="st-card ${covers.length ? 'has-drawer' : ''}">
            <div class="st-chead">
              ${av ? `<img class="st-avatar" loading="lazy" src="${esc(av)}">` : ''}
              ${url ? `<a class="st-ctitle" href="${esc(url)}" target="_blank">${esc(name)}</a>` : `<span class="st-ctitle">${esc(name)}</span>`}
              <span class="st-rank">${i + 1}</span>
            </div>
            <div class="st-cnums">
              <div><b>${r.count}</b><small>Count</small></div>
              <div><b>${(r.meanScore || 0).toFixed(1)}%</b><small>Mean Score</small></div>
              <div><b>${esc(thirdVal)}</b><small>${thirdLbl}</small></div>
            </div>
            ${drawer}
          </div>`;
        }).join('')}</div>`;

      if (stTab === 'studios') {
        body.querySelectorAll('[data-st-studio]').forEach(async a => {
          const word = Object.assign(document.createElement('span'), { className: 'af-mag-word', textContent: a.dataset.stStudio });
          const ready = a.querySelector('img');
          if (ready) { ready.onerror = () => a.replaceChildren(word); return; }
          const url = await getStudioLogo(a.dataset.stStudio);
          if (!url || !a.isConnected) return;
          const img = Object.assign(new Image(), { alt: a.dataset.stStudio, src: url });
          img.onload = () => { a.replaceChildren(img); img.animate([{ opacity: 0 }, {}], 260); };
        });
      }
    }
    requestAnimationFrame(() => statsRoot?.classList.add('ready'));
  }

  async function openStatsDeck(u, baseDelay = 0, cold = false) {
    addSettings();
    clearStatsTimers();
    if (statsRoot && !!statsRoot.querySelector('.prof') !== cold) { statsRoot.remove(); statsRoot = null; }
    if (!statsRoot) {
      statsRoot = document.createElement('div');
      statsRoot.id = 'af-stats';
      if (cold) statsRoot.classList.add('full');
      statsRoot.innerHTML = `${cold ? '<div class="prof"></div>' : ''}<div class="st-scroll">
        <div class="st-top">
          <h2><span class="af-lbar"></span><span class="af-lmask"><span class="af-ltxt">STATS</span></span></h2>
          <div class="st-bar">
            <div class="st-seg st-kind"><button data-skind="anime">Anime</button><button data-skind="manga">Manga</button></div>
            <div class="st-seg st-tabs">
              <button data-stab="overview">Overview</button>
              <button data-stab="genres">Genres</button>
              <button data-stab="tags">Tags</button>
              <button data-stab="voiceActors" class="anime-only">Voice Actors</button>
              <button data-stab="studios" class="anime-only">Studios</button>
              <button data-stab="staff">Staff</button>
            </div>
          </div>
        </div>
        <div class="st-body"></div>
      </div>`;
      statsRoot.addEventListener('pointerover', ev => { // the stroke needs to know how tall the drawer is
        const card = ev.target.closest('.st-card.has-drawer');
        if (card) card.style.setProperty('--drawer', card.querySelector('.st-drawer').offsetHeight + 'px');
      });
      statsRoot.addEventListener('click', ev => {
        const b = ev.target.closest('button');
        if (!b) return;
        if (b.dataset.skind) { stKind = b.dataset.skind; renderStatsView(); }
        else if (b.dataset.stab) { stTab = b.dataset.stab; renderStatsView(); }
        else if (b.dataset.ssort) { stSort = b.dataset.ssort; renderStatsView(); }
      });
      document.body.appendChild(statsRoot);
      if (cold) mountColdSidebar(u);
    }
    statsRoot.classList.remove('ready', 'hdr-in');
    statsUser = u;
    const fetchP = statsCache.has(u.toLowerCase()) ? Promise.resolve() : gql(STATS_Q, { name: u })
      .then(d => { if (d.User?.statistics) statsCache.set(u.toLowerCase(), d.User.statistics); })
      .catch(err => { if (statsRoot) statsRoot.querySelector('.st-body').innerHTML = `<div class="st-panel">Error: ${esc(err.message)}</div>`; });

    statsTimers.push(setTimeout(async () => {
      if (!statsRoot || currentView !== 'STATS') return;
      statsRoot.classList.add('open', 'hdr-in');
      await fetchP;
      if (currentView === 'STATS') renderStatsView();
      preloadStats(u);
    }, baseDelay));
  }

  // Studio logos, studio backgrounds and faces, fetched a few at a time while you look at the Stats overview
  const statPics = new Map(); // user -> pictures, kept so the browser doesn't drop them
  async function preloadStats(u) {
    const s = statsCache.get(u.toLowerCase())?.anime;
    if (!s || statPics.has(u)) return;
    const pics = [], keep = src => { if (src) { const img = new Image(); img.src = src; pics.push(img); img.decode().catch(() => {}); } };
    statPics.set(u, pics);
    const top = list => ['count', 'meanScore', 'minutesWatched'].flatMap(by => [...(list || [])].sort((a, b) => (b[by] ?? 0) - (a[by] ?? 0)).slice(0, 30));
    const studios = [...new Set(top(s.studios))];
    try { await fetchList(u, 'ANIME'); } catch {}
    const media = mediaLookup(u, 'anime');
    studios.forEach(r => { const m = (r.mediaIds || []).map(id => media.get(id)).find(Boolean); keep(m?.coverImage?.extraLarge || m?.bannerImage); });
    top(s.voiceActors).slice(0, 30).concat(top(s.staff).slice(0, 30)).forEach(r => keep((r.voiceActor || r.staff)?.image?.large));
    const queue = studios.map(r => r.studio?.name).filter(Boolean);
    await Promise.all([1, 2, 3].map(async () => { while (queue.length) keep(await getStudioLogo(queue.shift())); }));
  }

  function closeStatsDeck(hard = false, onDone = null) {
    clearStatsTimers();
    if (!statsRoot) { onDone?.(); return; }
    if (hard) {
      statsRoot.classList.remove('open', 'hdr-in', 'ready');
      statsRoot.remove(); statsRoot = null;
      onDone?.();
      return;
    }
    statsRoot.classList.remove('hdr-in', 'ready');
    statsTimers.push(setTimeout(() => {
      statsRoot?.classList.remove('open');
      onDone?.();
    }, 340));
  }

  /* ===== SOCIAL DECK: people plaza, forum and messages ===== */
  const USER_ID_Q = 'query($n:String){User(name:$n){id}}';
  const PEOPLE_Q = kind => `query($id:Int!,$p:Int){Page(page:$p,perPage:50){pageInfo{hasNextPage} people:${kind}(userId:$id,sort:[USERNAME]){id name bannerImage avatar{large} options{profileColor}}}}`;
  const THREADS_Q = 'query($id:Int,$p:Int){Page(page:$p,perPage:20){pageInfo{hasNextPage} rows:threads(userId:$id,sort:[ID_DESC]){id title siteUrl viewCount replyCount createdAt isLocked user{name} categories{name}}}}';
  const COMMENTS_Q = 'query($id:Int,$p:Int){Page(page:$p,perPage:20){pageInfo{hasNextPage} rows:threadComments(userId:$id,sort:[ID_DESC]){id siteUrl createdAt likeCount isLiked comment thread{title siteUrl}}}}';
  const MESSAGES_Q = 'query($id:Int,$p:Int){Page(page:$p,perPage:20){pageInfo{hasNextPage} rows:activities(userId:$id,type:MESSAGE,sort:[ID_DESC]){... on MessageActivity{id siteUrl createdAt replyCount likeCount isLiked isPrivate message messenger{name avatar{large}}}}}}';
  const MAX_PAGES = 6;      // 50 people each
  const ON_STAGE = 140;     // characters walking around at once
  const socCards = () => store.get('social-view', 'plaza') === 'cards';
  const PROFILE_COLORS = { blue: '#3db4f2', purple: '#c063ff', green: '#4cca51', orange: '#ef881a', red: '#e13333', pink: '#fc9dd6', gray: '#677b94' };
  const socCache = new Map(); // user -> { id, following, followers, threads, comments, messages }
  const profileColor = p => {
    const c = p.options?.profileColor ?? 'blue';
    return PROFILE_COLORS[c] ?? (/^#[0-9a-f]{3,8}$/i.test(c) ? c : PROFILE_COLORS.blue);
  };
  let socPeople = { list: [] }; // whoever the current tab shows
  let socRoot = null, socUser = null, socTab = 'following', socTimers = [], plaza = null;
  const $s = q => socRoot?.querySelector(q);
  const clearSocTimers = () => { socTimers.forEach(clearTimeout); socTimers = []; };

  function ago(ts) {
    const s = Math.max(1, Date.now() / 1000 - ts);
    for (const [n, label] of [[31536000, 'year'], [2592000, 'month'], [604800, 'week'], [86400, 'day'], [3600, 'hour'], [60, 'minute']]) {
      const v = Math.floor(s / n);
      if (v) return `${v} ${label}${v > 1 ? 's' : ''} ago`;
    }
    return 'just now';
  }

  async function socData(u) {
    const key = u.toLowerCase();
    if (!socCache.has(key)) {
      const id = (await gql(USER_ID_Q, { n: u })).User.id;
      if (!socCache.has(key)) socCache.set(key, { id });
    }
    return socCache.get(key);
  }
  function people(mem, kind) {
    mem[kind] ??= (async () => {
      const list = [];
      let more = true;
      for (let p = 1; more && p <= MAX_PAGES; p++) {
        const page = (await gql(PEOPLE_Q(kind), { id: mem.id, p })).Page;
        list.push(...page.people);
        more = page.pageInfo.hasNextPage;
      }
      return { list, more };
    })();
    mem[kind].catch(() => { delete mem[kind]; });
    return mem[kind];
  }

  // Scrolling lists melt into the page at whichever end has more to show
  function fadeEdges(el) {
    const set = () => {
      const up = Math.min(44, el.scrollTop), down = Math.min(44, Math.max(0, el.scrollHeight - el.clientHeight - el.scrollTop - 1));
      el.style.setProperty('--fade-up', up + 'px'); el.style.setProperty('--fade-down', down + 'px');
    };
    el.classList.add('af-fade');
    el.addEventListener('scroll', set, { passive: true });
    el.addEventListener('load', set, true);
    const size = new ResizeObserver(set);
    size.observe(el);
    [...el.children].forEach(kid => size.observe(kid));
    new MutationObserver(set).observe(el, { childList: true });
  }

  // ---- red dots: people whose newest activity you haven't liked. Asked for 25 people per request, and only for people on screen ----
  const newest = new Map(); // user id -> { unliked, at }
  const visited = new Set(); // profiles you opened from here: checked again when you come back
  const toAsk = new Set();
  let asking = false, askTimer = null, dotWatcher = null;
  const dotsOn = () => store.get('social-badges', 'on') !== 'off';
  const NEWEST = id => `u${id}:Page(perPage:4){activities(userId:${id},type_not:MESSAGE,sort:[ID_DESC]){... on TextActivity{id isLiked isPinned createdAt} ... on ListActivity{id isLiked isPinned createdAt}}}`;
  const RECENT = 30 * 86400; // older than this isn't news
  const isNews = rows => { // messages never count (they are left out above), and neither does anything pinned
    const a = (rows ?? []).find(x => x?.id && !x.isPinned);
    return !!a && a.isLiked === false && Date.now() / 1000 - a.createdAt < RECENT;
  };
  function paintDots() {
    socRoot?.querySelectorAll('[data-person]').forEach(el => el.classList.toggle('has-news', dotsOn() && !!newest.get(Number(el.dataset.person))?.unliked));
  }
  async function askNewest() {
    if (asking || !(await viewerName())) return; // likes only mean something when you are logged in
    asking = true;
    for (let size = 25; toAsk.size && socRoot && dotsOn();) {
      const ids = [...toAsk].slice(0, size);
      try {
        const d = await gql(`query{${ids.map(NEWEST).join(' ')}}`);
        ids.forEach(id => { toAsk.delete(id); newest.set(id, { unliked: isNews(d['u' + id]?.activities), at: Date.now() }); });
        paintDots();
      } catch (err) { // too much for one request? ask for fewer, then give up quietly
        if (size < 5 || /too many/i.test(err.message)) toAsk.clear();
        size = Math.floor(size / 2);
      }
      await new Promise(done => setTimeout(done, 500));
    }
    asking = false;
  }
  function wantNewest(id) {
    if (Date.now() - (newest.get(id)?.at ?? 0) < 300000) return;
    toAsk.add(id);
    clearTimeout(askTimer);
    askTimer = setTimeout(askNewest, 200);
  }
  function watchDots() {
    dotWatcher?.disconnect();
    paintDots();
    if (!dotsOn()) return;
    if (!socCards()) return socRoot.querySelectorAll('.anii').forEach(el => wantNewest(Number(el.dataset.person)));
    dotWatcher = new IntersectionObserver(seen => seen.forEach(s => {
      if (!s.isIntersecting) return;
      dotWatcher.unobserve(s.target);
      wantNewest(Number(s.target.dataset.person));
    }), { root: $s('.soc-people'), rootMargin: '150px 0px' });
    socRoot.querySelectorAll('.soc-card').forEach(el => dotWatcher.observe(el));
  }
  window.addEventListener('focus', () => {
    if (!socRoot || !visited.size) return;
    visited.forEach(id => { newest.delete(id); wantNewest(id); });
    visited.clear();
  });
  function syncDotsBtn() {
    const b = $s('[data-soc="badges"]'), on = dotsOn();
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
    b.dataset.tip = on ? 'Hide unliked badges' : 'Show unliked badges';
    b.setAttribute('aria-label', b.dataset.tip);
  }

  // ---- the plaza: little characters that wander, and can be picked up and thrown ----
  function createPlaza(stage) {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const actors = new Map();
    let W = 0, H = 0, top = 0, last = 0, raf = 0, tick = 0, held = null, wander = !still, huddle = false, everyone = [];
    const rand = (a, b) => a + Math.random() * (b - a);
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const measure = () => { W = stage.clientWidth; H = stage.clientHeight; top = H * 0.3; };
    const bottom = () => H - 18;
    const sizeAt = y => 0.68 + 0.52 * clamp((y - top) / Math.max(1, bottom() - top), 0, 1);

    function spawn(person, mutual, drop) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'anii' + (mutual ? ' is-mutual' : '');
      el.setAttribute('aria-label', `${person.name}${mutual ? ' (mutual)' : ''}: open profile`);
      el.style.setProperty('--c', profileColor(person));
      el.innerHTML = `<span class="anii-shadow"></span><span class="anii-fig"><span class="anii-pin">${esc(person.name)}</span>
        <span class="anii-body"><i class="leg l"></i><i class="leg r"></i><i class="arm l"></i><i class="arm r"></i><i class="torso"></i></span>
        <span class="anii-head"><img draggable="false" alt="" src="${esc(person.avatar?.large)}"></span>${DOT}</span>`;
      el.dataset.person = person.id;
      const a = {
        person, el, fig: el.querySelector('.anii-fig'), shadow: el.querySelector('.anii-shadow'),
        x: rand(40, W - 40), y: rand(top + 10, bottom()), z: drop ? rand(260, 620) : 0,
        vx: 0, vy: 0, vz: 0, rot: 0, tx: 0, ty: 0, speed: rand(26, 52), wait: rand(0.2, 5), mode: drop ? 'air' : 'idle', zi: -1
      };
      el.addEventListener('pointerdown', ev => grab(ev, a));
      el.addEventListener('click', () => {
        if (a.dragged) { a.dragged = false; return; }
        visited.add(person.id);
        window.open(`/user/${encodeURIComponent(person.name)}/`, '_blank', 'noopener');
      });
      stage.appendChild(el);
      actors.set(person.id, a);
      paint(a);
      return a;
    }
    // change pose smoothly: every limb eases from wherever it was into the new pose
    function pose(a, change) {
      const limbs = still ? [] : [...a.el.querySelectorAll('.arm, .leg, .anii-head')], from = limbs.map(l => getComputedStyle(l).transform);
      change(a.el.classList);
      limbs.forEach((l, i) => l.animate([{ transform: from[i] }, {}], { duration: 280, fill: 'backwards', easing: 'cubic-bezier(.3, .7, .4, 1)' }));
    }
    const drop = id => { const a = actors.get(id); if (a && a !== held) { a.el.remove(); actors.delete(id); } };

    function grab(ev, a) {
      if (ev.button) return;
      a.dragged = false;
      const from = { x: ev.clientX, y: ev.clientY };
      let px = ev.clientX, py = ev.clientY, at = performance.now(), vx = 0, vy = 0;
      const box = stage.getBoundingClientRect();
      const move = e => {
        if (held !== a) {
          if (Math.hypot(e.clientX - from.x, e.clientY - from.y) < 6) return;
          held = a; a.mode = 'held'; a.dragged = true;
          pose(a, c => { c.add('held'); c.remove('walk', 'run'); });
        }
        const now = performance.now(), dt = Math.max(8, now - at) / 1000;
        vx = vx * 0.6 + (e.clientX - px) / dt * 0.4;
        vy = vy * 0.6 + (e.clientY - py) / dt * 0.4;
        px = e.clientX; py = e.clientY; at = now;
        a.tx = clamp(px - box.left, 20, W - 20);
        const hand = py - box.top + 62;             // where the feet would be under the cursor
        a.ty = clamp(hand + 26, top, bottom());
        a.lift = Math.max(20, a.ty - hand);
      };
      const end = () => {
        a.el.removeEventListener('pointermove', move);
        a.el.removeEventListener('pointerup', end);
        a.el.removeEventListener('pointercancel', end);
        if (held !== a) return;
        held = null;
        pose(a, c => c.remove('held'));
        if (performance.now() - at > 90) vx = vy = 0; // held still before letting go: just drop
        a.mode = 'air';
        a.vx = clamp(vx, -1500, 1500);
        a.vy = clamp(vy * 0.4, -420, 420);
        a.vz = clamp(-vy * 0.65, -200, 900);
        setTimeout(() => { a.dragged = false; }, 0);  // the click that follows a drag has already been ignored
      };
      a.el.setPointerCapture(ev.pointerId);
      a.el.addEventListener('pointermove', move);
      a.el.addEventListener('pointerup', end);
      a.el.addEventListener('pointercancel', end);
    }

    function step(a, dt) {
      if (a.mode === 'held') {
        const k = 1 - Math.exp(-dt * 22), dx = (a.tx - a.x) * k;
        a.x += dx; a.y += (a.ty - a.y) * k; a.z += (a.lift - a.z) * k;
        a.rot += (clamp(dx * 3.2, -38, 38) - a.rot) * (1 - Math.exp(-dt * 9));
        return;
      }
      if (a.mode === 'air') {
        a.vz -= 1700 * dt;
        a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt;
        a.rot += a.vx * dt * 0.35;
        if (a.x < 24 || a.x > W - 24) { a.x = clamp(a.x, 24, W - 24); a.vx *= -0.6; }
        if (a.y < top || a.y > bottom()) { a.y = clamp(a.y, top, bottom()); a.vy *= -0.5; }
        if (a.z <= 0) {
          a.z = 0;
          if (a.vz < -190) {
            a.vz *= -0.4; a.vx *= 0.6; a.vy *= 0.6; a.rot *= 0.3;
            a.el.classList.remove('land'); void a.el.offsetWidth; a.el.classList.add('land');
          } else { a.vx = a.vy = a.vz = 0; a.mode = 'idle'; a.wait = rand(0.5, 2.5); }
        }
        return;
      }
      a.rot *= Math.exp(-dt * 12);
      if (a.mode === 'walk' || a.mode === 'gather') {
        const run = a.mode === 'gather';
        if (!run && !wander) { a.mode = 'idle'; pose(a, c => c.remove('walk')); return; }
        const dx = a.tx - a.x, dy = a.ty - a.y, dist = Math.hypot(dx, dy), pace = (run ? 230 : a.speed) * sizeAt(a.y) * dt;
        if (dist <= pace) {
          a.x = a.tx; a.y = a.ty; a.mode = 'idle'; a.wait = rand(1.5, 7);
          pose(a, c => c.remove('walk', 'run'));
        } else { a.x += dx / dist * pace; a.y += dy / dist * pace; }
        return;
      }
      if (!wander || huddle) return;
      if ((a.wait -= dt) > 0) return;
      const angle = rand(0, Math.PI * 2), reach = rand(50, 230);
      a.tx = clamp(a.x + Math.cos(angle) * reach, 34, W - 34);
      a.ty = clamp(a.y + Math.sin(angle) * reach * 0.5, top + 4, bottom());
      a.mode = 'walk';
      a.el.classList.add('walk');
    }
    // stop people standing inside each other
    function spread() {
      const ground = [...actors.values()].filter(a => a.mode === 'idle' || a.mode === 'walk');
      for (let i = 0; i < ground.length; i++) for (let j = i + 1; j < ground.length; j++) {
        const a = ground[i], b = ground[j], dx = b.x - a.x, dy = (b.y - a.y) * 2.2, d = Math.hypot(dx, dy);
        if (d >= 40) continue;
        const push = (40 - d) * 0.05, ux = d ? dx / d : 1, uy = d ? dy / d : 0;
        a.x = clamp(a.x - ux * push, 24, W - 24); b.x = clamp(b.x + ux * push, 24, W - 24);
        a.y = clamp(a.y - uy * push * 0.45, top, bottom()); b.y = clamp(b.y + uy * push * 0.45, top, bottom());
      }
    }
    function paint(a) {
      a.el.style.transform = `translate3d(${a.x.toFixed(1)}px,${a.y.toFixed(1)}px,0) scale(${sizeAt(a.y).toFixed(3)})`;
      a.fig.style.transform = a.z || Math.abs(a.rot) > 0.2 ? `translateY(${(-a.z).toFixed(1)}px) rotate(${a.rot.toFixed(1)}deg)` : '';
      a.shadow.style.transform = a.z ? `scale(${Math.max(0.35, 1 - a.z / 420).toFixed(2)})` : '';
      const zi = a === held ? 9999 : Math.round(a.y);
      if (zi !== a.zi) a.el.style.zIndex = a.zi = zi;
    }
    function frame(now) {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (wander && !huddle && ++tick % 3 === 0) spread();
      for (const a of actors.values()) {
        const quiet = a.mode === 'idle' && !wander && Math.abs(a.rot) < 0.2;
        step(a, dt);
        if (!quiet) paint(a);
      }
    }
    const resize = new ResizeObserver(() => {
      if (!stage.clientWidth) return; // hidden behind Forum or the card view: keep everyone where they are
      measure();
      actors.forEach(a => { a.x = clamp(a.x, 24, W - 24); a.y = clamp(a.y, top, bottom()); paint(a); });
    });
    resize.observe(stage);
    measure();

    return {
      set(list, mutuals) {
        if (stage.clientWidth) measure();
        everyone = list;
        huddle = false;
        const keep = new Set(list.slice(0, ON_STAGE).map(p => p.id));
        [...actors.keys()].forEach(id => { if (!keep.has(id)) drop(id); });
        list.slice(0, ON_STAGE).forEach(p => {
          const a = actors.get(p.id);
          if (a) a.el.classList.toggle('is-mutual', mutuals.has(p.id));
          else spawn(p, mutuals.has(p.id), !still);
        });
        this.mutuals = mutuals;
      },
      search(q) {
        q = q.trim().toLowerCase();
        stage.classList.toggle('searching', !!q);
        const hits = q ? everyone.filter(p => p.name.toLowerCase().includes(q)) : [];
        const base = new Set(everyone.slice(0, ON_STAGE).map(p => p.id)), found = new Set(hits.map(p => p.id));
        hits.slice(0, 40).forEach(p => { if (!actors.has(p.id)) spawn(p, this.mutuals.has(p.id), !still); });
        [...actors.keys()].forEach(id => { if (!base.has(id) && !found.has(id)) drop(id); });
        actors.forEach((a, id) => a.el.classList.toggle('hit', found.has(id)));
        return hits.length;
      },
      togglePause() { wander = !wander; if (wander) huddle = false; return !wander; },
      gather() {
        huddle = true;
        const order = [...actors.values()].filter(a => a !== held);
        const cx = W / 2, cy = top + (bottom() - top) * 0.52, gap = Math.min(26, (W * 0.42) / Math.sqrt(order.length || 1), (bottom() - top) * 0.92 / Math.sqrt(order.length || 1));
        order.forEach((a, i) => {
          const r = gap * Math.sqrt(i + 0.4), t = i * 2.39996;
          a.tx = clamp(cx + Math.cos(t) * r, 24, W - 24); a.ty = clamp(cy + Math.sin(t) * r * 0.5, top, bottom());
          a.z = 0; a.vx = a.vy = a.vz = 0; a.mode = 'gather';
          a.el.classList.add('walk', 'run');
        });
      },
      scatter() {
        huddle = false;
        const cx = W / 2, cy = (top + bottom()) / 2;
        actors.forEach(a => {
          if (a === held) return;
          const t = Math.atan2(a.y - cy, a.x - cx) + rand(-0.5, 0.5), v = rand(240, 760);
          a.vx = Math.cos(t) * v; a.vy = Math.sin(t) * v * 0.45; a.vz = rand(360, 700);
          a.mode = 'air';
          pose(a, c => c.remove('walk', 'run'));
        });
      },
      paused: () => !wander,
      count: () => actors.size,
      start() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } },
      stop() { cancelAnimationFrame(raf); raf = 0; },
      destroy() { this.stop(); resize.disconnect(); }
    };
  }

  const SOC_ICONS = {
    pause: '<svg viewBox="0 0 24 24"><path d="M9 5v14M15 5v14"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg>',
    gather: '<svg viewBox="0 0 24 24"><path d="M4 4l6 6M10 5v5H5M20 4l-6 6M14 5v5h5M4 20l6-6M10 19v-5H5M20 20l-6-6M14 19v-5h5"/></svg>',
    badges: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/></svg>',
    cards: '<svg viewBox="0 0 24 24"><path d="M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z"/></svg>',
    plaza: '<svg viewBox="0 0 24 24"><circle cx="12" cy="7" r="4"/><path d="M8 21v-5a4 4 0 0 1 8 0v5"/></svg>',
    scatter: '<svg viewBox="0 0 24 24"><path d="M10 10L4 4M4 9V4h5M14 10l6-6M20 9V4h-5M10 14l-6 6M4 15v5h5M14 14l6 6M20 15v5h-5"/></svg>'
  };
  const socMsg = text => `<div class="soc-empty">${esc(text)}</div>`;
  const syncPauseBtn = () => {
    const b = $s('[data-soc="pause"]');
    if (!b || !plaza) return;
    b.innerHTML = SOC_ICONS[plaza.paused() ? 'play' : 'pause'];
    b.dataset.tip = plaza.paused() ? 'Resume' : 'Pause';
    b.setAttribute('aria-label', b.dataset.tip);
  };

  function syncViewBtn() {
    const b = $s('[data-soc="view"]'), cards = socCards();
    b.innerHTML = SOC_ICONS[cards ? 'plaza' : 'cards'];
    b.dataset.tip = cards ? 'Plaza view' : 'Card view';
    b.setAttribute('aria-label', b.dataset.tip);
  }
  const DOT = '<span class="soc-dot" role="img" aria-label="You haven\'t liked their latest activity" title="You haven\'t liked their latest activity"></span>';
  const personCard = p => `<a class="soc-card" data-person="${p.id}" href="${esc(userUrl(p.name))}" target="_blank" rel="noopener" style="--c:${profileColor(p)}">
      ${p.bannerImage ? `<img class="soc-banner" loading="lazy" alt="" src="${esc(p.bannerImage)}">` : ''}
      <img class="soc-pfp" loading="lazy" alt="" src="${esc(p.avatar?.large)}"><span class="soc-name">${esc(p.name)}</span>${DOT}</a>`;
  function drawCards() {
    const q = $s('[data-soc="search"]').value.trim().toLowerCase();
    const hits = socPeople.list.filter(p => p.name.toLowerCase().includes(q));
    $s('.soc-cards').innerHTML = hits.map(personCard).join('');
    return hits.length;
  }

  function renderSocial() {
    if (!socRoot) return;
    const forum = socTab === 'forum', messages = socTab === 'messages', reading = forum || messages, cards = !reading && socCards();
    socRoot.classList.toggle('is-reading', reading);
    socRoot.classList.toggle('is-cards', cards);
    syncViewBtn();
    syncDotsBtn();
    socRoot.querySelectorAll('[data-soctab]').forEach(b => b.classList.toggle('on', b.dataset.soctab === socTab));
    $s('.soc-plaza').hidden = reading || cards;
    $s('.soc-people').hidden = !cards;
    $s('.soc-forum').hidden = !forum;
    $s('.soc-messages').hidden = !messages;
    if (reading || cards) plaza?.stop();
    if (forum) renderFeeds('threads', 'comments');
    else if (messages) renderFeeds('messages');
    else renderPeople();
  }

  async function renderPeople() {
    const u = socUser, tab = socTab, cards = socCards(), note = $s('.soc-note');
    const current = () => socRoot && socUser === u && socTab === tab && socCards() === cards && currentView === 'SOCIAL';
    if (!cards) {
      plaza ??= createPlaza($s('.soc-stage'));
      plaza.start();
      syncPauseBtn();
    }
    note.textContent = 'Loading…';
    try {
      const mem = await socData(u);
      const [following, followers] = await Promise.all([people(mem, 'following'), people(mem, 'followers')]);
      if (!current()) return;
      const fans = new Set(followers.list.map(p => p.id));
      const mutual = following.list.filter(p => fans.has(p.id)), mutualIds = new Set(mutual.map(p => p.id));
      const lists = { following: following.list, followers: followers.list, mutuals: mutual };
      const capped = { following: following.more, followers: followers.more, mutuals: following.more || followers.more };
      for (const k of Object.keys(lists)) $s(`[data-soctab="${k}"] small`).textContent = lists[k].length + (capped[k] ? '+' : '');
      socPeople = { list: lists[tab] };
      if (!cards) plaza.set(lists[tab], mutualIds);
      socRoot.querySelectorAll('.soc-stage .soc-empty, .soc-people .soc-empty').forEach(n => n.remove());
      if (!lists[tab].length) $s(cards ? '.soc-people' : '.soc-stage').insertAdjacentHTML('beforeend', socMsg(tab === 'following' ? 'Not following anyone yet' : tab === 'followers' ? 'No followers yet' : 'No mutuals yet'));
      searchPeople();
    } catch (err) { if (current()) note.textContent = 'Could not load: ' + err.message; }
  }
  function searchPeople() {
    const q = $s('[data-soc="search"]').value, total = $s(`[data-soctab="${socTab}"] small`).textContent;
    const cards = socCards(), hits = cards ? drawCards() : plaza.search(q), showing = cards ? socPeople.list.length : plaza.count();
    $s('.soc-note').textContent = q.trim() ? `${hits} match${hits === 1 ? '' : 'es'}`
      : parseInt(total, 10) > showing ? `Showing ${showing} of ${total}. Search to find the rest.` : '';
    watchDots();
  }

  // ---- forum: threads on the left, comments on the right ----
  const threadRow = t => `<a class="soc-thread" href="${esc(t.siteUrl)}" target="_blank" rel="noopener">
      <span class="soc-title">${esc(t.title)}</span>
      <span class="soc-meta">${(t.categories ?? []).slice(0, 2).map(c => `<em>${esc(c.name)}</em>`).join('')}<span>${esc(t.user?.name)}</span><span>${ago(t.createdAt)}</span>
        <span class="soc-nums">${(t.viewCount ?? 0).toLocaleString()} views</span><span>${(t.replyCount ?? 0).toLocaleString()} replies</span>${t.isLocked ? '<span>Locked</span>' : ''}</span></a>`;
  const HEART = '<svg viewBox="0 0 512 512"><path d="M462.3 62.6C407.5 15.9 326 24.3 275.7 76.2L256 96.5l-19.7-20.3C186.1 24.3 104.5 15.9 49.7 62.6c-62.8 53.6-66.1 149.8-9.9 207.9l193.5 199.8c12.5 12.9 32.8 12.9 45.3 0l193.5-199.8c56.3-58.1 53-154.3-9.8-207.9z"/></svg>';
  const BUBBLES = '<svg viewBox="0 0 576 512"><path d="M416 192c0-88.400-93.100-160-208-160S0 103.600 0 192c0 34.300 14.100 65.900 38 92-13.400 30.200-35.500 54.200-35.800 54.500-2.200 2.300-2.800 5.700-1.500 8.700S4.800 352 8 352c36.600 0 66.900-12.300 88.700-25 32.200 15.700 70.300 25 111.300 25 114.900 0 208-71.600 208-160zm122 220c23.900-26 38-57.700 38-92 0-66.900-53.500-124.200-129.300-148.100.9 6.600 1.300 13.300 1.300 20.100 0 105.900-107.700 192-240 192-10.800 0-21.300-.8-31.700-1.900C207.800 439.600 281.800 480 368 480c41 0 79.100-9.200 111.300-25 21.800 12.700 52.100 25 88.700 25 3.200 0 6.100-1.900 7.300-4.800 1.300-2.900.7-6.300-1.500-8.700-.3-.3-22.400-24.200-35.800-54.500z"/></svg>';
  const likeBtn = x => `<button type="button" class="soc-like ${x.isLiked ? 'on' : ''}" data-like="${x.id}" aria-pressed="${!!x.isLiked}" aria-label="Like"><b>${x.likeCount || ''}</b>${HEART}</button>`;
  const messageRow = m => `<article class="soc-comment" data-url="${esc(m.siteUrl)}">
      <header>${m.messenger ? `<a class="soc-from" href="${esc(userUrl(m.messenger.name))}" target="_blank" rel="noopener"><img alt="" loading="lazy" src="${esc(m.messenger.avatar?.large)}">${esc(m.messenger.name)}</a>` : '<span class="soc-from">Deleted user</span>'}${m.isPrivate ? '<em class="soc-tag">Private</em>' : ''}</header>
      <div class="soc-text">${withPreviews(postHtml(m.message))}</div>
      <footer><button type="button" class="soc-more" hidden>Show more</button><a class="soc-when" href="${esc(m.siteUrl)}" target="_blank" rel="noopener" title="Open this message"><time>${ago(m.createdAt)}</time></a>
        <a class="soc-like" href="${esc(m.siteUrl)}" target="_blank" rel="noopener" aria-label="Replies" title="Read and write replies"><b>${m.replyCount || ''}</b>${BUBBLES}</a>${likeBtn(m)}</footer></article>`;
  const commentRow = c => `<article class="soc-comment" data-url="${esc(c.siteUrl)}">
      <header><a href="${esc(c.thread?.siteUrl ?? c.siteUrl)}" target="_blank" rel="noopener" title="Open the whole thread">${esc(c.thread?.title ?? 'Deleted thread')}</a></header>
      <div class="soc-text">${withPreviews(postHtml(c.comment))}</div>
      <footer><button type="button" class="soc-more" hidden>Show more</button><a class="soc-when" href="${esc(c.siteUrl)}" target="_blank" rel="noopener" title="Open this comment"><time>${ago(c.createdAt)}</time></a>
        ${likeBtn(c)}</footer></article>`;

  // ---- plain links to anime and manga become small preview panels, like on AniList ----
  const MEDIA_URL = /https?:\/\/(?:www\.)?anilist\.co\/(anime|manga)\/(\d+)(?:\/[^\s<>"']*)?/i;
  const PREVIEW_Q = 'query($ids:[Int]){Page(perPage:50){media(id_in:$ids){id title{userPreferred} coverImage{large} format status season seasonYear startDate{year} averageScore}}}';
  const previews = new Map(); // media id -> details, or null when AniList has none
  function withPreviews(html) {
    const body = new DOMParser().parseFromString(html, 'text/html').body;
    const panel = (url, id) => {
      const a = document.createElement('a');
      a.className = 'soc-media'; a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.dataset.media = id;
      a.innerHTML = `<span class="soc-media-link">${esc(url)}</span>`;
      return a;
    };
    const whole = new RegExp(`^${MEDIA_URL.source}$`, 'i');
    body.querySelectorAll('a[href]').forEach(a => { // only bare links: ones with their own text stay as they are
      const m = a.textContent.trim().match(whole);
      if (m && !a.querySelector('img')) a.replaceWith(panel(m[0], m[2]));
    });
    const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT), texts = [];
    while (walk.nextNode()) if (MEDIA_URL.test(walk.currentNode.data) && !walk.currentNode.parentElement.closest('a, code, pre')) texts.push(walk.currentNode);
    for (let node of texts) for (let m; (m = node.data.match(MEDIA_URL));) {
      const rest = node.splitText(m.index);
      node = rest.splitText(m[0].length);
      rest.replaceWith(panel(m[0], m[2]));
    }
    return body.innerHTML;
  }
  const pretty = t => (t ?? '').replace(/_/g, ' ').toLowerCase().replace(/(^|\s)\w/g, c => c.toUpperCase());
  const FORMATS = { TV: 'TV', TV_SHORT: 'TV Short', OVA: 'OVA', ONA: 'ONA' };
  function fillPreview(a) {
    const m = previews.get(Number(a.dataset.media));
    if (!m) return;
    const when = m.season && m.seasonYear ? `${pretty(m.season)} ${m.seasonYear}` : m.startDate?.year;
    const facts = [pretty(m.status), when, m.averageScore ? m.averageScore + '%' : ''].filter(Boolean).join(' · ');
    a.classList.add('ready');
    a.innerHTML = `<img alt="" src="${esc(m.coverImage?.large)}"><span class="soc-media-info"><small>${esc(FORMATS[m.format] ?? pretty(m.format))}</small><b>${esc(m.title.userPreferred)}</b><span>${esc(facts)}</span></span>`;
  }
  // details are fetched only for links that are actually on screen, up to 50 at a time
  let wanted = new Set(), wantTimer = null;
  function askPreviews() {
    wantTimer = null;
    const ids = [...wanted].slice(0, 50);
    ids.forEach(id => wanted.delete(id));
    if (wanted.size) wantTimer = setTimeout(askPreviews, 700);
    gql(PREVIEW_Q, { ids }).then(d => {
      ids.forEach(id => previews.set(id, null));
      d.Page.media.forEach(m => previews.set(m.id, m));
      document.querySelectorAll('.soc-media:not(.ready)').forEach(fillPreview);
    }, () => ids.forEach(id => previews.delete(id))); // stays a normal link
  }
  function watchPreviews(col) {
    col.afWatcher?.disconnect();
    const watcher = col.afWatcher = new IntersectionObserver(seen => {
      for (const { isIntersecting, target } of seen) {
        if (!isIntersecting) continue;
        watcher.unobserve(target);
        const id = Number(target.dataset.media);
        if (previews.has(id)) fillPreview(target);
        else { previews.set(id, undefined); wanted.add(id); wantTimer ??= setTimeout(askPreviews, 120); }
      }
    }, { root: col, rootMargin: '200px' });
    col.querySelectorAll('.soc-media:not(.ready)').forEach(a => watcher.observe(a));
  }

  const FEEDS = { // the columns of the Forum and Messages views
    threads: { query: THREADS_Q, row: threadRow, empty: 'No threads yet' },
    comments: { query: COMMENTS_Q, row: commentRow, empty: 'No forum comments yet', like: ['THREAD_COMMENT', 'ThreadComment'] },
    messages: { query: MESSAGES_Q, row: messageRow, empty: 'No messages yet', like: ['ACTIVITY', 'MessageActivity'] }
  };

  // which comments need "Show more"? Images arrive in bursts, so this runs at most once per frame, reading first and writing after
  let measuring = 0;
  function measureComments() {
    measuring ||= requestAnimationFrame(() => {
      measuring = 0;
      const texts = [...(socRoot?.querySelectorAll('.soc-text:not(.open)') ?? [])];
      const long = texts.map(t => t.scrollHeight > t.clientHeight + 6);
      texts.forEach((t, i) => {
        if (t.classList.contains('clipped') === long[i]) return;
        t.classList.toggle('clipped', long[i]);
        t.parentElement.querySelector('.soc-more').hidden = !long[i];
      });
    });
  }
  function renderFeeds(...kinds) {
    for (const kind of kinds) {
      const col = $s(`[data-col="${kind}"]`);
      if (col.dataset.user === socUser) continue;
      col.dataset.user = socUser;
      col.innerHTML = socMsg('Loading…');
      loadFeed(kind);
    }
    measureComments();
  }
  async function loadFeed(kind, next = false) {
    const u = socUser, col = $s(`[data-col="${kind}"]`), { query, row, empty } = FEEDS[kind];
    try {
      const mem = await socData(u);
      const state = mem[kind] ??= { rows: [], page: 0, more: true };
      if (next || !state.page) {
        const page = (await gql(query, { id: mem.id, p: state.page + 1 })).Page;
        state.page++; state.added = page.rows.length; state.rows.push(...page.rows); state.more = page.pageInfo.hasNextPage;
      }
      if (!col?.isConnected || socUser !== u) return;
      // "Load more" only adds to the end, so your place and any opened comments stay as they were
      const html = (next ? state.rows.slice(-state.added) : state.rows).map(row).join('')
        + (state.more ? `<button type="button" class="soc-next" data-next="${kind}">Load more</button>` : '');
      if (next) { col.querySelector('.soc-next')?.remove(); col.insertAdjacentHTML('beforeend', html); }
      else col.innerHTML = state.rows.length ? html : socMsg(empty);
      measureComments();
      if (kind !== 'threads') watchPreviews(col);
    } catch (err) {
      if (!col?.isConnected) return;
      if (next) { const b = col.querySelector('.soc-next'); if (b) { b.disabled = false; b.textContent = 'Could not load. Try again'; } }
      else { delete col.dataset.user; col.innerHTML = socMsg('Could not load: ' + err.message); }
    }
  }
  async function toggleLike(btn) {
    const id = Number(btn.dataset.like), kind = btn.closest('.soc-col').dataset.col, [type, on] = FEEDS[kind].like, state = (await socData(socUser))[kind];
    const c = state?.rows.find(x => x.id === id);
    if (!c || btn.disabled) return;
    const show = () => {
      btn.classList.toggle('on', c.isLiked);
      btn.setAttribute('aria-pressed', c.isLiked);
      btn.querySelector('b').textContent = c.likeCount || '';
    };
    const flip = () => { c.isLiked = !c.isLiked; c.likeCount += c.isLiked ? 1 : -1; show(); };
    btn.disabled = true;
    flip();
    try {
      const now = (await gql(`mutation($id:Int){ToggleLikeV2(id:$id,type:${type}){... on ${on}{likeCount isLiked}}}`, { id })).ToggleLikeV2;
      if (now) { Object.assign(c, now); show(); }
    } catch (err) { flip(); toast('AniList said: ' + err.message); }
    btn.disabled = false;
  }

  function openSocialDeck(u, baseDelay = 0, cold = false) {
    addSettings();
    clearSocTimers();
    if (socRoot && !!socRoot.querySelector('.prof') !== cold) closeSocialDeck(true);
    if (!socRoot) {
      socRoot = document.createElement('div');
      socRoot.id = 'af-social';
      if (cold) socRoot.classList.add('full');
      const tab = (id, label) => `<button type="button" data-soctab="${id}">${label}<small></small></button>`;
      const tool = (id, tip) => `<button type="button" data-soc="${id}" data-tip="${tip}" aria-label="${tip}">${SOC_ICONS[id]}</button>`;
      socRoot.innerHTML = `${cold ? '<div class="prof"></div>' : ''}<div class="soc-main">
        <div class="st-top">
          <h2><span class="af-lbar"></span><span class="af-lmask"><span class="af-ltxt">SOCIAL</span></span></h2>
          <span class="soc-note" role="status"></span>
          <div class="st-bar">
            <div class="soc-tools"><input type="search" data-soc="search" placeholder="Search for an Anii" aria-label="Search for an Anii">
              <div class="st-seg">${tool('pause', 'Pause')}${tool('gather', 'Gather Aniis')}${tool('scatter', 'Scatter Aniis')}<button type="button" data-soc="view"></button>${tool('badges', '')}</div></div>
            <div class="st-seg">${tab('following', 'Following')}${tab('followers', 'Followers')}${tab('mutuals', 'Mutuals')}${tab('forum', 'Forum')}${tab('messages', 'Messages')}</div>
          </div>
        </div>
        <div class="soc-body">
          <div class="soc-plaza"><div class="soc-stage"><div class="soc-floor"></div></div></div>
          <div class="soc-people" hidden tabindex="0" aria-label="People"><div class="soc-cards"></div></div>
          <div class="soc-forum" hidden>
            <section><h3>Threads</h3><div class="soc-col" data-col="threads" tabindex="0" aria-label="Threads"></div></section>
            <section><h3>Comments</h3><div class="soc-col" data-col="comments" tabindex="0" aria-label="Comments"></div></section>
          </div>
          <div class="soc-messages" hidden>
            <section><h3>Messages</h3><div class="soc-col" data-col="messages" tabindex="0" aria-label="Messages"></div></section>
          </div>
        </div></div>`;
      socRoot.addEventListener('click', ev => {
        const spoiler = ev.target.closest('.markdown_spoiler');
        if (spoiler && !spoiler.classList.contains('shown')) { ev.preventDefault(); return spoiler.classList.add('shown'); }
        const b = ev.target.closest('button');
        const person = ev.target.closest('.soc-card');
        if (person) visited.add(Number(person.dataset.person));
        if (!b) { // anywhere else on a comment opens it, unless you were selecting text or clicked something of its own
          const comment = ev.target.closest('.soc-comment');
          if (comment && !ev.target.closest('a, video') && !String(getSelection())) window.open(comment.dataset.url, '_blank', 'noopener');
          return;
        }
        if (b.dataset.soctab) { socTab = b.dataset.soctab; renderSocial(); }
        else if (b.dataset.like) toggleLike(b);
        else if (b.dataset.next) { b.disabled = true; b.textContent = 'Loading…'; loadFeed(b.dataset.next, true); }
        else if (b.matches('.soc-more')) {
          const open = b.closest('.soc-comment').querySelector('.soc-text').classList.toggle('open');
          b.textContent = open ? 'Show less' : 'Show more';
        }
        else if (b.dataset.soc === 'view') { store.set('social-view', socCards() ? 'plaza' : 'cards'); renderSocial(); }
        else if (b.dataset.soc === 'badges') { store.set('social-badges', dotsOn() ? 'off' : 'on'); syncDotsBtn(); watchDots(); }
        else if (b.dataset.soc === 'pause') { plaza?.togglePause(); syncPauseBtn(); }
        else if (b.dataset.soc === 'gather' || b.dataset.soc === 'scatter') plaza?.[b.dataset.soc]();
      });
      socRoot.addEventListener('input', ev => { if (ev.target.dataset.soc === 'search') searchPeople(); });
      socRoot.addEventListener('load', ev => { if (ev.target.closest?.('.soc-text')) measureComments(); }, true);
      socRoot.querySelectorAll('.soc-col, .soc-people').forEach(fadeEdges);
      document.body.appendChild(socRoot);
      if (cold) mountColdSidebar(u);
    }
    if (socUser !== u) $s('[data-soc="search"]').value = '';
    socUser = u;
    socRoot.classList.remove('ready', 'hdr-in');
    socTimers.push(setTimeout(() => {
      if (!socRoot || currentView !== 'SOCIAL') return;
      socRoot.classList.add('open', 'hdr-in', 'ready');
      renderSocial();
    }, baseDelay));
  }

  function closeSocialDeck(hard = false, onDone = null) {
    clearSocTimers();
    const finish = () => { plaza?.stop(); onDone?.(); };
    if (!socRoot) return finish();
    if (hard) {
      plaza?.destroy(); plaza = null;
      socRoot.remove(); socRoot = null;
      return finish();
    }
    socRoot.classList.remove('hdr-in', 'ready');
    socTimers.push(setTimeout(() => { socRoot?.classList.remove('open'); finish(); }, 340));
  }

  /* ===== REVIEWS AND SUBMISSIONS: simple pages of scrolling lists ===== */
  const plainText = html => { // for the first lines of a review: no pictures, and nothing marked as a spoiler
    const body = new DOMParser().parseFromString(html ?? '', 'text/html').body;
    body.querySelectorAll('.markdown_spoiler, img, video, iframe, script, style').forEach(n => n.remove());
    body.querySelectorAll('br, p, div, li, h1, h2, h3, h4, h5, h6, blockquote, center, tr').forEach(n => n.after(' ')); // lines don't run into each other
    const text = body.textContent.replace(/~!.*?!~/gs, '')
      .replace(/(?:img\d*%?|youtube|webm)\([^)]*\)/gi, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // AniList leaves some posts' formatting marks in
      .replace(/^\s*(?:#{1,6}|>+)\s*/gm, '').replace(/~~~|~~|\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();
    return text.length > 600 ? text.slice(0, 600).replace(/\s\S*$/, '') + '…' : text;
  };
  const THUMB = '<svg viewBox="0 0 24 24"><path d="M2 10h4v11H2zM8 20.500V10l5-8c1.800 0 2.800 1.300 2.500 3L14.700 9H20c1.400 0 2.300 1.200 2 2.500l-1.900 7.700c-.2 1-1 1.800-2 1.800h-8c-.8 0-1.500-.2-2.100-.5z"/></svg>';
  const reviewRow = r => `<a class="rev-card" href="${esc(r.siteUrl)}" target="_blank" rel="noopener">
      ${r.media?.bannerImage ? `<img class="rev-banner" loading="lazy" alt="" src="${esc(r.media.bannerImage)}">` : ''}
      <img class="rev-cover" loading="lazy" alt="" src="${esc(r.media?.coverImage?.large)}">
      <span class="rev-main"><small>${esc(pretty(r.media?.type))} review</small><b>${esc(r.media?.title?.userPreferred)}</b>
        <span class="rev-sum">${esc(r.summary)}</span><span class="rev-body">${esc(plainText(r.body))}</span>
        <span class="rev-foot"><time>${ago(r.createdAt)}</time><span title="${r.rating ?? 0} of ${r.ratingAmount ?? 0} readers liked this review">${THUMB}${r.rating ?? 0}</span></span></span>
      ${r.score ? `<span class="rev-score" title="Score given"><b>${r.score}</b>/100</span>` : ''}</a>`;
  const SUB_STATUS = { ACCEPTED: 'ok', PARTIALLY_ACCEPTED: 'part', REJECTED: 'no', PENDING: 'wait' };
  const subRow = s => {
    const now = s.media ?? s.character ?? s.staff, made = s.submission, t = now?.title ?? made?.title, n = now?.name ?? made?.name;
    const title = t ? t.userPreferred || t.romaji || t.english || t.native : n?.userPreferred || n?.full;
    const pic = [now, made].map(x => x?.coverImage?.large ?? x?.image?.large).find(Boolean);
    const when = s.createdAt ? ago(s.createdAt) : '', notes = (s.notes ?? '').trim(), link = now?.siteUrl;
    const inside = `${pic ? `<img loading="lazy" alt="" src="${esc(pic)}">` : '<i class="sub-nopic"></i>'}<span class="soc-media-info"><small>${now ? 'Edit' : 'New entry'}<em class="${SUB_STATUS[s.status] ?? 'wait'}">${esc(pretty(s.status ?? 'PENDING'))}</em></small><b>${esc(title || 'Untitled')}</b><span>${when}${notes ? `<i class="sub-peek">${when ? ' · ' : ''}${esc(notes)}</i>` : ''}</span></span>`;
    const full = esc(notes).replace(/https?:\/\/(?:(?!&(?:quot|lt|gt|#39);)[^\s])+[^\s.,;:!?)\]]/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
    return `<article class="soc-comment sub-row">${link ? `<a class="sub-main" href="${esc(link)}" target="_blank" rel="noopener">${inside}</a>` : `<div class="sub-main">${inside}</div>`}${notes ? `<div class="sub-notes"><p>${full}</p></div>` : ''}</article>`;
  };
  const MEDIA_BITS = 'media{siteUrl title{userPreferred} coverImage{large}} submission{title{userPreferred romaji english native} coverImage{large}}';
  const personBits = kind => `${kind}{siteUrl name{userPreferred} image{large}} submission{name{full} image{large}}`;
  // Notes too long for their line open below the card, like the covers on the Stats page. At the bottom of a list, the list scrolls to make room.
  function noteDrawers(col) {
    let card = null, timer, reset;
    const shut = () => { clearTimeout(timer); card?.classList.remove('open'); card = null; };
    const open = row => {
      const line = row.querySelector('.soc-media-info > span'), notes = row.querySelector('.sub-notes');
      if (!notes || !(line.scrollWidth > line.clientWidth + 1 || /\n/.test(notes.textContent))) return;
      clearTimeout(reset);
      card = row;
      const area = col.getBoundingClientRect(), box = row.getBoundingClientRect();
      row.style.setProperty('--max', Math.max(90, Math.floor(area.height - box.height - 6)) + 'px');
      row.classList.add('open');
      const tall = notes.offsetHeight, over = box.bottom + tall + 6 - area.bottom;
      row.style.setProperty('--drawer', tall + 'px');
      if (over <= 0) return;
      const need = box.bottom + tall + 6 - col.lastElementChild.getBoundingClientRect().bottom;
      if (need > (parseFloat(col.style.paddingBottom) || 0)) col.style.paddingBottom = need + 'px';
      col.scrollBy({ top: Math.min(over, box.top - area.top), behavior: 'smooth' });
    };
    const aim = (row, wait) => {
      if (row === card) return;
      shut();
      if (row) timer = setTimeout(open, wait, row);
    };
    const leave = () => {
      shut();
      const room = parseFloat(col.style.paddingBottom) || 0;
      if (!room) return;
      col.scrollTo({ top: Math.min(col.scrollTop, Math.max(0, col.scrollHeight - room - col.clientHeight)), behavior: 'smooth' });
      clearTimeout(reset);
      reset = setTimeout(() => { col.style.paddingBottom = ''; }, 420);
    };
    col.addEventListener('pointerover', ev => aim(ev.target.closest('.sub-row'), 90));
    col.addEventListener('pointerleave', leave);
    col.addEventListener('focusin', ev => { if (ev.target.matches(':focus-visible')) aim(ev.target.closest('.sub-row'), 0); });
    col.addEventListener('focusout', ev => { if (!col.contains(ev.relatedTarget) && !col.matches(':hover')) leave(); });
  }
  const submissions = (label, one, field, bits, extra = '') => ({
    label, row: subRow, empty: `No ${one} submissions yet`,
    load: async (id, p) => (await gql(`query($id:Int,$p:Int){Page(page:$p,perPage:25){pageInfo{hasNextPage} rows:${field}(userId:$id${extra},sort:[ID_DESC]){id status notes createdAt ${bits}}}}`, { id, p }, 'internal')).Page
  });
  const PAGES = {
    REVIEWS: { title: 'REVIEWS', lists: {
      reviews: {
        label: 'Reviews', row: reviewRow, empty: 'No reviews yet',
        load: async (id, p) => (await gql('query($id:Int,$p:Int){Page(page:$p,perPage:15){pageInfo{hasNextPage} rows:reviews(userId:$id,sort:[CREATED_AT_DESC]){id siteUrl summary rating ratingAmount score createdAt body(asHtml:true) media{type title{userPreferred} coverImage{large} bannerImage}}}}', { id, p })).Page
      }
    } },
    SUBMISSIONS: { title: 'SUBMISSIONS', lists: {
      anime: submissions('Anime', 'anime', 'mediaSubmissions', MEDIA_BITS, ',type:ANIME'),
      manga: submissions('Manga', 'manga', 'mediaSubmissions', MEDIA_BITS, ',type:MANGA'),
      characters: submissions('Characters', 'character', 'characterSubmissions', personBits('character')),
      staff: submissions('Staff', 'staff', 'staffSubmissions', personBits('staff'))
    } }
  };
  const pages = {}; // view -> { root, user, timers }
  async function loadPageList(view, name, next = false) {
    const deck = pages[view], u = deck.user, col = deck.root.querySelector(`[data-list="${name}"]`), list = PAGES[view].lists[name];
    const current = () => pages[view] === deck && deck.user === u;
    try {
      const mem = await socData(u), state = mem['page-' + name] ??= { rows: [], page: 0, more: true };
      let added = state.rows;
      if (next || !state.page) {
        const page = await list.load(mem.id, state.page + 1);
        added = page.rows ?? [];
        state.page++; state.more = !!page.pageInfo?.hasNextPage; state.rows.push(...added);
      }
      if (!current()) return;
      const html = added.map(list.row).join('') + (state.more && state.rows.length ? `<button type="button" class="soc-next" data-more="${name}">Load more</button>` : '');
      if (next) { col.querySelector('.soc-next')?.remove(); col.insertAdjacentHTML('beforeend', html); }
      else col.innerHTML = state.rows.length ? html : socMsg(list.empty);
      const count = col.closest('section').querySelector('h3 small');
      if (count) count.textContent = state.rows.length ? state.rows.length + (state.more ? '+' : '') : '';
    } catch (err) {
      if (!current()) return;
      const b = next && col.querySelector('.soc-next');
      if (b) { b.disabled = false; b.textContent = 'Could not load. Try again'; }
      else { col.innerHTML = socMsg('Could not load: ' + err.message); col.dataset.failed = '1'; }
    }
  }
  function openPageDeck(view, u, delay = 0, cold = false) {
    addSettings();
    if (pages[view] && !!pages[view].root.querySelector('.prof') !== cold) closePageDeck(view, true);
    let deck = pages[view];
    if (!deck) {
      const { title, lists } = PAGES[view], names = Object.keys(lists), el = document.createElement('div');
      deck = pages[view] = { root: el, user: null, timers: [] };
      el.id = 'af-' + view.toLowerCase();
      el.className = 'af-page' + (cold ? ' full' : '');
      el.innerHTML = `${cold ? '<div class="prof"></div>' : ''}<div class="soc-main">
        <div class="st-top"><h2><span class="af-lbar"></span><span class="af-lmask"><span class="af-ltxt">${title}</span></span></h2></div>
        <div class="soc-body"><div class="${names.length > 1 ? 'sub-grid' : 'soc-messages'}">${names.map(n => `<section>${names.length > 1 ? `<h3>${lists[n].label}<small></small></h3>` : ''}<div class="soc-col" data-list="${n}" tabindex="0" aria-label="${lists[n].label}"></div></section>`).join('')}</div></div></div>`;
      el.addEventListener('click', ev => {
        const b = ev.target.closest('[data-more]');
        if (b) { b.disabled = true; b.textContent = 'Loading…'; loadPageList(view, b.dataset.more, true); }
      });
      el.querySelectorAll('.soc-col').forEach(fadeEdges);
      el.querySelectorAll('.sub-grid .soc-col').forEach(noteDrawers);
      document.body.appendChild(el);
      if (cold) mountColdSidebar(u);
    }
    deck.timers.forEach(clearTimeout);
    const fresh = deck.user !== u;
    deck.user = u;
    deck.root.classList.remove('ready', 'hdr-in');
    deck.root.querySelectorAll('.soc-col').forEach(col => {
      if (!fresh && !col.dataset.failed) return;
      delete col.dataset.failed;
      col.innerHTML = socMsg('Loading…');
      loadPageList(view, col.dataset.list);
    });
    deck.timers = [setTimeout(() => { if (currentView === view) deck.root.classList.add('open', 'hdr-in', 'ready'); }, delay)];
  }
  function closePageDeck(view, hard = false, onDone = null) {
    const deck = pages[view];
    deck?.timers.forEach(clearTimeout);
    if (!deck) return onDone?.();
    if (view === 'MEDIA') closePost();
    if (hard) { deck.root.remove(); delete pages[view]; if (view === 'MEDIA') dropFeed('MEDIA'); return onDone?.(); }
    deck.root.classList.remove('hdr-in', 'ready');
    deck.timers = [setTimeout(() => { deck.root.classList.remove('open'); onDone?.(); }, 340)];
  }

  /* ===== HOME DECK: live activity, lists in progress, forum, reviews and new titles ===== */
  let homeRoot = null, homeUser = null, homeTimers = [], homeId = null;
  const $h = q => homeRoot?.querySelector(q);
  const homeOpen = () => currentView === 'HOME' && !!homeRoot?.classList.contains('open');
  // the activity strip is on Home and on the Social view of a title. Only one is live; the other keeps its cards for when you come back
  let feedAt = 'HOME';
  const feedRoot = () => feedAt === 'HOME' ? homeRoot : pages.MEDIA?.root, $a = q => feedRoot()?.querySelector(q);
  const feedLive = () => !document.hidden && currentView === feedAt && !!$a('.hm-feed') && (feedAt === 'HOME' || mediaView === 'social');
  const MEDIA_FEEDS = { self: 'Your Activity', following: 'Following Activity', global: 'Global Activity' };
  const feedKind = () => { const kind = store.get(feedAt === 'HOME' ? 'home-feed' : 'media-feed', 'global'); return Object.hasOwn(feedAt === 'HOME' ? FEED_NAMES : MEDIA_FEEDS, kind) ? kind : 'global'; };
  const FEED_NAMES = { global: 'Global Activity', following: 'Following Activity' };
  const BELL = '<svg viewBox="0 0 24 24"><path d="M12 2a2 2 0 0 0-2 2v.6A7 7 0 0 0 5 11v5l-2 3h18l-2-3v-5a7 7 0 0 0-5-6.400V4a2 2 0 0 0-2-2zM9.500 20a2.500 2.500 0 0 0 5 0z"/></svg>';
  const DOTS = '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="2.200"/><circle cx="12" cy="12" r="2.200"/><circle cx="19" cy="12" r="2.200"/></svg>';
  const EYE = '<svg viewBox="0 0 24 24"><path d="M12 5C6.500 5 2.700 9.300 1.500 12c1.200 2.700 5 7 10.500 7s9.300-4.300 10.500-7C21.300 9.300 17.500 5 12 5zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8z"/></svg>';
  const agoShort = ts => {
    const s = Math.max(0, Date.now() / 1000 - ts);
    for (const [n, unit] of [[31536000, 'y'], [604800, 'w'], [86400, 'd'], [3600, 'h'], [60, 'm']]) if (s >= n) return Math.floor(s / n) + unit;
    return 'now';
  };
  const agoOf = t => t.dataset.long ? ago(Number(t.dataset.at)) : agoShort(Number(t.dataset.at));
  const timeTag = (ts, long) => `<time data-at="${ts}" ${long ? 'data-long="1"' : ''} data-tip="${esc(fullTime(new Date(ts * 1000)))}">${long ? ago(ts) : agoShort(ts)}</time>`;

  // ---- the activity strip: oldest on the left, newest on the right ----
  const acts = new Map(); // id -> { a, el }
  const ACT_FIELDS = 'id type siteUrl createdAt replyCount likeCount isLiked isSubscribed isLocked user{id name avatar{large}}';
  const FEED_Q = kind => `query($before:Int){Page(perPage:25){activities(${kind},type_not:MESSAGE,createdAt_lesser:$before,sort:[ID_DESC]){
    ... on TextActivity{${ACT_FIELDS} text} ... on ListActivity{${ACT_FIELDS} status progress media{siteUrl title{userPreferred} coverImage{extraLarge}}}}}}`;
  async function feedFilter() {
    const kind = feedKind(), id = mediaNow?.id;
    if (feedAt === 'HOME') return kind === 'following' ? 'isFollowing:true' : 'hasRepliesOrTypeText:true';
    return `mediaId:${id}` + (kind === 'following' ? ',isFollowing:true' : kind === 'self' ? `,userId:${(await socData(myName())).id}` : '');
  }
  const REPLY_FIELDS = 'id text createdAt likeCount isLiked user{name avatar{large}}';
  let missed = 0, feedRound = 0, feedEnd = false, loadingOlder = false;
  const parked = {};
  function dropFeed(at) { if (feedAt === at) { acts.clear(); feedRound++; } else delete parked[at]; }
  function feedFor(at, anew) {
    if (at !== feedAt) {
      parked[feedAt] = { acts: [...acts], missed, feedEnd };
      feedRound++; feedAt = at; acts.clear();
      for (const [id, x] of parked[at]?.acts ?? []) acts.set(id, x);
      ({ missed, feedEnd } = parked[at] ?? { missed: 0, feedEnd: false });
      delete parked[at];
    }
    if (anew || !acts.size) startFeed(); else pollFeed();
  }

  const whoLink = u => `<a class="hm-who" href="${esc(userUrl(u?.name ?? ''))}"><img alt="" src="${esc(u?.avatar?.large)}"><b>${esc(u?.name ?? 'Deleted user')}</b></a>`;
  const didText = a => {
    const s = `${a.status ?? ''}${a.progress ? ' ' + a.progress : ''}`.trim();
    return tidyAct(s.charAt(0).toUpperCase() + s.slice(1));
  };
  const bellTip = a => a.isSubscribed ? 'Unsubscribe' : 'Subscribe';
  const actTools = (a, long) => `<button type="button" class="hm-dots" data-do="more" aria-label="More">${DOTS}</button><button type="button" class="hm-bell ${a.isSubscribed ? 'on' : ''}" data-do="bell" data-tip="${bellTip(a)}" aria-label="Notifications for replies" aria-pressed="${!!a.isSubscribed}">${BELL}</button>${timeTag(a.createdAt, long)}`;
  // the same row as on profile cards: what was done, comments, likes
  const actButtons = (a, did) => `<div class="actions">${did ? `<span class="af-act">${esc(did)}</span>` : ''}<button type="button" class="action replies" data-do="replies" aria-label="Replies"><b>${a.replyCount || ''}</b>${BUBBLES}</button><button type="button" class="action likes ${a.isLiked ? 'on' : ''}" data-do="like" aria-label="Like" aria-pressed="${!!a.isLiked}"><b>${a.likeCount || ''}</b>${HEART}</button></div>`;
  function actCard(a) {
    const el = document.createElement('article');
    el.className = 'hm-card';
    el.dataset.id = a.id;
    const did = a.type === 'TEXT' ? '' : didText(a), tier = streakOf(did);
    if (tier) el.dataset.afStreak = tier;
    if (/^completed\b/i.test(did)) el.dataset.done = '1';
    el.innerHTML = `<header>${whoLink(a.user)}<span class="hm-tools">${actTools(a)}</span></header>${a.type === 'TEXT'
      ? `<div class="hm-text soc-text">${withPreviews(postHtml(a.text))}</div>`
      : `<a class="hm-title" href="${esc(a.media?.siteUrl)}">${esc(a.media?.title?.userPreferred)}</a><div class="hm-cover"><a href="${esc(a.media?.siteUrl)}" tabindex="-1" aria-hidden="true"><img alt="" src="${esc(a.media?.coverImage?.extraLarge)}"></a></div>`}
      ${actButtons(a, did)}`;
    return el;
  }
  // keep every copy of an activity (strip and open window) in step with its numbers
  function paintAct(a) {
    feedRoot()?.querySelectorAll(`[data-id="${a.id}"]`).forEach(el => {
      const like = el.querySelector('[data-do="like"]'), bell = el.querySelector('[data-do="bell"]'), put = (b, n) => { const t = b?.querySelector('b'); if (t && t.textContent !== String(n || '')) t.textContent = n || ''; };
      put(like, a.likeCount); put(el.querySelector('[data-do="replies"]'), a.replyCount);
      like?.classList.toggle('on', !!a.isLiked); if (bell) { bell.classList.toggle('on', !!a.isSubscribed); bell.dataset.tip = bellTip(a); }
    });
  }
  function syncArrows() { // no arrow where there is nothing more
    const f = $a('.hm-feed');
    if (!f) return;
    $a('.hm-arrow.l').classList.toggle('more', f.scrollLeft > 4 || (!feedEnd && acts.size > 0));
    $a('.hm-arrow.r').classList.toggle('more', f.scrollWidth - f.clientWidth - f.scrollLeft > 12);
  }
  const atNewest = f => f.scrollWidth - f.clientWidth - f.scrollLeft < 90;
  function mergeActs(rows, live) {
    const f = $a('.hm-feed');
    if (!f) return;
    const stay = live && atNewest(f), first = !acts.size, mark = [...f.children].find(c => c.offsetLeft + c.offsetWidth > f.scrollLeft), was = mark?.offsetLeft;
    let added = 0;
    for (const a of [...rows].reverse()) {
      if (!a?.id) continue;
      const old = acts.get(a.id);
      if (old) { if (!old.busy) { Object.assign(old.a, a); paintAct(old.a); } continue; }
      const el = actCard(a);
      const after = [...f.children].find(c => Number(c.dataset.id) > a.id);
      f.insertBefore(el, after ?? null);
      acts.set(a.id, { a, el });
      if (live && !after) { added++; el.classList.add('hm-fresh'); }
    }
    // the newest page is one unbroken stretch: a card inside it that AniList no longer sends was deleted or replaced
    if (live && rows.length > 1) {
      const ids = new Set(rows.map(a => a?.id)), from = Math.min(...[...ids].filter(Boolean));
      for (const [id, rec] of [...acts]) {
        rec.gone = id > from && !ids.has(id) && Date.now() / 1000 - rec.a.createdAt > 20 ? (rec.gone ?? 0) + 1 : 0;
        if (rec.gone > 1 && !rec.busy && openPost?.a.id !== id) dropAct(id);
      }
    }
    f.querySelector('.soc-empty')?.remove();
    fitTitles();
    watchPreviews(f);
    if (first) f.scrollLeft = f.scrollWidth;
    else if (mark?.isConnected && mark.offsetLeft !== was) nudge(f, mark.offsetLeft - was); // what you are looking at stays put
    if (added && !first) {
      if (stay) glide(f, f.scrollWidth);
      else { missed += added; showMissed(); }
    }
    if (stay && acts.size > 220) for (const id of [...acts.keys()].sort((x, y) => x - y).slice(0, 80)) { // a tab left open all day stays light
      const w = f.scrollWidth; acts.get(id).el.remove(); acts.delete(id); nudge(f, f.scrollWidth - w); feedEnd = false;
    }
    syncArrows();
  }
  function showMissed() {
    const b = $a('.hm-new');
    if (!b) return;
    b.hidden = !missed;
    b.firstElementChild.textContent = `${missed} new`;
  }
  async function loadFeedPage(older = false) {
    const round = feedRound, f = $a('.hm-feed');
    const before = older ? Math.min(...[...acts.values()].map(x => x.a.createdAt)) + 1 : undefined;
    const rows = (await gql(FEED_Q(await feedFilter()), { before })).Page.activities ?? [];
    if (round !== feedRound || !f?.isConnected) return;
    if (older && !rows.some(a => a?.id && !acts.has(a.id))) feedEnd = true;
    mergeActs(rows, !older);
    if (!acts.size) f.innerHTML = socMsg({ following: 'Nothing from the people you follow yet', self: 'Nothing from you yet' }[feedKind()] ?? 'No activity yet');
  }
  function startFeed() {
    feedRound++; acts.clear(); missed = 0; feedEnd = false; showMissed();
    const f = $a('.hm-feed');
    f.innerHTML = socMsg('Loading…');
    $a('.hm-pick span').textContent = (feedAt === 'HOME' ? FEED_NAMES : MEDIA_FEEDS)[feedKind()];
    feedRoot().querySelectorAll('[data-feed]').forEach(b => b.classList.toggle('on', b.dataset.feed === feedKind()));
    pollFeed(true);
  }
  // New activity every 3 seconds. AniList allows a limited number of requests a minute, so this slows down before that runs out
  let pollTimer = null, polling = false;
  const pollGap = () => {
    if (Date.now() < apiSlowUntil) return 12000;
    const used = apiTimes.filter(t => Date.now() - t < 60000).length;
    return used >= 27 ? 8000 : used >= 23 ? 5000 : 3000;
  };
  async function pollFeed(now = false) {
    clearTimeout(pollTimer);
    if (currentView !== feedAt || !$a('.hm-feed') || (feedAt === 'MEDIA' && mediaView !== 'social')) return;
    const round = feedRound;
    if ((now || !document.hidden) && !polling) {
      polling = true;
      try { await loadFeedPage(); }
      catch (err) { if (round === feedRound && !acts.size) { const f = $a('.hm-feed'); if (f) f.innerHTML = socMsg('Could not load: ' + err.message); } }
      polling = false;
      if (round !== feedRound) return pollFeed(true); // you switched feeds while this was loading
    }
    clearTimeout(pollTimer);
    pollTimer = setTimeout(pollFeed, feedAt === 'HOME' ? pollGap() : Math.max(9000, pollGap()));
  }
  document.addEventListener('visibilitychange', () => { if (feedLive()) pollFeed(); if (!document.hidden && homeOpen()) refreshLists(); });
  setInterval(() => {
    if (feedLive()) feedRoot().querySelectorAll('time[data-at]').forEach(t => { const s = agoOf(t); if (t.textContent !== s) t.textContent = s; });
  }, 15000);
  async function olderActs() {
    if (loadingOlder || feedEnd || !acts.size) return;
    loadingOlder = true;
    try { await loadFeedPage(true); } catch {}
    setTimeout(() => { loadingOlder = false; }, 700);
  }

  // ---- like, subscribe, delete ----
  const BOTH = fields => `... on ListActivity{${fields}} ... on TextActivity{${fields}}`;
  async function flipAct(id, key, ask) {
    const rec = acts.get(id) ?? (openPost?.a.id === id ? openPost : null);
    if (!rec || rec.busy) return;
    const flip = () => { rec.a[key] = !rec.a[key]; if (key === 'isLiked') rec.a.likeCount += rec.a.isLiked ? 1 : -1; paintAct(rec.a); };
    rec.busy = true;
    flip();
    const missing = err => /not found/i.test(err.message), send = async () => { Object.assign(rec.a, await ask(rec.a[key])); paintAct(rec.a); };
    try {
      try { await send(); }
      catch (err) { // a brand-new activity can need a moment before AniList accepts likes on it
        if (!missing(err)) throw err;
        await new Promise(done => setTimeout(done, 1500));
        await send();
      }
    } catch (err) {
      flip();
      if (!missing(err)) toast('AniList said: ' + err.message);
      else if (await stillThere(id)) toast('AniList still shows this activity but doesn\'t accept this from you.');
      else { dropAct(id); if (openPost?.a.id === id) closePost(); toast('This activity is gone. It was deleted, or replaced by a newer update.'); }
    }
    rec.busy = false;
  }
  const stillThere = async id => {
    try { return !!(await gql(`query($id:Int){Activity(id:$id){${BOTH('id')}}}`, { id })).Activity; }
    catch (err) { return !/not found/i.test(err.message); }
  };
  function dropAct(id) { acts.get(id)?.el.remove(); acts.delete(id); syncArrows(); }
  const likeAct = id => flipAct(id, 'isLiked', async () => (await gql(`mutation($id:Int){ToggleLikeV2(id:$id,type:ACTIVITY){${BOTH('likeCount isLiked')}}}`, { id })).ToggleLikeV2);
  const bellAct = id => flipAct(id, 'isSubscribed', async on => (await gql(`mutation($id:Int,$on:Boolean){ToggleActivitySubscription(activityId:$id,subscribe:$on){${BOTH('isSubscribed')}}}`, { id, on })).ToggleActivitySubscription);
  function moreMenu(btn, a) {
    const open = btn.parentElement.querySelector('.hm-more');
    feedRoot().querySelectorAll('.hm-more').forEach(m => m.remove());
    if (open) return;
    const menu = document.createElement('div'), own = a.user?.name?.toLowerCase() === myName().toLowerCase();
    menu.className = 'hm-more';
    menu.innerHTML = `<a href="${esc(a.siteUrl)}">Open activity page</a><button type="button" data-do="copy">Copy link</button>${own ? '<button type="button" data-do="delete">Delete</button>' : ''}`;
    btn.after(menu);
  }
  async function deleteAct(btn, id) {
    if (!btn.dataset.sure) { btn.dataset.sure = '1'; btn.textContent = 'Click again to delete'; return; }
    btn.disabled = true;
    try {
      await gql('mutation($id:Int){DeleteActivity(id:$id){deleted}}', { id });
      acts.get(id)?.el.remove(); acts.delete(id); closePost();
    } catch (err) { toast('AniList said: ' + err.message); btn.disabled = false; }
  }

  // ---- the window for replies and for writing a status ----
  let openPost = null; // { a, busy }
  function closePost() { document.querySelectorAll('.hm-post').forEach(x => x.remove()); openPost = null; }
  function postWindow(inner, id) {
    closePost();
    const box = document.createElement('div');
    box.className = 'hm-post' + (id ? '' : ' hm-compose');
    box.innerHTML = `<div class="af-backdrop" data-do="close"></div><button type="button" class="af-close" data-do="close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button><div class="hm-window" role="dialog" aria-modal="true" ${id ? `data-id="${id}"` : ''}>${inner}</div>`;
    feedRoot().appendChild(box);
    return box;
  }
  // AniList's format tools: [label, before, after] around the selection, or one mark before every line
  const FORMAT_TOOLS = {
    bold: ['Bold', '__', '__', '<path d="M7 4h6a4 4 0 0 1 0 8H7zM7 12h7a4 4 0 0 1 0 8H7z"/>'],
    italic: ['Italic', '_', '_', '<path d="M10 4h8M6 20h8M14 4l-4 16"/>'],
    underline: ['Underline', '<u>', '</u>', '<path d="M7 4v7a5 5 0 0 0 10 0V4M5 20.500h14"/>'],
    strike: ['Strikethrough', '~~', '~~', '<path d="M4 12h16M17 7c-1-2-3-3-5-3-3 0-5 1.500-5 4M7 16c0 2.500 2 4 5 4s5-1.500 5-4"/>'],
    spoiler: ['Spoiler', '~!', '!~', '<path d="M3 12c2-4 5-6 9-6s7 2 9 6c-2 4-5 6-9 6s-7-2-9-6zM4 4l16 16"/><circle cx="12" cy="12" r="2.500"/>'],
    header: ['Header', '# ', null, '<path d="M6 4v16M18 4v16M6 12h12"/>'],
    link: ['Link', '[', '](url)', '<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-6-6l-1.500 1.500M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 6 6l1.500-1.500"/>'],
    image: ['Image', 'img220(', ')', '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M4 17l5-5 3 3 3-3 5 5"/><circle class="f" cx="9" cy="9" r="1.400"/>'],
    youtube: ['YouTube video', 'youtube(', ')', '<rect x="2.500" y="5.500" width="19" height="13" rx="4"/><path class="f" d="M10 9l5 3-5 3z"/>'],
    webm: ['WebM video', 'webm(', ')', '<rect x="2.500" y="6" width="13" height="12" rx="2"/><path d="M15.500 11l6-3v8l-6-3"/>'],
    ordered: ['Numbered list', '1. ', null, '<path d="M10 6h11M10 12h11M10 18h11M3 4.500L4.500 4v4M3 14.500c0-2 3-2 3 0 0 1-3 2.500-3 3.500h3"/>'],
    bullets: ['Bullet list', '- ', null, '<path d="M9 6h12M9 12h12M9 18h12"/><circle class="f" cx="4" cy="6" r="1.600"/><circle class="f" cx="4" cy="12" r="1.600"/><circle class="f" cx="4" cy="18" r="1.600"/>'],
    center: ['Center', '~~~', '~~~', '<path d="M3 5h18M7 10h10M3 15h18M7 20h10"/>'],
    quote: ['Quote', '>', null, '<path class="f" d="M4 17V11.500C4 8 6 6 9.500 5.500V8C8 8.500 7.500 9.500 7.500 11H10v6zM14 17V11.500c0-3.500 2-5.500 5.500-6V8c-1.500.5-2 1.500-2 3H20v6z"/>'],
    code: ['Code', '`', '`', '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>']
  };
  function formatText(box, kind) {
    const [, before, after] = FORMAT_TOOLS[kind], { value, selectionStart: s, selectionEnd: e } = box, picked = value.slice(s, e);
    let from = s, text, a, b;
    if (after === null) { // whole lines
      from = value.lastIndexOf('\n', s - 1) + 1;
      const lines = value.slice(from, e).split('\n');
      text = lines.map((l, i) => (kind === 'ordered' ? `${i + 1}. ` : before) + l).join('\n');
      a = b = from + text.length;
    } else {
      const isUrl = kind === 'link' && /^https?:\/\/\S+$/.test(picked);
      text = isUrl ? `[](${picked})` : before + picked + after;
      if (isUrl) a = b = s + 1;
      else if (kind === 'link' && picked) { a = s + picked.length + 3; b = a + 3; } // "url" is selected, ready to paste over
      else { a = s + before.length; b = a + picked.length; }
    }
    box.focus();
    box.setSelectionRange(from, e);
    if (!document.execCommand('insertText', false, text)) box.setRangeText(text, from, e, 'end'); // the first one keeps undo working
    box.setSelectionRange(a, b);
  }
  const writeBox = (label, go, hint) => `<form class="hm-write" data-go="${go}"><div class="hm-fmt">${Object.entries(FORMAT_TOOLS).map(([k, [tip, , , icon]]) => `<button type="button" data-fmt="${k}" data-tip="${tip}" aria-label="${tip}"><svg viewBox="0 0 24 24">${icon}</svg></button>`).join('')}</div>
    <textarea rows="3" placeholder="${hint}" aria-label="${hint}"></textarea>
    <div class="hm-wfoot"><a href="/forum/thread/14" target="_blank" rel="noopener">Please read the site guidelines before posting</a><button type="button" data-do="cancel">Cancel</button><button type="submit">${label}</button></div></form>`;
  const replyRow = r => `<article class="hm-reply" data-reply="${r.id}"><header>${whoLink(r.user)}<span class="hm-rmeta"><button type="button" class="action likes ${r.isLiked ? 'on' : ''}" data-do="like-reply" aria-label="Like"><b>${r.likeCount || ''}</b>${HEART}</button>${timeTag(r.createdAt, true)}</span></header><div class="soc-text open">${postHtml(r.text)}</div></article>`;
  async function showPost(a) {
    const text = a.type === 'TEXT';
    const box = postWindow(`<div class="hm-tools">${actTools(a, true)}</div>
      <div class="hm-inner">${whoLink(a.user)}${text ? `<div class="soc-text open">${withPreviews(postHtml(a.text))}</div>`
        : `<a class="hm-ptitle" href="${esc(a.media?.siteUrl)}">${esc(a.media?.title?.userPreferred)}</a><a class="hm-pcover" href="${esc(a.media?.siteUrl)}" tabindex="-1" aria-hidden="true"><img alt="" src="${esc(a.media?.coverImage?.extraLarge)}"></a>`}${actButtons(a, text ? '' : didText(a))}</div>
      <div class="hm-below"><div class="hm-replies">${socMsg('Loading…')}</div>${a.isLocked ? '<p class="hm-locked">Replies are locked</p>' : writeBox('Reply', 'reply', 'Write a reply…')}</div>`, a.id);
    openPost = { a, box, replies: [] };
    watchPreviews(box.querySelector('.hm-window'));
    const mine = openPost, list = box.querySelector('.hm-replies');
    try {
      const rows = (await gql(`query($id:Int){Page(perPage:50){activityReplies(activityId:$id){${REPLY_FIELDS}}}}`, { id: a.id })).Page.activityReplies ?? [];
      if (openPost !== mine) return;
      mine.replies = rows;
      list.innerHTML = rows.map(replyRow).join('') || '<p class="hm-none">No replies yet</p>';
    } catch (err) { if (openPost === mine) list.innerHTML = `<p class="hm-none">Could not load: ${esc(err.message)}</p>`; }
  }
  async function likeReply(btn) {
    const r = openPost?.replies.find(x => x.id === Number(btn.closest('[data-reply]').dataset.reply));
    if (!r || btn.disabled) return;
    const flip = () => { r.isLiked = !r.isLiked; r.likeCount += r.isLiked ? 1 : -1; btn.classList.toggle('on', r.isLiked); btn.querySelector('b').textContent = r.likeCount || ''; };
    btn.disabled = true; flip();
    try { await gql('mutation($id:Int){ToggleLikeV2(id:$id,type:ACTIVITY_REPLY){... on ActivityReply{id}}}', { id: r.id }); } catch (err) { flip(); toast('AniList said: ' + err.message); }
    btn.disabled = false;
  }
  async function sendWriting(form) {
    const box = form.querySelector('textarea'), btn = form.querySelector('[type="submit"]'), text = box.value.trim();
    if (!text || btn.disabled) return;
    btn.disabled = true;
    try {
      if (form.dataset.go === 'reply') {
        const post = openPost, r = (await gql(`mutation($id:Int,$text:String){SaveActivityReply(activityId:$id,text:$text){${REPLY_FIELDS}}}`, { id: post.a.id, text })).SaveActivityReply;
        post.a.replyCount++; paintAct(post.a);
        post.replies.push(r);
        const list = post.box.querySelector('.hm-replies');
        list.querySelector('.hm-none')?.remove();
        list.insertAdjacentHTML('beforeend', replyRow(r));
        list.lastElementChild.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        box.value = '';
      } else {
        const a = (await gql(`mutation($text:String){SaveTextActivity(text:$text){${ACT_FIELDS} text}}`, { text })).SaveTextActivity;
        closePost();
        mergeActs([a], true);
        glide($a('.hm-feed'), $a('.hm-feed').scrollWidth);
      }
    } catch (err) { toast('AniList said: ' + err.message); }
    btn.disabled = false;
  }

  // ---- anime and manga in progress: count up right on the cover ----
  const PROGRESS_Q = `query($id:Int){${['ANIME', 'MANGA'].map(t => `${t}:Page(perPage:50){mediaList(userId:$id,type:${t},status_in:[CURRENT,REPEATING],sort:[UPDATED_TIME_DESC]){id mediaId status progress media{siteUrl episodes chapters title{userPreferred} coverImage{extraLarge}}}}`).join(' ')}}`;
  const totalOf = e => e.media.episodes ?? e.media.chapters ?? null;
  const progressBar = e => {
    const total = totalOf(e), done = e.status === 'COMPLETED' || (total && e.progress >= total);
    return done ? `<span>${e.status === 'COMPLETED' ? 'Completed' : `${e.progress}/${total}`}</span>` : `<span>${e.progress}<small>/${total ?? '?'}</small></span><button type="button" aria-label="Add one to ${esc(e.media.title.userPreferred)}"><svg viewBox="0 0 12 12"><path d="M2 6h8M6 2v8"/></svg></button>`;
  };
  function addProgress(it, bar) {
    const e = it.entry, total = totalOf(e);
    if (total && e.progress >= total) return;
    e.saved ??= e.progress;
    e.progress++;
    bar.innerHTML = progressBar(e);
    clearTimeout(e.timer);
    e.timer = setTimeout(async () => { // several quick clicks are saved once
      const ask = { mediaId: e.mediaId, progress: e.progress };
      if (total && e.progress >= total && e.status === 'CURRENT') ask.status = 'COMPLETED'; // the same as AniList's own + button
      const was = e.saved; e.saved = null;
      try {
        const now = (await gql('mutation($mediaId:Int,$progress:Int,$status:MediaListStatus){SaveMediaListEntry(mediaId:$mediaId,progress:$progress,status:$status){progress status}}', ask)).SaveMediaListEntry;
        if (e.saved == null) { e.progress = now?.progress ?? e.progress; e.status = now?.status ?? e.status; }
        for (const t of ['ANIME', 'MANGA']) { listCache.delete(listKey(homeUser, t)); listLoads.delete(listKey(homeUser, t)); } // the list decks fetch the new numbers
      } catch (err) { if (e.saved == null) e.progress = was; toast('Not saved. AniList said: ' + err.message); }
      bar.innerHTML = progressBar(e);
    }, 650);
  }
  async function loadProgress(quiet = false) {
    const spots = { ANIME: $h('[data-progress="ANIME"]'), MANGA: $h('[data-progress="MANGA"]') };
    try {
      const d = await gql(PROGRESS_Q, { id: homeId });
      for (const [type, spot] of Object.entries(spots)) {
        if (!spot?.isConnected) return;
        const items = (d[type]?.mediaList ?? []).map(e => ({ ...e.media, entry: e })), sign = JSON.stringify(items.map(i => [i.entry.id, i.entry.progress]));
        if (quiet && spot.dataset.sign === sign) continue; // nothing changed: leave the carousel where you had it
        spot.dataset.sign = sign;
        const sec = buildFavCarousel(type === 'ANIME' ? 'Anime in progress' : 'Manga in progress', items, 'progress', false);
        if (!items.length) sec.querySelector('.fav-empty').textContent = 'Nothing in progress';
        spot.replaceChildren(sec);
        sec.afAnimateIn(quiet ? 0 : 60);
      }
    } catch (err) { if (!quiet) Object.values(spots).forEach(s => { if (s) s.innerHTML = socMsg('Could not load: ' + err.message); }); }
  }

  // ---- forum, reviews and covers ----
  const PIN = '<svg class="hm-mark" viewBox="0 0 24 24" aria-label="Pinned"><path d="M8 2h8v2l-1.500 1v5l3.500 4v2h-5v5l-1 2-1-2v-5H6v-2l3.500-4V5L8 4z"/></svg>';
  const LOCK = '<svg class="hm-mark" viewBox="0 0 24 24" aria-label="Locked"><path d="M7 10V7a5 5 0 0 1 10 0v3h2v12H5V10zm2.500 0h5V7a2.500 2.500 0 0 0-5 0z"/></svg>';
  // the parts of a thread, the same on Home and on the Forum page
  const threadNums = (t, views = true) => `<span class="hm-nums">${views ? EYE + (t.viewCount ?? 0).toLocaleString() : ''}${BUBBLES}${(t.replyCount ?? 0).toLocaleString()}</span>`;
  const threadTitle = t => `<a class="hm-tt" href="${esc(t.siteUrl)}">${t.isSticky ? PIN : ''}${t.isLocked ? LOCK : ''}${esc(t.title)}</a>`;
  const threadBy = (t, made = false) => {
    const last = !made && t.replyUser, by = last || t.user;
    return `<span class="hm-by"><img alt="" src="${esc(by?.avatar?.large)}"><a href="${esc(last && t.replyCommentId ? `${t.siteUrl}/comment/${t.replyCommentId}` : t.siteUrl)}"><b>${esc(by?.name ?? 'Deleted user')}</b> ${last ? 'replied' : 'posted'} ${ago(last ? t.repliedAt ?? t.createdAt : t.createdAt)}</a></span>`;
  };
  const threadTags = (t, links = false) => {
    const tag = (name, find) => links ? `<a href="/forum/recent?${find}" data-find="${find}">${esc(name)}</a>` : `<em>${esc(name)}</em>`;
    return `<span class="hm-tags">${[...(t.categories ?? []).map(c => tag(c.name, 'category=' + c.id)), ...(t.mediaCategories ?? []).filter((m, i, all) => all.findIndex(x => x.title.userPreferred === m.title.userPreferred) === i).map(m => tag(m.title.userPreferred, 'media=' + m.id))].slice(0, 3).join('')}</span>`;
  };
  const threadText = t => plainText(postHtml(t.body)); // the raw post: AniList's ready-made HTML leaves some markdown and tags in
  const threadCell = (t, links, made) => `<article class="hm-thread"><div class="hm-tin">${threadTitle(t)}${threadNums(t)}
        <p>${esc(threadText(t).slice(0, 260))}</p>
        ${threadBy(t, made)}${threadTags(t, links)}</div></article>`;
  const reviewCard = (r, media) => `<a class="hm-review" href="${esc(r.siteUrl)}"><img alt="" loading="lazy" src="${esc(media?.bannerImage || media?.coverImage?.extraLarge)}">
      <span class="hm-rtxt"><b>Review of ${esc(media?.title?.userPreferred)} by ${esc(r.user?.name)}</b><i>${esc(r.summary)}</i><span title="${r.rating ?? 0} of ${r.ratingAmount ?? 0} readers liked this review">${THUMB}${r.rating ?? 0}</span></span></a>`;
  const COVERS = (type, sort) => `Page(perPage:5){media(${type}sort:[${sort}],isAdult:false){siteUrl type format status seasonYear startDate{year} title{userPreferred} coverImage{large}}}`;
  const HOME_PARTS = {
    threads: { q: 'Page(perPage:8){threads(sort:[REPLIED_AT_DESC]){id title body siteUrl viewCount replyCount repliedAt createdAt replyCommentId user{name avatar{large}} replyUser{name avatar{large}} categories{name} mediaCategories{title{userPreferred}}}}', rows: d => d.threads, row: t => threadCell(t) },
    reviews: { q: 'Page(perPage:4){reviews(sort:[ID_DESC]){siteUrl summary rating ratingAmount user{name} media{title{userPreferred} bannerImage coverImage{extraLarge}}}}', rows: d => d.reviews, row: r => reviewCard(r, r.media) },
    trending: { q: COVERS('', 'TRENDING_DESC') }, newAnime: { q: COVERS('type:ANIME,', 'ID_DESC') }, newManga: { q: COVERS('type:MANGA,', 'ID_DESC') }
  };
  const coverRow = m => `<a class="hm-pic" href="${esc(m.siteUrl)}" title="${esc(m.title.userPreferred)}"><img alt="" loading="lazy" src="${esc(m.coverImage?.large)}"><span><i>${esc(FORMATS[m.format] ?? pretty(m.format ?? m.type))}</i><b>${esc(m.title.userPreferred)}</b><small>${esc([m.seasonYear ?? m.startDate?.year, m.status === 'NOT_YET_RELEASED' ? 'Upcoming' : pretty(m.status)].filter(Boolean).join(' · '))}</small></span></a>`;
  async function loadParts(names, quiet = false) {
    const show = (name, page) => {
      const spot = $h(`[data-part="${name}"]`), part = HOME_PARTS[name];
      if (spot) spot.innerHTML = (part.rows ?? (d => d.media))(page).map(part.row ?? coverRow).join('') || socMsg(`No ${name === 'threads' || name === 'reviews' ? name : 'titles'} yet`);
    };
    const fail = (name, err) => { const spot = $h(`[data-part="${name}"]`); if (spot && !quiet) spot.innerHTML = socMsg('Could not load: ' + err.message); };
    try { // together in one request; one by one only if AniList refuses that
      const d = await gql(`query{${names.map(n => `${n}:${HOME_PARTS[n].q}`).join(' ')}}`);
      names.forEach(n => show(n, d[n]));
    } catch (err) {
      if (names.length === 1) return fail(names[0], err);
      for (const n of names) await loadParts([n], quiet);
    }
  }
  let listsAt = 0;
  function refreshLists() { // forum, reviews and progress: at most every two minutes
    if (!homeOpen() || document.hidden || Date.now() - listsAt < 120000 || !homeId) return;
    listsAt = Date.now();
    loadParts(['threads', 'reviews'], true);
    if (!homeRoot.querySelector('.hm-shelf:hover')) loadProgress(true);
  }
  setInterval(refreshLists, 20000);

  function foldForum(folded) { // the bar at the bottom; how you leave it is remembered
    $h('.hm-page').classList.toggle('folded', folded);
    $h('.hm-threads').inert = folded;
    $h('.hm-fold').setAttribute('aria-expanded', String(!folded));
  }
  const feedHtml = (names, write = false) => `<section class="hm-live">
        <div class="hm-head"><h2><span class="af-lbar"></span><button type="button" class="hm-pick" aria-haspopup="true"><span></span>${CHEVRON}</button></h2>
          <div class="hm-menu" hidden>${Object.entries(names).map(([k, n]) => `<button type="button" data-feed="${k}">${n}</button>`).join('')}</div>
          ${write ? `<button type="button" class="hm-status" data-do="write" data-tip="New status" aria-label="New status"><svg viewBox="0 0 24 24"><path d="M12 4v16M4 12h16"/></svg></button>` : ''}</div>
        <div class="hm-feed" tabindex="0" aria-label="Activity"></div>
        <button type="button" class="hm-arrow l" data-go="-1" aria-label="Older"><svg viewBox="0 0 24 24"><path d="M15 4l-8 8 8 8"/></svg></button><button type="button" class="hm-arrow r" data-go="1" aria-label="Newer"><svg viewBox="0 0 24 24"><path d="M9 4l8 8-8 8"/></svg></button>
        <button type="button" class="hm-new" data-do="newest" hidden><b></b><svg viewBox="0 0 24 24"><path d="M9 4l8 8-8 8"/></svg></button>
      </section>`;
  function wireFeed(el) { // scrolling: wheel, arrows and older cards
    const f = el.querySelector('.hm-feed'), live = el.querySelector('.hm-live');
    f.addEventListener('scroll', () => {
      if (f.scrollLeft < 1100) olderActs();
      if (missed && atNewest(f)) { missed = 0; showMissed(); }
      syncArrows();
    }, { passive: true });
    live.addEventListener('mousemove', ev => {
      const r = live.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width;
      live.dataset.zone = x < .33 ? 'l' : x > .67 ? 'r' : '';
    });
    live.addEventListener('mouseleave', () => { live.dataset.zone = ''; });
    f.addEventListener('wheel', ev => {
      const text = ev.target.closest('.hm-text');
      if (ev.ctrlKey || (text && text.scrollHeight > text.clientHeight + 4)) return;
      const d = (Math.abs(ev.deltaY) > Math.abs(ev.deltaX) ? ev.deltaY : ev.deltaX) * (ev.deltaMode === 1 ? 40 : 1);
      ev.preventDefault();
      glideBy(f, d * 1.3);
    }, { passive: false });
  }
  function wireActs(el) { // everything you can press on the cards and in their window
    el.addEventListener('submit', ev => { if (!ev.target.matches('.hm-write')) return; ev.preventDefault(); sendWriting(ev.target); });
    el.addEventListener('keydown', ev => { 
      if (!ev.target.matches('textarea') || !(ev.ctrlKey || ev.metaKey)) return;
      const kind = { b: 'bold', i: 'italic', u: 'underline' }[ev.key.toLowerCase()];
      if (ev.key === 'Enter') sendWriting(ev.target.form);
      else if (kind) { ev.preventDefault(); formatText(ev.target, kind); }
    });
    el.addEventListener('click', ev => {
      const t = ev.target, b = t.closest('button, [data-do]'), menu = $a('.hm-menu'), f = $a('.hm-feed');
      if (!t.closest('.hm-tools')) el.querySelectorAll('.hm-more').forEach(m => m.remove());
      if (menu && t.closest('.hm-pick')) { menu.hidden = !menu.hidden; return; }
      if (menu) menu.hidden = true;
      const spoiler = t.closest('.markdown_spoiler');
      if (spoiler && !spoiler.classList.contains('shown')) { ev.preventDefault(); return spoiler.classList.add('shown'); }
      const id = Number(t.closest('[data-id]')?.dataset.id), a = acts.get(id)?.a ?? (openPost?.a.id === id ? openPost.a : null);
      if (!b) { if (a && t.closest('.hm-text') && !t.closest('a') && !String(getSelection())) showPost(a); return; }
      if (b.dataset.feed) { if (b.dataset.feed !== feedKind()) { store.set(feedAt === 'HOME' ? 'home-feed' : 'media-feed', b.dataset.feed); startFeed(); } return; }
      if (b.dataset.fmt) return formatText(b.form.querySelector('textarea'), b.dataset.fmt);
      if (b.dataset.go) return glideBy(f, Number(b.dataset.go) * (f.clientWidth * .7));
      const act = b.dataset.do;
      if (act === 'fold') { const folded = store.get('home-forum', 'open') === 'open'; store.set('home-forum', folded ? 'closed' : 'open'); foldForum(folded); }
      else if (act === 'close') closePost();
      else if (act === 'newest') glide(f, f.scrollWidth);
      else if (act === 'write') postWindow(writeBox('Publish', 'status', 'Write a status…')).querySelector('textarea').focus();
      else if (act === 'cancel') { if (openPost) b.form.reset(); else closePost(); }
      else if (act === 'like-reply') likeReply(b);
      else if (!a) return;
      else if (act === 'like') likeAct(id);
      else if (act === 'bell') bellAct(id);
      else if (act === 'more') moreMenu(b, a);
      else if (act === 'replies') { if (openPost) openPost.box.querySelector('textarea')?.focus(); else showPost(a); }
      else if (act === 'delete') deleteAct(b, id);
      else if (act === 'copy') navigator.clipboard.writeText(a.siteUrl).then(() => { b.textContent = 'Copied'; }, () => {});
    });
  }
  function buildHome(cold) {
    const el = homeRoot = document.createElement('div');
    el.id = 'af-home';
    el.className = 'af-page' + (cold ? ' full' : '');
    const strip = (part, title) => `<section><h3>${title}</h3><div class="hm-pics" data-part="${part}">${socMsg('Loading…')}</div></section>`;
    el.innerHTML = `${cold ? '<div class="prof"></div>' : ''}<div class="hm-page">
      ${feedHtml(FEED_NAMES, true)}
      <section class="hm-shelf" data-progress="ANIME">${socMsg('Loading…')}</section><section class="hm-shelf" data-progress="MANGA">${socMsg('Loading…')}</section>
      <section class="hm-press"><h3>Recent reviews</h3><div class="hm-reviews" data-part="reviews">${socMsg('Loading…')}</div></section>
        <div class="hm-strips">${strip('trending', 'Trending anime &amp; manga')}${strip('newAnime', 'Newly added anime')}${strip('newManga', 'Newly added manga')}</div>
      <section class="hm-board"><header class="hm-bar"><button type="button" class="hm-fold" data-do="fold" aria-label="Show or hide forum activity"></button><h3><a href="/forum/overview">Forum activity</a></h3>${CHEVRON}</header><div class="hm-threads" data-part="threads">${socMsg('Loading…')}</div></section>
    </div>`;
    wireFeed(el);
    wireActs(el);
    document.body.appendChild(el);
    foldForum(store.get('home-forum', 'open') !== 'open');
    if (cold) mountColdSidebar(homeUser);
  }
  async function openHomeDeck(u, delay = 0, cold = false) {
    addSettings();
    homeTimers.forEach(clearTimeout); homeTimers = [];
    if (homeRoot && !!homeRoot.querySelector('.prof') !== cold) closeHomeDeck(true);
    const fresh = !homeRoot;
    homeUser = u;
    if (fresh) buildHome(cold);
    homeRoot.classList.remove('ready', 'hdr-in');
    homeTimers.push(setTimeout(() => {
      if (!homeRoot || currentView !== 'HOME') return;
      homeRoot.classList.add('open', 'hdr-in', 'ready');
      refit();
      if (!fresh) { feedFor('HOME'); refreshLists(); }
    }, delay));
    if (!fresh) return;
    feedFor('HOME', true);
    listsAt = Date.now();
    loadParts(['threads', 'reviews']);
    loadParts(['trending', 'newAnime', 'newManga']);
    try { homeId = (await socData(u)).id; if (homeRoot) loadProgress(); }
    catch (err) { homeRoot?.querySelectorAll('[data-progress]').forEach(s => { s.innerHTML = socMsg('Could not load: ' + err.message); }); }
  }
  function closeHomeDeck(hard = false, onDone = null) {
    homeTimers.forEach(clearTimeout); homeTimers = [];
    clearTimeout(pollTimer);
    if (!homeRoot) return onDone?.();
    closePost();
    if (hard) { homeRoot.remove(); homeRoot = null; dropFeed('HOME'); return onDone?.(); }
    homeRoot.classList.remove('hdr-in', 'ready');
    homeTimers.push(setTimeout(() => { homeRoot?.classList.remove('open'); onDone?.(); }, 340));
  }

  /* ===== FORUM: AniList's sitewide forum. One block of straight edges, like the lower half of Home: filters | pinned strip, three popular threads, recent activity ===== */
  const FORUM_KINDS = { recent: ['Recent activity', 'REPLIED_AT_DESC'], new: ['New threads', 'ID_DESC'], subscribed: ['Subscribed', 'REPLIED_AT_DESC'] };
  const FORUM_CATEGORIES = { 7: 'General', 1: 'Anime', 2: 'Manga', 5: 'Release Discussion', 13: 'Site Announcements', 19: 'Events', 8: 'News', 9: 'Music', 10: 'Gaming', 4: 'Visual Novels', 3: 'Light Novels', 16: 'Forum Games', 15: 'Recommendations', 11: 'Site Feedback', 12: 'Bug Reports', 18: 'AniList Apps', 17: 'Misc', 14: 'List Customisation' };
  const FORUM_ORDER = [7, 1, 2, 5, 13, 19, 8, 9, 10, 4, 3, 16, 15, 11, 12, 18]; // the ones AniList lists, in its order
  const FORUM_FIELDS = 'id title body siteUrl viewCount replyCount repliedAt createdAt replyCommentId isSticky isLocked user{name bannerImage avatar{large}} replyUser{name avatar{large}} categories{id name} mediaCategories{id title{userPreferred} coverImage{large}}';
  let forumAt = null, forumRound = 0, forumRows = [], forumPage = 0, forumFresh = 0, forumTimer = null; // forumAt: the address that is on screen
  const $f = q => pages.FORUM?.root.querySelector(q);
  // what to show is kept in the address, the same way AniList does it, so back, reload and shared links work
  function forumAsk() {
    const p = new URLSearchParams(location.search), kind = location.pathname.split('/')[2]?.toLowerCase();
    return { kind: Object.hasOwn(FORUM_KINDS, kind ?? '') ? kind : 'recent', category: Number(p.get('category')) || 0, media: Number(p.get('media')) || 0, q: (p.get('search') ?? '').trim() };
  }
  function askForum(change, replace = false) {
    const ask = { ...forumAsk(), ...change }, p = new URLSearchParams();
    if (ask.category) p.set('category', ask.category);
    if (ask.media) p.set('media', ask.media);
    if (ask.q) p.set('search', ask.q);
    const url = '/forum/' + (ask.kind === 'recent' && !p.size ? 'overview' : ask.kind) + (p.size ? '?' + p : '');
    if (url === location.pathname + location.search) return;
    history[replace ? 'replaceState' : 'pushState']({ afView: 'FORUM' }, '', url);
    loadForum();
  }
  const forumQuery = (ask, sort, page, count) => {
    const only = [ask.category && `categoryId:${ask.category}`, ask.media && `mediaCategoryId:${ask.media}`, ask.kind === 'subscribed' && 'subscribed:true', ask.q && 'search:$q'].filter(Boolean);
    return gql(`query${ask.q ? '($q:String)' : ''}{Page(page:${page},perPage:${count}){pageInfo{hasNextPage} threads(${[...only, `sort:[${sort}]`].join(',')}){${FORUM_FIELDS}}}}`, ask.q ? { q: ask.q } : {}).then(d => d.Page);
  };
  const forumCell = (t, big) => {
    const cover = big && t.mediaCategories?.[0]?.coverImage?.large;
    const back = t.user?.bannerImage; // whoever started the thread; without a banner the card keeps its plain look
    return `<article class="hm-thread fo-cell${back ? ' has-back' : ''}">${back ? `<img class="fo-back" alt="" loading="lazy" src="${esc(back)}">` : ''}${cover ? `<img class="fo-cover" alt="" loading="lazy" src="${esc(cover)}">` : ''}<div class="fo-in">${big ? threadTags(t, true) : ''}${threadTitle(t)}<p>${esc(threadText(t))}</p><footer>${threadBy(t)}${threadNums(t, false)}</footer></div></article>`;
  };
  // popular: of what is being talked about now, the threads that gathered the most replies for their age
  const heat = t => (t.replyCount ?? 0) / (Math.max(0, Date.now() / 1000 - t.createdAt) / 86400 + 1.5);
  function paintForumFilters(ask) {
    pages.FORUM.root.querySelectorAll('[data-kind], [data-category]').forEach(b => {
      const on = b.dataset.kind ? b.dataset.kind === ask.kind : Number(b.dataset.category) === ask.category;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
    });
    const box = $f('.fo-side input');
    if (document.activeElement !== box) box.value = ask.q;
    const media = ask.media && forumRows.flatMap(t => t.mediaCategories ?? []).find(m => m.id === ask.media)?.title.userPreferred;
    const chips = [ask.category && ['category', FORUM_CATEGORIES[ask.category] ?? 'Category'], ask.media && ['media', media || 'One title'], ask.q && ['q', `“${ask.q}”`]].filter(Boolean);
    $f('.fo-list .hm-bar').innerHTML = `<h3>${FORUM_KINDS[ask.kind][0]}</h3>${chips.map(([k, name]) => `<button type="button" data-drop="${k}" aria-label="Remove filter ${esc(name)}">${esc(name)}<svg viewBox="0 0 12 12"><path d="M3 3l6 6M9 3l-6 6"/></svg></button>`).join('')}`;
  }
  function paintForumRows(ask, added, more, next) {
    const spot = $f('.fo-rows'), html = added.map(t => threadCell(t, true, ask.kind === 'new')).join('') + (more ? '<button type="button" class="soc-next" data-do="more">Load more</button>' : '');
    if (next) { spot.querySelector('.soc-next')?.remove(); spot.insertAdjacentHTML('beforeend', html); }
    else spot.innerHTML = forumRows.length ? html : socMsg(ask.kind === 'subscribed' && !ask.q ? 'No subscribed threads yet' : ask.q ? 'No threads found' : 'No threads yet');
  }
  // the pinned strip belongs to the category, so it stays the same whichever threads are listed below it
  let pinsFor = null;
  async function loadPins(ask, quiet) {
    const spot = $f('.fo-pinned'), want = `${ask.category} ${ask.media}`, show = (html, count) => { spot.innerHTML = html; spot.style.setProperty('--pins', Math.min(6, count) || 1); spot.style.setProperty('--rows', Math.ceil(count / 6)); spot.classList.toggle('none', !count); };
    if (pinsFor === want && !quiet) return;
    if (pinsFor !== want) show(socMsg('Loading…'), 0);
    pinsFor = want;
    try {
      const page = await forumQuery({ category: ask.category, media: ask.media }, 'IS_STICKY,REPLIED_AT_DESC', 1, 12);
      if (pinsFor !== want || !spot.isConnected) return;
      const pins = (page.threads ?? []).filter(t => t.isSticky);
      show(pins.map(t => forumCell(t, false)).join('') || socMsg(`This ${ask.media ? 'title' : 'category'} does not have any pinned threads.`), pins.length);
    } catch (err) {
      if (pinsFor !== want || quiet) return;
      pinsFor = null; // the next click tries again
      show(socMsg('Could not load: ' + err.message), 0);
    }
  }
  function foldPins(folded) { // how you leave it is remembered
    $f('.fo-pins').classList.toggle('folded', folded);
    $f('.fo-pinned').inert = folded;
    $f('.hm-fold').setAttribute('aria-expanded', String(!folded));
  }
  async function loadForum(quiet = false) {
    const round = ++forumRound, ask = forumAsk(), popular = ask.kind === 'recent' && !ask.q, hotBox = $f('.fo-hot'), still = () => round === forumRound && !!pages.FORUM;
    forumAt = location.pathname + location.search;
    clearTimeout(forumTimer);
    if (!quiet) {
      forumRows = []; forumPage = 0;
      paintForumFilters(ask);
      hotBox.hidden = !popular;
      if (popular) $f('.fo-popular').innerHTML = socMsg('Loading…');
      $f('.fo-rows').innerHTML = socMsg('Loading…');
      $f('.fo-rows').scrollTop = 0;
    }
    forumFresh = Date.now();
    loadPins(ask, quiet);
    try {
      const page = await forumQuery(ask, FORUM_KINDS[ask.kind][1], 1, 30);
      if (!still()) return;
      forumRows = page.threads ?? []; forumPage = 1;
      paintForumFilters(ask);
      paintForumRows(ask, forumRows, page.pageInfo?.hasNextPage);
      const hot = popular ? forumRows.filter(t => !t.isSticky && t.replyCount).sort((a, b) => heat(b) - heat(a)).slice(0, 3) : [];
      hotBox.hidden = !hot.length;
      $f('.fo-popular').innerHTML = hot.map(t => forumCell(t, true)).join('');
    } catch (err) {
      if (!still() || quiet) return;
      hotBox.hidden = true;
      $f('.fo-rows').innerHTML = socMsg('Could not load: ' + err.message);
    }
  }
  async function moreForum(btn) {
    const round = forumRound, ask = forumAsk();
    btn.disabled = true; btn.textContent = 'Loading…';
    try {
      const page = await forumQuery(ask, FORUM_KINDS[ask.kind][1], forumPage + 1, 30);
      if (round !== forumRound) return;
      forumPage++;
      const known = new Set(forumRows.map(t => t.id)), added = (page.threads ?? []).filter(t => !known.has(t.id)); // threads move down while you read
      forumRows.push(...added);
      paintForumRows(ask, added, page.pageInfo?.hasNextPage, true);
    } catch { btn.disabled = false; btn.textContent = 'Could not load. Try again'; }
  }
  setInterval(() => { // like Home: every two minutes, and only if you're at the top and not pointing at anything
    if (currentView !== 'FORUM' || document.hidden || forumPage !== 1 || Date.now() - forumFresh < 120000) return;
    if (!$f('.fo-rows').scrollTop && !$f(':is(.fo-pins, .fo-hot, .fo-list):is(:hover, :focus-within)')) loadForum(true);
  }, 20000);
  function openForumDeck(u, delay = 0, cold = false) {
    addSettings();
    if (pages.FORUM && !!pages.FORUM.root.querySelector('.prof') !== cold) closePageDeck('FORUM', true);
    let deck = pages.FORUM;
    if (!deck) {
      const el = document.createElement('div'), pick = (key, value, name) => `<button type="button" data-${key}="${value}">${name}</button>`;
      deck = pages.FORUM = { root: el, user: null, timers: [] };
      forumAt = pinsFor = null;
      el.id = 'af-forum';
      el.className = 'af-page' + (cold ? ' full' : '');
      el.innerHTML = `${cold ? '<div class="prof"></div>' : ''}<div class="soc-main">
        <div class="st-top"><h2><span class="af-lbar"></span><span class="af-lmask"><span class="af-ltxt">FORUM</span></span></h2></div>
        <div class="soc-body"><div class="fo-grid">
          <nav class="fo-side" aria-label="Forum filters"><input type="search" placeholder="Search threads" aria-label="Search threads">
            <a class="fo-new" href="/forum/thread/editor/new"><svg viewBox="0 0 12 12"><path d="M2 6h8M6 2v8"/></svg>Create Thread</a>
            <h4>Threads</h4>${Object.entries(FORUM_KINDS).map(([k, [name]]) => pick('kind', k, name)).join('')}
            <h4>Categories</h4>${pick('category', 0, 'All')}${FORUM_ORDER.map(id => pick('category', id, FORUM_CATEGORIES[id])).join('')}</nav>
          <section class="fo-pins"><header class="hm-bar"><button type="button" class="hm-fold" data-do="fold" aria-label="Show or hide pinned threads"></button><h3>Pinned</h3>${CHEVRON}</header><div class="fo-pinned"></div></section>
          <section class="fo-hot"><header class="hm-bar"><h3>Popular now</h3></header><div class="fo-popular"></div></section>
          <section class="fo-list"><header class="hm-bar"><h3></h3></header><div class="fo-rows" tabindex="0" aria-label="Threads"></div></section>
        </div></div></div>`;
      el.addEventListener('click', ev => {
        const b = ev.target.closest('button, a[data-find]');
        if (!b || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
        if (b.dataset.find) { ev.preventDefault(); const [key, id] = b.dataset.find.split('='); askForum({ kind: 'recent', q: '', category: 0, media: 0, [key]: Number(id) }); }
        else if (b.dataset.kind) askForum({ kind: b.dataset.kind });
        else if (b.dataset.category) askForum({ category: Number(b.dataset.category) });
        else if (b.dataset.drop) askForum({ [b.dataset.drop]: b.dataset.drop === 'q' ? '' : 0 });
        else if (b.dataset.do === 'more') moreForum(b);
        else if (b.dataset.do === 'fold') { const folded = store.get('forum-pins', 'open') === 'open'; store.set('forum-pins', folded ? 'closed' : 'open'); foldPins(folded); }
      });
      const box = el.querySelector('.fo-side input'), search = () => { clearTimeout(forumTimer); askForum({ q: box.value.trim() }, !!forumAsk().q); };
      box.addEventListener('input', () => { clearTimeout(forumTimer); forumTimer = setTimeout(search, 500); });
      box.addEventListener('keydown', ev => { if (ev.key === 'Enter') search(); });
      el.querySelectorAll('.fo-rows, .fo-side').forEach(fadeEdges);
      document.body.appendChild(el);
      foldPins(store.get('forum-pins', 'open') !== 'open');
      if (cold) mountColdSidebar(u);
    }
    deck.timers.forEach(clearTimeout);
    deck.user = u;
    if (forumAt !== location.pathname + location.search) loadForum();
    if (deck.root.classList.contains('ready')) return; // only the filters changed
    deck.timers = [setTimeout(() => { if (currentView === 'FORUM') deck.root.classList.add('open', 'hdr-in', 'ready'); }, delay)];
  }

  /* ===== TITLE LOGOS (experiment): the graphic logo of an anime or manga, from Wikidata and Wikimedia Commons, remembered like the magazine logos =====
     Only sure matches count: the entry has to carry this title's own AniList or MyAnimeList number. Otherwise the title stays text. */
  const titleLogos = loadJson('af-title-logos2'); // AniList id -> { url, tone, at }, so a title is only looked up once
  const claimsOf = (item, prop) => (item?.claims?.[prop] ?? []).filter(c => c.rank !== 'deprecated').sort((a, b) => (b.rank === 'preferred') - (a.rank === 'preferred')).map(c => c.mainsnak?.datavalue?.value).filter(Boolean);
  const wikiItems = async ids => ids.length ? Object.values((await getJson(DATA + 'action=wbgetentities&props=claims|labels|aliases&languages=en|ja|mul&ids=' + ids.slice(0, 20).join('|'))).entities) : [];
  function pickLogo(items, m) { // some entries hold several: rather the one of this kind, in letters that match the title on the page
    const latin = /[a-z]/i.test(m.title.userPreferred), later = /[Ⅱ-Ⅻ]|\b(ii|iii|iv|season|part)\b/i; // the logo of a later season isn't the one of the first
    const points = f => (new RegExp('\\b' + m.type, 'i').test(f) ? 2 : 0) - (latin && /japanese|\bjpn?\b/i.test(f) ? 1 : 0) - (/\b(uk|ru|cyrillic|korean|chinese)\b/i.test(f) ? 1 : 0);
    return items.flatMap(x => claimsOf(x, 'P154')).filter(f => /\.(svg|png|webp)$/i.test(f) && (!later.test(f) || later.test(Object.values(m.title).join(' ')))).sort((a, b) => points(b) - points(a))[0];
  }
  async function commonsPicture(file) {
    const page = Object.values((await getJson('https://commons.wikimedia.org/w/api.php?format=json&origin=*&action=query&prop=imageinfo&iiprop=url&iiurlwidth=640&titles=' + encodeURIComponent('File:' + file))).query.pages)[0];
    const { thumburl = '', url = '' } = page.imageinfo?.[0] ?? {};
    return { url: thumburl, original: url };
  }
  async function findTitleLogo(m) {
    const names = new Set([m.title.romaji, m.title.english, m.title.native, m.title.userPreferred].filter(Boolean).map(flat).filter(Boolean));
    const called = x => [...Object.values(x.labels ?? {}), ...Object.values(x.aliases ?? {}).flat()].some(l => names.has(flat(l.value)));
    const [anilist, mal] = m.type === 'ANIME' ? ['P8729', 'P4086'] : ['P8731', 'P4087'];
    const search = `haswbstatement:${anilist}=${m.id}` + (m.idMal ? `|${mal}=${m.idMal}` : '');
    const seen = (await getJson(DATA + 'action=query&list=search&srlimit=3&srsearch=' + encodeURIComponent(search))).query.search.map(h => h.title);
    const sequel = m.relations?.edges.some(x => x.relationType === 'PREQUEL'); // a sequel never borrows a logo: only an entry about nothing but this title counts
    let items = await wikiItems(seen);
    if (sequel) items = items.filter(x => claimsOf(x, anilist).length < 2 && claimsOf(x, mal).length < 2);
    let file = pickLogo(items, m);
    for (let step = 0; step < 2 && !file && !sequel; step++) { // then the series and the work it is based on, and theirs, but only what has exactly the same name
      const near = [...new Set(items.flatMap(x => ['P179', 'P144', 'P8345', 'P4969'].flatMap(p => claimsOf(x, p).map(v => v.id))))].filter(id => id && !seen.includes(id));
      if (!near.length) break;
      seen.push(...near);
      items = (await wikiItems(near)).filter(called);
      file = pickLogo(items, m);
    }
    return file ? commonsPicture(file) : {};
  }
  // Black letters vanish on a dark theme and white ones on a light theme: looks at the picture once to know which it has. 'box': not a logo on its own but a filled picture
  const logoTone = url => new Promise(done => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer'; // Fandom and others refuse pictures to pages of another site
    img.onerror = () => done(null);
    img.onload = () => {
      try {
        const canvas = Object.assign(document.createElement('canvas'), { width: 160, height: Math.max(1, Math.round(160 * img.height / img.width)) }), pen = canvas.getContext('2d');
        pen.drawImage(img, 0, 0, canvas.width, canvas.height);
        const px = pen.getImageData(0, 0, canvas.width, canvas.height).data;
        let solid = 0, black = 0, white = 0;
        for (let i = 0; i < px.length; i += 4) {
          if (px[i + 3] < 128) continue;
          const hi = Math.max(px[i], px[i + 1], px[i + 2]), lo = Math.min(px[i], px[i + 1], px[i + 2]);
          solid++;
          if (hi < 80) black++; else if (lo > 190) white++;
        }
        done(solid > px.length / 4 * .97 ? 'box' : black > solid * .93 ? 'black' : white > solid * .93 ? 'white' : black > solid * .2 ? 'some-black' : white > solid * .2 ? 'some-white' : '');
      } catch { done(null); }
    };
    img.src = url;
  });
  async function titleLogo(m) {
    const mine = MY_TITLES[m.id], old = titleLogos[m.id];
    if (mine === '') return null;
    if (old?.mine === mine && fresh(old, old?.url)) return old; // a line that was added or changed counts at once
    return once('title:' + m.id, async () => {
      let { url = '', original } = await (!mine ? findTitleLogo(m) : webLink(mine) ? { url: mine } : commonsPicture(mine)); // a refused request ends here, so it is never remembered as "has no logo"
      const tone = url ? await logoTone(url) ?? (original ? await logoTone(original) : null) ?? '' : ''; // not every address lets a script look at its picture
      if (tone === 'box' && !mine) url = ''; // a hand-picked one always shows
      titleLogos[m.id] = { url, tone, mine, at: Date.now() };
      saveJson('af-title-logos2', titleLogos);
      return titleLogos[m.id];
    });
  }

  /* ===== ANIME AND MANGA PAGES ===== */
  const MEDIA_Q = `query($id:Int){Media(id:$id){type synonyms title{userPreferred romaji english native} ${MEDIA_FIELDS.replace(/title\{.*?\} /, '')} description(asHtml:true) status endDate{year month day} start:startDate{year month day} duration source(version:3) hashtag averageScore meanScore popularity favourites nextAiringEpisode{episode timeUntilAiring} trailer{id site}
    rankings{rank type year season context} tags{name rank isMediaSpoiler isGeneralSpoiler} externalLinks{site url icon color type language isDisabled} stats{statusDistribution{status amount} scoreDistribution{score amount}}
    reviews(sort:[RATING_DESC],perPage:12){nodes{siteUrl summary rating ratingAmount user{name}}}
    relations{edges{relationType(version:2) node{siteUrl format status isAdult bannerImage title{userPreferred} coverImage{extraLarge}}}} streamingEpisodes{thumbnail} characters(sort:[ROLE,RELEVANCE],perPage:25){edges{role node{siteUrl name{userPreferred} image{large} favourites} voiceActors(language:JAPANESE){name{userPreferred}}}} staff(perPage:25,sort:[RELEVANCE]){edges{role node{siteUrl name{userPreferred} image{large}}}}}}`;
  const STAR = '<svg viewBox="0 0 24 24"><path d="M12 1.800l3.100 6.500 7.100.9-5.200 4.900 1.300 7.100L12 17.700l-6.300 3.500L7 14.100 1.800 9.200l7.100-.9z"/></svg>';
  const CHAIN = '<svg viewBox="0 0 24 24"><path d="M10 14a4.500 4.500 0 0 0 6.400 0l3.700-3.700a4.500 4.500 0 0 0-6.400-6.400L12.500 5M14 10a4.500 4.500 0 0 0-6.400 0l-3.700 3.700a4.500 4.500 0 0 0 6.400 6.400l1.200-1.100"/></svg>';
  const MEDIA_SIDES = { data: 'Metadata', tags: 'Tags', links: 'Links' };
  const mediaCache = new Map();
  let mediaAt = null, mediaRound = 0, mediaNow = null, mediaView = 'overview'; // mediaAt: the title in the address; mediaNow: the one on screen
  const $m = q => pages.MEDIA?.root.querySelector(q);
  const mediaPath = (m, page = '') => `/${m.type.toLowerCase()}/${m.id}/${encodeURIComponent((m.title.romaji ?? m.title.userPreferred ?? '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || '-')}/${page}`;
  const longDate = d => !d?.year ? '' : !d.month ? String(d.year) : new Date(d.year, d.month - 1, d.day ?? 1).toLocaleDateString('en-US', { year: 'numeric', month: 'short', ...(d.day && { day: 'numeric' }) });
  const webLink = url => /^https?:\/\//i.test(url ?? '');

  function mediaData(m) { // the same facts AniList lists, in its order
    const kind = m.type.toLowerCase(), all = m.studios?.edges ?? [], show = v => v || v === 0 ? esc(v) : '';
    const names = list => list.map(n => `<a href="${esc(n.siteUrl)}">${esc(n.name)}</a>`).join('');
    const left = m.nextAiringEpisode && fmtMins(Math.max(0, m.nextAiringEpisode.timeUntilAiring) / 60);
    const logos = html => html ? `<div class="studio">${html.replace(/ target="_blank"/g, '')}</div>` : '';
    const rows = [
      ['Airing', left ? `<b>Ep ${m.nextAiringEpisode.episode}: ${left}</b>` : ''],
      ['Format', show(FORMATS[m.format] ?? pretty(m.format))], ['Episodes', show(m.episodes)], ['Episode duration', m.duration ? `${m.duration} mins` : ''],
      ['Chapters', show(m.chapters)], ['Volumes', show(m.volumes)], ['Status', show(pretty(m.status))],
      ['Start date', longDate(m.start)], ['End date', longDate(m.endDate)],
      ['Season', m.season && m.seasonYear ? `<a href="/search/anime?year=${m.seasonYear}%25&season=${m.season}">${esc(pretty(m.season))} ${m.seasonYear}</a>` : ''],
      ['Average score', m.averageScore ? m.averageScore + '%' : ''], ['Mean score', m.meanScore ? m.meanScore + '%' : ''],
      ['Popularity', show(m.popularity?.toLocaleString())], ['Favorites', show(m.favourites?.toLocaleString())],
      ['Studios', logos(all.filter(x => x.isMain).map(x => studioHtml(x.node)).join(''))], ['Magazine', m.type === 'MANGA' ? logos(magazineHtml(m) || ' ') : ''], ['Producers', names(all.filter(x => !x.isMain).map(x => x.node))],
      ['Source', show(pretty(m.source))], ['Hashtag', show(m.hashtag)],
      ['Genres', (m.genres ?? []).map(g => `<a href="/search/${kind}/${encodeURIComponent(g)}">${esc(g)}</a>`).join('')],
      ['Romaji', show(m.title.romaji)], ['English', show(m.title.english)], ['Native', show(m.title.native)],
      ['Synonyms', (m.synonyms ?? []).map(x => `<span>${esc(x)}</span>`).join('')]
    ];
    return `<dl>${rows.filter(x => x[1]).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  }
  function mediaTags(m) {
    const kind = m.type.toLowerCase(), secret = t => t.isMediaSpoiler || t.isGeneralSpoiler, hidden = (m.tags ?? []).filter(secret).length;
    const row = t => `<a class="md-row${secret(t) ? ' secret' : ''}" href="/search/${kind}?genres=${encodeURIComponent(t.name)}"><b>${esc(t.name)}</b><small>${t.rank}%</small></a>`;
    return (m.tags ?? []).map(row).join('') + (hidden ? `<button type="button" class="soc-next" data-do="spoilers">Show ${hidden} spoiler tag${hidden > 1 ? 's' : ''}</button>` : '') || socMsg('No tags yet');
  }
  function mediaLinks(m) {
    const clip = { youtube: 'https://www.youtube.com/watch?v=', dailymotion: 'https://www.dailymotion.com/video/' }[m.trailer?.site];
    const list = [...(clip ? [{ site: 'Trailer', url: clip + encodeURIComponent(m.trailer.id) }] : []), ...(m.externalLinks ?? []).filter(x => !x.isDisabled && webLink(x.url))];
    return list.map(x => `<a class="md-row" href="${esc(x.url)}" target="_blank" rel="noopener"><i${/^#[0-9a-f]{3,8}$/i.test(x.color ?? '') ? ` style="background:${x.color}"` : ''}>${webLink(x.icon) ? `<img alt="" src="${esc(x.icon)}">` : CHAIN}</i><b>${esc(x.site)}</b><small>${esc(x.language)}</small></a>`).join('') || socMsg('No links yet');
  }
  // 10 to 100: far enough apart that neighbours never look alike, most of all from 60 up, where most scores are
  const SCORE_COLORS = ['#7f1d1d', '#c62828', '#ef5a3c', '#f59a23', '#fbd034', '#a6c93a', '#2f9e44', '#1fc7b6', '#2f7de0', '#8b5cf6'];
  function shares(m) {
    const names = m.type === 'ANIME' ? STATUSES_A : STATUSES_M, some = list => (list ?? []).filter(x => x.amount > 0);
    return { status: some(m.stats?.statusDistribution).map(x => ({ name: x.status === 'PLANNING' ? 'Planning' : names[x.status] ?? pretty(x.status), count: x.amount })),
      score: some(m.stats?.scoreDistribution).sort((a, b) => a.score - b.score).map(x => ({ name: x.score, count: x.amount })) };
  }
  function mediaCharts(m) {
    const { status, score } = shares(m);
    return (status.length ? buildShareBar('Status', status, 'name') : '') + (score.length ? buildShareBar('Score', score, 'name', { ordered: true, color: i => scoreColor(score[i].name) }) : '');
  }
  // every review of a title gets a picture of its own while there are enough: the order of the sources is the order of this list
  const REVIEW_PICTURES = [
    m => (m.streamingEpisodes ?? []).map(x => x.thumbnail), // stills, first episodes first
    m => m.relations.edges.filter(x => !x.node.isAdult || m.isAdult).map(x => x.node.bannerImage), // banners of related titles
    m => [m.bannerImage]
  ];
  function reviewPictures(m) {
    const all = [...new Set(REVIEW_PICTURES.flatMap(from => from(m)).filter(webLink))];
    return (m.reviews?.nodes ?? []).map((_, i) => all.length ? all[i % all.length] : m.coverImage?.extraLarge);
  }
  // a ranking: the icon, the place and the year; pointing at it slides the rest open
  function rankHtml(m, x) {
    const rated = x.type === 'RATED', season = SEASONS[x.season];
    const more = pretty(x.context) + (season ? ' ' + season[0] : ''), all = `#${x.rank} ${more}${x.year ? ' ' + x.year : ''}`;
    return `<a class="md-rank ${rated ? 'rated' : 'popular'}" aria-label="${esc(all)}" href="/search/${m.type.toLowerCase()}?sort=${rated ? 'SCORE' : 'POPULARITY'}_DESC${x.year ? `&year=${x.year}%25` : ''}${x.season ? '&season=' + x.season : ''}${m.format ? '&format=' + m.format : ''}">${rated ? STAR : HEART}<b>#${x.rank}</b><span><i>${esc(more)}</i></span>${x.year ? `<b class="when">${season ? seasonIcon(x.season) : ''}${x.year}</b>` : ''}</a>`;
  }
  // the season comes first and looks and opens like the rankings
  const seasonCard = m => SEASONS[m.season] && m.seasonYear ? `<a class="md-rank" aria-label="${SEASONS[m.season][0]} ${m.seasonYear}" href="/search/anime?year=${m.seasonYear}%25&season=${m.season}">${seasonIcon(m.season)}<span><i>${SEASONS[m.season][0]}</i></span><b>${m.seasonYear}</b></a>` : '';
  const titleHtml = (m, logo) => logo ? `<img alt="${esc(m.title.userPreferred)}" referrerpolicy="no-referrer" src="${esc(logo)}">` : esc(m.title.userPreferred);
  function mediaHtml(m) {
    const ranks = seasonCard(m) + (m.rankings ?? []).slice(0, 3).map(x => rankHtml(m, x)).join('');
    const reviews = m.reviews?.nodes ?? [], pictures = reviewPictures(m), charts = mediaCharts(m);
    const about = cleanHtml(m.description).replace(/(?:<br\s*\/?>\s*){2,}/g, '<br><br>').replace(/(?:\s|&nbsp;|<br\s*\/?>)+(?=<\/p>|$)/g, ''); // some descriptions leave several empty lines
    return `${m.bannerImage ? `<div class="md-banner" style="background-image:url('${esc(m.bannerImage)}')"></div>` : ''}
      <div class="md-left">
        <button type="button" class="md-cover" data-do="edit" aria-label="Open the list editor"><img alt="" src="${esc(m.coverImage?.extraLarge)}"></button>
        <section class="md-side md-box"><div class="md-seg">${Object.entries(MEDIA_SIDES).map(([k, n]) => `<button type="button" data-side="${k}">${n}</button>`).join('')}</div>
          ${Object.entries({ data: mediaData, tags: mediaTags, links: mediaLinks }).map(([k, make]) => `<div class="md-scroll md-${k}" tabindex="0" aria-label="${MEDIA_SIDES[k]}">${make(m)}</div>`).join('')}</section>
        <a class="fo-new" href="/review/editor/${m.id}"><svg viewBox="0 0 24 24"><path d="M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"/></svg>Write Review</a>
        <section class="md-reviews md-box">${reviews.map((r, i) => reviewCard(r, { title: m.title, bannerImage: pictures[i] })).join('') || socMsg('No reviews yet')}</section>
      </div>
      <div class="md-right">
        <div class="md-text">
          <header class="md-head"><h1>${titleHtml(m)}</h1>${ranks ? `<div class="md-ranks">${ranks}</div>` : ''}</header>
          <div class="md-desc" tabindex="0" aria-label="Description"><div>${about || 'No description yet'}</div></div></div>
        <div class="md-views"><nav class="md-seg md-nav" aria-label="Views">${Object.entries(MEDIA_VIEWS).map(([k, n]) => `<a data-pane="${k}" href="${esc(mediaPath(m, k === 'overview' ? '' : k))}">${n}</a>`).join('')}</nav>${charts ? `<div class="md-charts">${charts}</div>` : ''}</div>
        <div class="md-lower"></div>
      </div>`;
  }
  /* ----- the views below the buttons. Each one is built the first time it is opened and then kept; the top of the page stays the same ----- */
  const MEDIA_VIEWS = { overview: 'Overview', staff: 'Staff', stats: 'Stats', reviews: 'Reviews', social: 'Social' };
  const PERSON = 'id siteUrl name{userPreferred} image{large}';
  const paneBox = (kind, title, inner, more = '') => `<section class="md-strip md-box ${kind}"><h3>${title}</h3>${inner}${more}</section>`;
  // fills a box page by page while there is more and its end is in sight. load(page) says whether there is another one
  function endless(box, load, sideways = false) {
    let page = 0, more = true, busy = false;
    const near = () => box.clientHeight > 0 && (sideways ? box.scrollWidth - box.clientWidth - box.scrollLeft : box.scrollHeight - box.clientHeight - box.scrollTop) < 700;
    const next = async () => {
      if (busy || !more || !box.isConnected || (page && !near())) return;
      busy = true;
      let failed = false;
      try { more = await load(page + 1); page++; }
      catch (err) { failed = true; if (!page) { more = false; delete box.closest('.md-pane')?.dataset.pane; box.innerHTML = socMsg('Could not load: ' + err.message); } } // a view that failed is built again the next time you open it
      busy = false;
      if (!failed) next();
    };
    box.addEventListener('scroll', next, { passive: true });
    new ResizeObserver(next).observe(box);
    next();
  }

  // Staff: who voices whom, and below it everyone behind the scenes. Manga has no voice actors, so it shows all characters there
  const castPart = (p, voices) => `characters(perPage:25,page:${p},sort:[ROLE,RELEVANCE]){pageInfo{hasNextPage} edges{role node{${PERSON} favourites}${voices ? ` voiceActorRoles(language:JAPANESE){roleNotes voiceActor{${PERSON}}}` : ' voiceActors{name{userPreferred}}'}}}`;
  const crewPart = p => `staff(perPage:25,page:${p},sort:[RELEVANCE,ID]){pageInfo{hasNextPage} edges{role node{${PERSON}}}}`;
  const face = (x, name) => `<img alt="" loading="lazy" src="${esc(x.image?.large)}"><b>${esc(name ?? x.name?.userPreferred)}</b>`;
  function staffPane(m, pane) {
    const voices = m.type === 'ANIME', cast = new Map(), crew = new Map();
    pane.innerHTML = paneBox('', voices ? 'Voice actors' : 'Characters', `<div class="strip ${voices ? 'va-strip' : 'char-strip'}">${socMsg('Loading…')}</div>`) + paneBox('', 'Production staff', `<div class="strip crew-strip">${socMsg('Loading…')}</div>`);
    const [top, low] = pane.querySelectorAll('.strip');
    [top, low].forEach(wireStripScroll);
    const both = async (part, p) => { // two pages of 25 at a time
      const d = (await gql(`query($id:Int){Media(id:$id){a:${part(2 * p - 1, voices)} b:${part(2 * p, voices)}}}`, { id: m.id })).Media;
      return { rows: [...d.a.edges, ...d.b.edges], more: !!d.b.pageInfo.hasNextPage };
    };
    const seen = new Set();
    endless(top, async p => {
      const { rows, more } = await both(castPart, p);
      if (!voices) {
        const fresh = rows.filter(x => !seen.has(x.node.id) && seen.add(x.node.id)), html = charStripHtml({ characters: { edges: fresh } }).replace(/^<div[^>]*>|<\/div>$/g, '');
        if (p === 1) top.innerHTML = html ? '' : socMsg('No characters yet');
        top.insertAdjacentHTML('beforeend', html.replace(/ target="_blank"/g, ''));
        return more;
      }
      for (const x of rows) for (const { voiceActor: v, roleNotes: note } of x.voiceActorRoles ?? []) {
        if (!v) continue;
        if (!cast.has(v.id)) cast.set(v.id, { v, roles: new Map() });
        cast.get(v.id).roles.set(x.node.id, { x, note });
      }
      top.innerHTML = [...cast.values()].map(({ v, roles }) => `<article class="va-card"><a class="va-who" href="${esc(v.siteUrl)}">${face(v)}</a><div class="va-roles${roles.size > 2 ? ' many' : ''}">${[...roles.values()].map(({ x, note }) => `<a class="${x.role === 'MAIN' ? 'main' : ''}" href="${esc(x.node.siteUrl)}">${face(x.node, x.node.name.userPreferred + (note ? ` (${note})` : ''))}</a>`).join('')}</div></article>`).join('') || (more ? socMsg('Loading…') : socMsg('No voice actors yet'));
      return more;
    }, true);
    endless(low, async p => {
      const { rows, more } = await both(crewPart, p);
      for (const x of rows) {
        if (!crew.has(x.node.id)) crew.set(x.node.id, { who: x.node, jobs: new Set() });
        crew.get(x.node.id).jobs.add(x.role);
      }
      low.innerHTML = [...crew.values()].map(({ who, jobs }) => `<a class="crew-card" href="${esc(who.siteUrl)}"><img alt="" loading="lazy" src="${esc(who.image?.large)}"><span><b>${esc(who.name.userPreferred)}</b><small>${esc([...jobs].join(', '))}</small></span></a>`).join('') || socMsg('No staff yet');
      return more;
    }, true);
  }

  // Reviews: every review, best liked first. The picture is the reviewer's own banner; without one the card stays plain
  const reviewTile = r => `<a class="hm-review${r.user?.bannerImage ? '' : ' plain'}" href="${esc(r.siteUrl)}">${r.user?.bannerImage ? `<img alt="" loading="lazy" src="${esc(r.user.bannerImage)}">` : ''}
      <span class="hm-rtxt"><b>${esc(r.user?.name ?? 'Deleted user')}</b><i>${esc(r.summary)}</i><span>${THUMB}${r.rating ?? 0}</span></span>${r.score ? scoreTag(r.score) : ''}</a>`;
  const scoreColor = score => SCORE_COLORS[Math.max(0, Math.min(9, Math.round(score / 10) - 1))];
  const scoreTag = score => `<em class="md-score" style="--slice:${scoreColor(score)};--step:${(score / 100).toFixed(2)}">${score}</em>`;
  function reviewsPane(m, pane) {
    pane.innerHTML = paneBox('', 'Reviews', `<div class="rv-grid" tabindex="0" aria-label="Reviews">${socMsg('Loading…')}</div>`);
    const grid = pane.querySelector('.rv-grid');
    fadeEdges(grid);
    endless(grid, async p => {
      const d = (await gql('query($id:Int,$p:Int){Media(id:$id){reviews(perPage:25,page:$p,sort:[RATING_DESC,ID]){pageInfo{hasNextPage} nodes{id siteUrl summary score rating user{name bannerImage}}}}}', { id: m.id, p })).Media.reviews;
      if (p === 1) grid.innerHTML = d.nodes.length ? '' : socMsg('No reviews yet');
      grid.insertAdjacentHTML('beforeend', d.nodes.map(reviewTile).join(''));
      return !!d.pageInfo.hasNextPage;
    });
  }

  // Stats: everything AniList's own page has
  async function statsPane(m, pane) {
    pane.innerHTML = socMsg('Loading…');
    let d;
    try { d = (await gql('query($id:Int){Media(id:$id){trends(sort:ID_DESC,perPage:25){nodes{date trending}} airing:trends(releasing:true,sort:EPISODE_DESC,perPage:25){nodes{averageScore inProgress episode}}}}', { id: m.id })).Media; }
    catch (err) { pane.innerHTML = socMsg('Could not load: ' + err.message); return false; }
    if (!pane.isConnected) return;
    const day = ts => { const n = new Date(ts * 1000).getDate(); return n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'); };
    const days = d.trends.nodes.map(x => ({ l: day(x.date), v: x.trending ?? 0 })).reverse();
    const aired = [...new Map(d.airing.nodes.filter(x => x.episode).map(x => [x.episode, x])).values()].sort((a, b) => a.episode - b.episode);
    const airing = key => aired.filter(x => x[key]).map(x => ({ l: String(x.episode), v: x[key] }));
    const charts = [['Recent activity per day', days], ['Airing score progression', airing('averageScore')], ['Airing watchers progression', airing('inProgress')]]
      .filter(([, points]) => points.length > 1).map(([title, points], i) => buildLineChart(title, points, 'md' + i, true)).join('');
    const ranks = (m.rankings ?? []).map(x => rankHtml(m, x)).join('');
    const { status, score } = shares(m), big = Math.max(1, ...score.map(x => x.count)), parts = shareParts(status, 'name', { full: true }), all = shareParts(score, 'name', { full: true, ordered: true, color: i => scoreColor(score[i].name) });
    pane.innerHTML = `${ranks ? paneBox('ps-ranks', 'Rankings', `<div>${ranks}</div>`) : ''}<div class="ps-charts">${charts || `<section class="md-strip md-box">${socMsg('No activity yet')}</section>`}</div><div class="ps-side">
      ${paneBox('ps-status', 'Status distribution', status.length ? `<div>${parts.sorted.map((r, i) => `<p style="${parts.step(i)}--slice:${parts.color(i)}"><b>${esc(r.name)}</b><i><u style="width:${(r.count / parts.sorted[0].count * 100).toFixed(1)}%"></u></i><span>${r.count.toLocaleString()}</span><small>${esc(parts.pct(r))}</small></p>`).join('')}</div>` : socMsg('No status yet'))}
      ${paneBox('ps-score', 'Score distribution', score.length ? `<div>${score.map((r, i) => `<p style="${all.step(i)}--slice:${scoreColor(r.name)}"><small>${r.count.toLocaleString()}</small><i><u style="height:${(r.count / big * 100).toFixed(1)}%"></u></i><b>${r.name}</b></p>`).join('')}</div>` : socMsg('No scores yet'))}</div>`;
  }

  // Social: the activity strip of Home for this title, its forum threads and how the people you follow rated it
  function socialPane(m, pane) {
    const bar = title => `<header class="hm-bar"><h3>${title}</h3></header>`;
    pane.innerHTML = `${feedHtml(MEDIA_FEEDS)}<section class="so-block md-box"><div class="so-half">${bar(`<a href="/forum/recent?media=${m.id}">Threads</a>`)}<div class="so-rows" tabindex="0" aria-label="Threads">${socMsg('Loading…')}</div></div>
      <div class="so-half">${bar('Following')}<div class="so-rows so-people" tabindex="0" aria-label="Following">${socMsg('Loading…')}</div></div></section>`;
    const [threads, people] = pane.querySelectorAll('.so-rows');
    wireFeed(pane);
    const fill = (box, p, html, none) => { if (p === 1) box.innerHTML = html ? '' : socMsg(none); box.insertAdjacentHTML('beforeend', html); };
    endless(threads, async p => {
      const d = (await gql(`query($id:Int,$p:Int){Page(page:$p,perPage:20){pageInfo{hasNextPage} threads(mediaCategoryId:$id,sort:[REPLIED_AT_DESC]){${FORUM_FIELDS}}}}`, { id: m.id, p })).Page;
      fill(threads, p, (d.threads ?? []).map(t => threadCell(t, true)).join(''), 'No threads yet');
      return !!d.pageInfo.hasNextPage;
    });
    endless(people, async p => {
      const d = (await gql('query($id:Int,$p:Int){Page(page:$p,perPage:30){pageInfo{hasNextPage} mediaList(mediaId:$id,isFollowing:true,sort:[SCORE_DESC,UPDATED_TIME_DESC]){id status progress score(format:POINT_100) user{name avatar{large}}}}}', { id: m.id, p })).Page;
      const names = m.type === 'ANIME' ? STATUSES_A : STATUSES_M;
      fill(people, p, (d.mediaList ?? []).map(x => `<a class="so-user" href="${esc(userUrl(x.user?.name ?? ''))}"><img alt="" loading="lazy" src="${esc(x.user?.avatar?.large)}"><span><b>${esc(x.user?.name ?? 'Deleted user')}</b><small>${esc(names[x.status] ?? pretty(x.status))}${x.progress && x.status !== 'COMPLETED' ? ' · ' + x.progress : ''}</small></span>${x.score ? scoreTag(x.score) : '<em class="md-score none">–</em>'}</a>`).join(''), 'Nobody you follow has this yet');
      return !!d.pageInfo.hasNextPage;
    });
  }

  function overviewPane(m, pane) {
    const strip = (title, html, none) => paneBox('', title, html ? html.replace(/ target="_blank"/g, '') : socMsg(none));
    pane.classList.add('md-strips');
    pane.innerHTML = strip('Relations', relStripHtml(m), 'No relations yet') + strip('Characters', charStripHtml(m), 'No characters yet') + strip('Staff', staffStripHtml(m), 'No staff yet');
    wireStrips(pane);
  }
  const PANES = { overview: overviewPane, staff: staffPane, stats: statsPane, reviews: reviewsPane, social: socialPane };
  function showPane(view) {
    const lower = $m('.md-lower'), m = mediaNow;
    mediaView = view;
    if (!lower || !m) return;
    pages.MEDIA.root.querySelectorAll('.md-nav a').forEach(a => { const on = a.dataset.pane === view; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    closePost();
    let pane = lower.querySelector(`:scope > [data-pane="${view}"]`);
    const made = !pane;
    if (made) { pane = document.createElement('div'); pane.className = 'md-pane pane-' + view; pane.dataset.pane = view; lower.append(pane); }
    for (const x of [...lower.children]) if (x === pane || x.dataset.pane) x.hidden = x !== pane; else x.remove();
    if (made) Promise.resolve(PANES[view](m, pane)).then(ok => { if (ok === false) delete pane.dataset.pane; }); // failed: built again next time
    if (view === 'social') { feedFor('MEDIA', made); }
    fitMedia();
  }

  // text shrinks until it fits; the smallest size may use a second line
  function shrink(el, fits, least) {
    el.style.fontSize = '';
    const full = parseFloat(getComputedStyle(el).fontSize);
    for (let z = 1; z > least && !fits(el); z -= .04) el.style.fontSize = full * z + 'px';
  }
  const textWidth = el => { const all = document.createRange(); all.selectNodeContents(el); return all.getBoundingClientRect().width; };
  function fitMedia() {
    const strips = $m('.md-strips');
    if (!$m('.md-lower')?.clientHeight) return;
    if (strips?.clientHeight) strips.style.setProperty('--t', Math.max(.45, Math.min(1.2, (strips.clientHeight - 296) / 485)).toFixed(3)); // 296: headings, names and gaps; 485: a cover, a character (1.24 times as large) and a portrait
    const title = $m('.md-head h1');
    title.style.width = '';
    const picture = title.querySelector('img');
    if (picture) title.style.width = Math.ceil(picture.offsetWidth) + 'px';
    else {
      shrink(title, el => el.offsetHeight <= Math.min(el.parentElement.clientHeight, parseFloat(getComputedStyle(el).lineHeight) * 2.1), .5);
      title.style.width = Math.ceil(textWidth(title)) + 2 + 'px'; // the rankings follow right behind the text
    }
    const inLine = el => { const css = getComputedStyle(el); return textWidth(el) <= el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) + .5; };
    if (strips?.clientHeight) strips.querySelectorAll('.md-strip :is(.rel-badge, .char-name, .staff-card span, .char-card small, .staff-card small)').forEach(el => { const badge = el.matches('.rel-badge'); el.classList.remove('two'); shrink(el, inLine, badge ? .5 : .78); if (!badge && !inLine(el)) el.classList.add('two'); });
  }
  let mediaFit = null;
  const refitMedia = () => { if (!pages.MEDIA) return; clearTimeout(mediaFit); mediaFit = setTimeout(fitMedia, 120); }; // a font that arrived, or a new text size
  document.fonts?.addEventListener?.('loadingdone', refitMedia);
  window.addEventListener('resize', refitMedia);
  async function showTitleLogo(m, still, tries = 3) {
    const logo = await titleLogo(m).catch(() => 'busy');
    if (logo === 'busy' && tries > 1) return void setTimeout(() => still() && showTitleLogo(m, still, tries - 1), 60000); // Wikidata is busy: ask again while the page is open
    if (!logo?.url || !still()) return;
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      const h1 = still() && $m('.md-head h1');
      if (!h1) return;
      h1.innerHTML = titleHtml(m, logo.url);
      h1.classList.add('logo');
      h1.dataset.tone = logo.tone;
      h1.dataset.tip = m.title.userPreferred;
      h1.style.fontSize = '';
      fitMedia();
    };
    img.src = logo.url;
  }

  function pickMediaSide(side) { // how you leave it is remembered
    if (!Object.hasOwn(MEDIA_SIDES, side)) side = 'data';
    pages.MEDIA.root.querySelectorAll('[data-side]').forEach(b => { const on = b.dataset.side === side; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    for (const k of Object.keys(MEDIA_SIDES)) $m('.md-' + k).hidden = k !== side;
  }
  async function loadMedia(id) {
    const round = ++mediaRound, page = $m('.md-page'), swap = mediaNow ? new Promise(done => setTimeout(done, 220)) : null, still = () => round === mediaRound && page.isConnected;
    mediaAt = id;
    if (mediaNow) page.classList.add('fading'); else page.innerHTML = socMsg('Loading…');
    let html, m = null;
    try {
      m = mediaCache.get(id) ?? (await gql(MEDIA_Q, { id })).Media;
      mediaCache.set(id, m);
      html = mediaHtml(m);
    } catch (err) { m = null; html = socMsg('Could not load: ' + err.message); }
    await swap;
    if (!still()) return;
    mediaNow = m;
    page.innerHTML = html;
    page.classList.remove('fading');
    if (!m) return;
    pickMediaSide(store.get('media-side', 'data'));
    page.querySelector('.hm-review')?.classList.add('on');
    page.querySelectorAll('.md-scroll, .md-desc').forEach(fadeEdges);
    showPane(mediaIn()?.view ?? 'overview');
    showTitleLogo(m, still);
    if (m.type === 'ANIME') addLogos($m('.md-data'));
    else showMagazine(m, () => still() && $m('.md-data .studio'));
  }
  setInterval(() => { // one review at a time; it waits while you point at it
    const box = currentView === 'MEDIA' && !document.hidden && !solo && $m('.md-reviews:not(:hover, :focus-within)'), all = box ? [...box.querySelectorAll('.hm-review')] : [];
    if (all.length < 2) return;
    const at = all.findIndex(r => r.classList.contains('on'));
    const old = all[at], now = all[(at + 1) % all.length], pic = now.querySelector('img');
    if (pic && !pic.complete) { pic.loading = 'eager'; return; } // its picture is still on the way: next time
    all.forEach(r => r.classList.toggle('was', r === old)); // the old one stays solid underneath until the new one covers it, so nothing dims
    old?.classList.remove('on');
    now.classList.add('on');
    setTimeout(() => old?.classList.remove('was'), 2200);
  }, 5000);
  function openMediaDeck(u, delay = 0, cold = false) {
    addSettings();
    if (pages.MEDIA && !!pages.MEDIA.root.querySelector('.prof') !== cold) closePageDeck('MEDIA', true);
    let deck = pages.MEDIA;
    if (!deck) {
      const el = document.createElement('div');
      deck = pages.MEDIA = { root: el, user: null, timers: [] };
      mediaAt = mediaNow = null;
      el.id = 'af-media';
      el.className = 'af-page' + (cold ? ' full' : '');
      el.innerHTML = `${cold ? '<div class="prof"></div>' : ''}<div class="md-page"></div>`;
      el.addEventListener('click', ev => {
        const b = ev.target.closest('button, a[href]');
        if (!b || !mediaNow || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
        if (b.dataset.side) { store.set('media-side', b.dataset.side); pickMediaSide(b.dataset.side); }
        else if (b.dataset.do === 'edit') openEntry(mediaNow.id, mediaNow.type);
        else if (b.dataset.do === 'spoilers') { b.parentElement.classList.add('shown'); b.remove(); }
        else if (b.matches('a:not([target])')) { // another title opens right here
          const url = new URL(b.href, location.origin), to = url.origin === location.origin && mediaIn(url.pathname);
          if (!to) return;
          ev.preventDefault();
          if (to.id === mediaAt && to.view === mediaView) return;
          history.pushState({ afView: 'MEDIA' }, '', url.pathname);
          if (to.id === mediaAt) return showPane(to.view);
          loadMedia(to.id).then(() => { if (mediaNow?.id === to.id && mediaAt === to.id) document.title = `${mediaNow.title.userPreferred} · AniList`; });
        }
      });
      wireActs(el);
      el.addEventListener('error', logoFailed, true);
      document.body.appendChild(el);
      new ResizeObserver(fitMedia).observe(el);
      if (cold) mountColdSidebar(u);
    }
    deck.timers.forEach(clearTimeout);
    deck.user = u;
    const { id, view } = mediaIn();
    if (mediaAt !== id || (!mediaNow && !$m('.md-page')?.childElementCount)) loadMedia(id);
    else if (mediaNow) showPane(view);
    if (deck.root.classList.contains('ready')) return; // only the title changed
    deck.timers = [setTimeout(() => { if (currentView === 'MEDIA') { deck.root.classList.add('open', 'hdr-in', 'ready'); fitMedia(); } }, delay)];
  }

  function closeListDeck(hard = false) {
    if (closing && !hard) return;
    clearTimeout(infoTimer);
    clearSeq();
    if (!root) {
      closing = false;
      if (currentView === 'OVERVIEW') {
        delete document.documentElement.dataset.afView;
        document.documentElement.classList.remove('afl-cold');
      }
      syncNavHighlight();
      return;
    }
    if (hard) {
      closing = false;
      if (currentView === 'OVERVIEW') {
        delete document.documentElement.dataset.afView;
        document.documentElement.classList.remove('afl-cold');
      }
      syncNavHighlight();
      root.remove(); root = null; nodes.clear();
      return;
    }
    closing = true;
    root.classList.remove('ui-ready', 'aside-in');
    seqTimers.push(setTimeout(() => {
      const stage = $l('.stage');
      const w = (stage?.clientHeight || 300) * 0.7 * 2 / 3;
      [...(stage?.querySelectorAll('.item') || [])].forEach((el, idx) => {
        el.classList.add('af-shuffle-out');
        el.style.transitionDelay = `${idx * 40}ms`;
        el.style.transform = `translateX(${w * 5.6 + idx * w * 0.45}px) translateZ(-170px) rotateY(-58deg)`;
        el.style.opacity = 0;
      });
    }, 200));
    seqTimers.push(setTimeout(() => {
      root?.classList.remove('open');
      if (currentView === 'OVERVIEW') revealOverview();
      closing = false;
    }, 820));
  }

  // ---- moving between views ----
  function revealOverview() {
    refit(); // titles can't be measured while the overview is hidden
    const wrap = document.querySelector('.user .activity-feed-wrap'), list = wrap?.querySelector('.activity-feed');
    if (list) {
      wrap.classList.add('af-from-right');
      list.classList.add('af-prep-right');
      list.offsetWidth;
    }
    delete document.documentElement.dataset.afView;
    document.documentElement.classList.remove('afl-cold');
    syncNavHighlight();
    if (list) setTimeout(() => {
      list.classList.remove('af-prep-right');
      setTimeout(() => wrap.classList.remove('af-from-right'), 1150);
    }, 35);
  }
  const openDeck = () => {
    if (root?.classList.contains('open') && (currentView === 'ANIME' || currentView === 'MANGA')) return 'LIST';
    const deck = { FAVORITES: favRoot, STATS: statsRoot, SOCIAL: socRoot, HOME: homeRoot }[currentView] ?? pages[currentView]?.root;
    return deck?.classList.contains('open') ? currentView : null;
  };
  function leaveDeck(deck, dir, onDone) {
    if (deck === 'LIST') closeListDeck(false);
    else if (deck === 'FAVORITES') closeFavDeck(false, dir, onDone);
    else if (deck === 'STATS') closeStatsDeck(false, onDone);
    else if (deck === 'SOCIAL') closeSocialDeck(false, onDone);
    else if (deck === 'HOME') closeHomeDeck(false, onDone);
    else if (pages[deck]) closePageDeck(deck, false, onDone);
  }
  const HAND_OVER = { LIST: 650, FAVORITES: 520, STATS: 360, SOCIAL: 360, HOME: 360, REVIEWS: 360, SUBMISSIONS: 360, FORUM: 360, MEDIA: 360 }; // when the next deck starts arriving, in ms
  function closeAllDecks() {
    closeListDeck(true); closeFavDeck(true); closeStatsDeck(true); closeSocialDeck(true); closeHomeDeck(true);
    Object.keys(pages).forEach(v => closePageDeck(v, true));
  }

  function switchSpace(u, view, push) {
    closeEntry();
    const hasOverview = !!document.querySelector('.user .overview .activity-feed-wrap');
    if (view === 'OVERVIEW' && !hasOverview) return location.assign(userUrl(u));
    if (push) history.pushState({ afView: view }, '', viewUrl(u, view));
    hideTip();
    if (!closing) clearSeq(); // a list that was about to open must not open over the new view

    const from = openDeck(), fromList = from === 'LIST';
    if (view === 'OVERVIEW') {
      currentView = 'OVERVIEW';
      if (from) leaveDeck(from, 1, revealOverview); // the list deck reveals the overview itself
      else revealOverview();
      return;
    }

    if (view !== 'ANIME' && view !== 'MANGA') {
      const same = from === view;
      currentView = view;
      document.documentElement.dataset.afView = view;
      syncNavHighlight();
      if (from && !same) leaveDeck(from, -1);
      const delay = same ? 0 : from ? HAND_OVER[from] : hasOverview ? 420 : 0;
      if (view === 'HOME') openHomeDeck(u, delay, !hasOverview);
      else if (view === 'FORUM') openForumDeck(u, delay, !hasOverview);
      else if (view === 'MEDIA') openMediaDeck(u, delay, !hasOverview);
      else if (PAGES[view]) openPageDeck(view, u, delay, !hasOverview);
      else ({ FAVORITES: openFavDeck, STATS: openStatsDeck, SOCIAL: openSocialDeck })[view](u, delay, !hasOverview);
      return;
    }

    const swapping = fromList && mediaType !== view, newList = mediaType !== view || listUser !== u;
    closing = false;
    clearSeq();
    currentView = view;
    listUser = u;
    mediaType = view;
    activeList = null;
    if (newList) Object.assign(filters, { q: '', season: '', format: '', genres: '', countryOfOrigin: '', status: '' });
    ensureDeck(!hasOverview);
    document.documentElement.dataset.afView = view;
    syncNavHighlight();

    const setTitle = () => { const t = $l('.af-ltxt'); if (t) t.textContent = view === 'ANIME' ? 'ANIME LIST' : 'MANGA LIST'; };
    const load = (slide, ...classes) => loadList(null, slide)
      .then(() => { if (currentView === view) root?.classList.add(...classes); })
      .catch(err => { if (root) $l('.af-controls').textContent = 'Could not load: ' + err.message; });

    if (from && !fromList) {
      root.classList.remove('open', 'ui-ready', 'aside-in');
      setTitle();
      leaveDeck(from, -1, () => {
        if (currentView !== view) return;
        root.classList.add('open');
        load(true, 'aside-in', 'ui-ready');
      });
    } else if (swapping) {
      root.classList.remove('aside-in');
      const stage = $l('.stage'), w = (stage.clientHeight || 300) * 0.7 * 2 / 3;
      const old = [...stage.querySelectorAll('.item')];
      old.forEach((el, i) => {
        el.style.pointerEvents = 'none';
        el.classList.add('af-shuffle-out');
        el.style.transitionDelay = `${i * 42}ms`;
        el.style.transform = `translateX(${-(w * 5.6 + i * w * 0.45)}px) translateZ(-170px) rotateY(58deg)`;
        el.style.opacity = 0;
      });
      nodes.clear();
      setTimeout(() => old.forEach(el => el.remove()), 1200);
      seqTimers.push(setTimeout(() => { setTitle(); load(true, 'aside-in', 'ui-ready'); }, 650));
    } else if (!hasOverview) {
      setTitle();
      root.classList.add('open', 'aside-in', 'ui-ready');
      load(false, 'open');
    } else {
      root.classList.remove('ui-ready', 'aside-in');
      setTitle();
      seqTimers.push(setTimeout(() => { root?.classList.add('open'); load(true, 'open'); }, 420));
      seqTimers.push(setTimeout(() => root?.classList.add('aside-in', 'ui-ready'), 780));
    }
  }

  const isListView = view => view === 'ANIME' || view === 'MANGA';
  document.addEventListener('click', ev => {
    const a = ev.target.closest?.('#nav a[href*="/user/"], #nav a[href$="/home"], #nav a[href$="/forum/overview"], #nav a[href$="/forum/recent"], #af-home .hm-bar h3 a');
    if (!a || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
    const to = parseRoute(new URL(a.href, location.origin).pathname), here = parseRoute();
    if (!to?.view || !here || (native && isListView(to.view))) return; // no deck for that page: let AniList handle it
    ev.preventDefault();
    ev.stopPropagation();
    if (to.user.toLowerCase() === here.user.toLowerCase()) return switchSpace(to.user, to.view, true);
    document.documentElement.dataset.afSbOut = '1';
    closeAllDecks();
    setTimeout(() => location.assign(a.href), 360);
  }, true);

  // warm up the lists while you read the overview
  setTimeout(async () => {
    const here = parseRoute();
    if (here?.view !== 'OVERVIEW' || document.documentElement.dataset.afView) return;
    for (const type of ['ANIME', 'MANGA']) {
      try {
        const { data: col } = await fetchList(here.user, type);
        const first = [...new Map(col.lists.flatMap(l => l.entries).map(e => [e.id, e])).values()].sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0];
        if (first && !details.has(first.mediaId)) details.set(first.mediaId, (await gql(DETAIL_Q, { id: first.mediaId })).Media);
      } catch {}
    }
  }, 1200);

  window.addEventListener('message', ev => {
    if (ev.origin !== location.origin) return;
    if (VIEWS[ev.data?.afNav]) switchSpace(ev.data.user, ev.data.afNav, true);
    else if (ev.data?.afToast) toast(ev.data.afToast);
  });
  window.addEventListener('popstate', () => {
    const to = parseRoute();
    if (!to?.view) return closeAllDecks();
    if (!(native && isListView(to.view))) switchSpace(to.user, to.view, false);
  });

  const reopen = Object.assign(document.createElement('button'), { id: 'afl-open', textContent: 'Deck view', onclick: () => setNative(false) });
  const shownUser = view => ({ FAVORITES: favUser, STATS: statsUser, SOCIAL: socUser, HOME: homeUser })[view] ?? pages[view]?.user ?? (isListView(view) ? listUser : null);
  let lastPath = location.pathname;
  function followPage() {
    const here = parseRoute(), view = here?.view;
    syncBell();
    if (lastPath !== location.pathname) {
      entryRound++; closeEntry();
      if (/^\/notifications/.test(lastPath + location.pathname)) setTimeout(checkUnread, 1500, true);
      lastPath = location.pathname;
    }
    if (native && isListView(view)) {
      if (!reopen.isConnected) document.body.appendChild(reopen);
      return;
    }
    if (reopen.isConnected) reopen.remove();
    if (native) setNative(false);
    if (view && view !== 'OVERVIEW') {
      // AniList swapped the page underneath (browser back or forward): the sidebar went with it
      if (currentView === view && !document.documentElement.classList.contains('afl-cold') && !document.querySelector('.user .overview')) mountColdSidebar(here.user);
      if (here.user !== shownUser(view) || currentView !== view || (view === 'FORUM' && forumAt !== location.pathname + location.search) || (view === 'MEDIA' && (mediaAt !== mediaIn().id || mediaView !== mediaIn().view))) switchSpace(here.user, view, false);
    } else if (currentView !== 'OVERVIEW' && !closing) {
      currentView = 'OVERVIEW';
      closeFavDeck(false, 1);
      closeStatsDeck(false);
      closeSocialDeck(false);
      closeHomeDeck(false);
      Object.keys(pages).forEach(v => closePageDeck(v));
      closeListDeck(document.documentElement.classList.contains('afl-cold'));
    }
  }
  setInterval(followPage, 300);
  followPage();

  document.addEventListener('keydown', e => {
    if (solo) { if (e.key === 'Escape') { if ($l('.pop')) closePops(); else closeEntry(); } return; }
    if (e.key === 'Escape') { closePost(); closeFocus(); closePops(); closeSetMenus(); }
    if (e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (feedLive() && !openPost && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      const f = $a('.hm-feed');
      return glideBy(f, (e.key === 'ArrowLeft' ? -1 : 1) * ((f.querySelector('.hm-card')?.offsetWidth ?? 280) + 14));
    }
    if (document.documentElement.dataset.afView && root?.classList.contains('open')) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1); }
      return;
    }
    if (!document.querySelector('[data-af-focus]') && document.querySelector(SEL)) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); moveOverview(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); moveOverview(1); }
    }
  });
})();

/* =========================================================================
   FLAMES: one WebGL renderer for character cards and activity streak covers
   ========================================================================= */
(() => {
  if (window.top !== window) return;
  const gl = document.createElement('canvas').getContext('webgl');
  if (!gl) return;

  // [height, thickness, speed, sparks, prismatic, outer, middle, core]
  const CHARACTER = [null, // 5k, 6k, 7k, 9k, 10k, 15k, 20k, 30k favorites
    [18, 5.5, .8, 0, 0, '#7a2200', '#e85d04', '#ffb703'],
    [23, 6.8, .95, 0, 0, '#9d2b00', '#ff7b00', '#ffd166'],
    [28, 8, 1.1, 1, 0, '#b83b00', '#ff9500', '#ffe885'],
    [33, 9, 1.25, 1, 0, '#cc4b00', '#ffae00', '#fff3b0'],
    [39, 10.2, 1.45, 1, 0, '#7f0000', '#ff1e1e', '#ffc266'],
    [45, 11.4, 1.65, 1, 0, '#0c27b8', '#1ca3ff', '#e8fcff'],
    [51, 12.6, 1.85, 1, 0, '#4c0099', '#e024d6', '#fff5ff'],
    [58, 13.8, 2.1, 1, 0, '#00d4ff', '#a855f7', '#ffffff']];
  const STREAK = [null, // 6, 12, 24, 50, 100, 200, 500, 1000 episodes. No gold: that belongs to Completed cards
    [15, 5, .75, 0, 0, '#7a2200', '#e85d04', '#ffb05c'],
    [21, 6, .9, 0, 0, '#9d2b00', '#ff7300', '#ffd9a0'],
    [27, 7, 1.05, 1, 0, '#8a0600', '#f0230f', '#ffb27a'],
    [32, 8, 1.2, 1, 0, '#8c0042', '#f5177a', '#ffd0e6'],
    [37, 9, 1.35, 1, 0, '#3d0a8f', '#9a3cff', '#ecd9ff'],
    [42, 10, 1.5, 1, 0, '#0a2a9f', '#1488ff', '#dcf6ff'],
    [47, 11, 1.7, 1, 0, '#00808f', '#35eaff', '#ffffff'],
    [52, 12, 1.9, 1, 1, '#7a1fa2', '#ff3b99', '#ffffff']];
  const SIDE = 36, TOP = 128, BOTTOM = 42; // room around the picture, in flame units

  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, `precision highp float;
    uniform float t,seed,scale,height,width,speed,sparks,prism,corner;uniform vec2 hs;uniform vec3 c0,c1,c2;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
    float fbm(vec2 p){return .55*noise(p)+.3*noise(p*2.1)+.15*noise(p*4.3);}
    float box(vec2 p){vec2 q=abs(p)-(hs-corner);return length(max(q,0.))+min(max(q.x,q.y),0.)-corner;}
    void main(){
      vec2 p=gl_FragCoord.xy/scale-vec2(${SIDE}.,${BOTTOM}.)-hs;
      float bd=box(p);
      if(bd<-10.)discard;
      float T=t*speed;
      vec2 wp=p+seed;
      float sway=(fbm(vec2(wp.x*.05+3.,wp.y*.05-T*3.))-.5)*13.*smoothstep(hs.y-130.,hs.y+70.,p.y);
      float x=p.x+sway;
      float r=noise(vec2((x+seed)*.11,wp.y*.018-T*2.2));
      float lift=height*(.18+1.2*pow(r,2.2));
      float d=box(vec2(x,p.y-clamp(p.y,0.,lift)));
      float n=fbm(vec2(wp.x*.12,wp.y*.042-T*3.4));
      float m=noise(vec2(wp.x*.2+9.,wp.y*.075-T*5.5));
      float above=clamp((p.y-hs.y)/(lift+width),0.,1.);
      float topSeal=smoothstep(hs.y-10.,hs.y-1.,p.y)*(1.-smoothstep(hs.y+1.,hs.y+14.,p.y))*(1.-smoothstep(hs.x-12.,hs.x+1.,abs(p.x)));
      float f=1.-max(d,0.)/(width*1.55)+(n-.52)*1.32+(m-.5)*.28+topSeal*.45;
      f=clamp(f-above*(1.-n)*.85,0.,1.)*(1.-pow(above,1.5))*(1.-smoothstep(hs.y+88.,hs.y+122.,p.y));
      f*=1.-smoothstep(width*.85,width*1.65,d);
      vec3 k0=c0,k1=c1;
      if(prism>.5){
        vec3 hue=.56+.44*cos(6.2831*(atan(p.y/hs.y,p.x/hs.x)/6.2831+t*.2+vec3(0.,.33,.67)));
        k0=hue*.7;k1=hue;
      }
      vec3 col=mix(mix(k0,k1,.75),k1,smoothstep(.24,.64,f));
      col=mix(col,c2,smoothstep(.76,1.,f)*(1.-smoothstep(1.,width*.8,d)));
      float a=smoothstep(.22,.72,f);
      float glow=.34*exp(-max(d,0.)/(width*1.1))*(1.-above)*(.8+.2*noise(vec2(t*6.,seed)));
      col=mix(k1,col,a/max(a+glow*(1.-a),.001));
      a=a+glow*(1.-a);
      vec2 g=vec2(wp.x/9.,wp.y/11.-T*4.);
      float spark=sparks*step(.93,hash(floor(g)))*smoothstep(.22,.05,length(fract(g)-.5))
        *step(hs.y-35.,p.y)*(1.-smoothstep(hs.y+40.,hs.y+114.,p.y))*step(abs(p.x),hs.x+28.);
      col=mix(col,c2,spark);a=max(a,spark);
      float bounds=(1.-smoothstep(hs.x+20.,hs.x+34.,abs(p.x)))*(1.-smoothstep(hs.y+92.,hs.y+124.,p.y))*smoothstep(-hs.y-40.,-hs.y-22.,p.y);
      a*=smoothstep(-8.5,1.8,bd+(n-.5)*4.8)*bounds;
      gl_FragColor=vec4(col*a,a);
    }`));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return console.warn('Deck flames:', gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const U = Object.fromEntries(['t', 'seed', 'scale', 'height', 'width', 'speed', 'sparks', 'prism', 'corner', 'hs', 'c0', 'c1', 'c2'].map(n => [n, gl.getUniformLocation(prog, n)]));
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  [CHARACTER, STREAK].forEach(set => set.forEach(t => { if (t) for (const i of [5, 6, 7]) t[i] = rgb(t[i]); }));

  const KINDS = [
    { hosts: ':is(#afl, #af-media) .char-card:not([data-tier="0"]) .char-frame', tier: h => CHARACTER[h.parentElement?.dataset.tier],
      zoom: h => h.offsetWidth / 128, sharp: 1, live: () => !!document.querySelector('#afl.open, #af-media.open') },
    { hosts: '.user .activity-entry[data-af-streak]:not([data-af-focus]) .af-cover-wrap', tier: h => STREAK[h.closest('.activity-entry:not([data-af-focus])')?.dataset.afStreak],
      zoom: h => Math.min(1.6, Math.max(1, h.offsetWidth / 220)), sharp: .75, live: () => !document.documentElement.dataset.afView },
    { hosts: ':is(#af-home, #af-media) .hm-card[data-af-streak] .hm-cover', tier: h => STREAK[h.closest('.hm-card')?.dataset.afStreak],
      zoom: h => Math.min(1.4, Math.max(.9, h.offsetWidth / 240)), sharp: .75, live: () => !!document.querySelector('#af-home.open, #af-media.open') }
  ];
  const flames = new Map(); // host -> { canvas, ctx, kind, seed }
  const remove = (host, f) => { f.canvas.remove(); flames.delete(host); };
  function scan() {
    for (const kind of KINDS) document.querySelectorAll(kind.hosts).forEach(host => {
      if (flames.has(host)) return;
      const canvas = Object.assign(document.createElement('canvas'), { className: 'af-flame' });
      host.appendChild(canvas);
      flames.set(host, { canvas, ctx: canvas.getContext('2d'), kind, seed: Math.random() * 500 });
    });
  }
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; scan(); });
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-af-streak', 'data-af-focus'] });

  function draw(host, f, tier, now) {
    const w = host.offsetWidth, h = host.offsetHeight;
    if (!w || !h) return;
    const zoom = f.kind.zoom(host), res = Math.min(devicePixelRatio || 1, 1.5) * f.kind.sharp;
    const cw = w + SIDE * 2 * zoom, ch = h + (TOP + BOTTOM) * zoom, pw = Math.round(cw * res), ph = Math.round(ch * res);
    if (f.canvas.width !== pw || f.canvas.height !== ph) {
      f.canvas.width = pw; f.canvas.height = ph;
      Object.assign(f.canvas.style, { width: cw + 'px', height: ch + 'px', left: -SIDE * zoom + 'px', top: -TOP * zoom + 'px' });
    }
    if (gl.canvas.width < pw) gl.canvas.width = pw;
    if (gl.canvas.height < ph) gl.canvas.height = ph;
    const [height, width, speed, sparks, prism, c0, c1, c2] = tier;
    gl.viewport(0, 0, pw, ph);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const set = { t: now / 1000, seed: f.seed, scale: res * zoom, height, width, speed, sparks, prism, corner: 14 / zoom };
    for (const k in set) gl.uniform1f(U[k], set[k]);
    gl.uniform2f(U.hs, w / 2 / zoom, h / 2 / zoom);
    gl.uniform3fv(U.c0, c0); gl.uniform3fv(U.c1, c1); gl.uniform3fv(U.c2, c2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    f.ctx.clearRect(0, 0, pw, ph);
    f.ctx.drawImage(gl.canvas, 0, gl.canvas.height - ph, pw, ph, 0, 0, pw, ph);
    f.drawn = tier;
  }

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (now - last < 32 || !flames.size) return; // about 30 frames a second
    last = now;
    const live = KINDS.map(k => k.live());
    for (const [host, f] of flames) {
      const tier = host.isConnected && f.kind.tier(host);
      if (!tier) { remove(host, f); continue; }
      if (!live[KINDS.indexOf(f.kind)] || (still && f.drawn === tier)) continue;
      const r = host.getBoundingClientRect();
      if (r.right < -40 || r.left > innerWidth + 40 || r.top > innerHeight + 40 || r.bottom < -40) continue;
      draw(host, f, tier, now);
    }
  }
  scan();
  requestAnimationFrame(frame);
})();

/* ===== Markdown converter: marked 0.3.19, https://github.com/markedjs/marked, MIT license =====
Copyright (c) 2011-2018, Christopher Jeffrey (https://github.com/chjj/)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/
function loadMarked() {
  const module = { exports: {} }, exports = module.exports;
!function(e){"use strict";var t={newline:/^\n+/,code:/^( {4}[^\n]+\n*)+/,fences:f,hr:/^ {0,3}((?:- *){3,}|(?:_ *){3,}|(?:\* *){3,})(?:\n+|$)/,heading:/^ *(#{1,6}) *([^\n]+?) *#* *(?:\n+|$)/,nptable:f,blockquote:/^( {0,3}> ?(paragraph|[^\n]*)(?:\n|$))+/,list:/^( *)(bull) [\s\S]+?(?:hr|def|\n{2,}(?! )(?!\1bull )\n*|\s*$)/,html:/^ *(?:comment *(?:\n|\s*$)|closed *(?:\n{2,}|\s*$)|closing *(?:\n{2,}|\s*$))/,def:/^ {0,3}\[(label)\]: *\n? *<?([^\s>]+)>?(?:(?: +\n? *| *\n *)(title))? *(?:\n+|$)/,table:f,lheading:/^([^\n]+)\n *(=|-){2,} *(?:\n+|$)/,paragraph:/^([^\n]+(?:\n?(?!hr|heading|lheading| {0,3}>|tag)[^\n]+)+)/,text:/^[^\n]+/};function n(e){this.tokens=[],this.tokens.links={},this.options=e||k.defaults,this.rules=t.normal,this.options.gfm&&(this.options.tables?this.rules=t.tables:this.rules=t.gfm)}t._label=/(?:\\[\[\]]|[^\[\]])+/,t._title=/(?:"(?:\\"|[^"]|"[^"\n]*")*"|'\n?(?:[^'\n]+\n?)*'|\([^()]*\))/,t.def=p(t.def).replace("label",t._label).replace("title",t._title).getRegex(),t.bullet=/(?:[*+-]|\d+\.)/,t.item=/^( *)(bull) [^\n]*(?:\n(?!\1bull )[^\n]*)*/,t.item=p(t.item,"gm").replace(/bull/g,t.bullet).getRegex(),t.list=p(t.list).replace(/bull/g,t.bullet).replace("hr","\\n+(?=\\1?(?:(?:- *){3,}|(?:_ *){3,}|(?:\\* *){3,})(?:\\n+|$))").replace("def","\\n+(?="+t.def.source+")").getRegex(),t._tag="(?!(?:a|em|strong|small|s|cite|q|dfn|abbr|data|time|code|var|samp|kbd|sub|sup|i|b|u|mark|ruby|rt|rp|bdi|bdo|span|br|wbr|ins|del|img)\\b)\\w+(?!:|[^\\w\\s@]*@)\\b",t.html=p(t.html).replace("comment",/<!--[\s\S]*?-->/).replace("closed",/<(tag)[\s\S]+?<\/\1>/).replace("closing",/<tag(?:"[^"]*"|'[^']*'|\s[^'"\/>\s]*)*?\/?>/).replace(/tag/g,t._tag).getRegex(),t.paragraph=p(t.paragraph).replace("hr",t.hr).replace("heading",t.heading).replace("lheading",t.lheading).replace("tag","<"+t._tag).getRegex(),t.blockquote=p(t.blockquote).replace("paragraph",t.paragraph).getRegex(),t.normal=d({},t),t.gfm=d({},t.normal,{fences:/^ *(`{3,}|~{3,})[ \.]*(\S+)? *\n([\s\S]*?)\n? *\1 *(?:\n+|$)/,paragraph:/^/,heading:/^ *(#{1,6}) +([^\n]+?) *#* *(?:\n+|$)/}),t.gfm.paragraph=p(t.paragraph).replace("(?!","(?!"+t.gfm.fences.source.replace("\\1","\\2")+"|"+t.list.source.replace("\\1","\\3")+"|").getRegex(),t.tables=d({},t.gfm,{nptable:/^ *(\S.*\|.*)\n *([-:]+ *\|[-| :]*)\n((?:.*\|.*(?:\n|$))*)\n*/,table:/^ *\|(.+)\n *\|( *[-:]+[-| :]*)\n((?: *\|.*(?:\n|$))*)\n*/}),n.rules=t,n.lex=function(e,t){return new n(t).lex(e)},n.prototype.lex=function(e){return e=e.replace(/\r\n|\r/g,"\n").replace(/\t/g,"    ").replace(/\u00a0/g," ").replace(/\u2424/g,"\n"),this.token(e,!0)},n.prototype.token=function(e,n){var r,s,i,l,o,a,h,p,u,c,g;for(e=e.replace(/^ +$/gm,"");e;)if((i=this.rules.newline.exec(e))&&(e=e.substring(i[0].length),i[0].length>1&&this.tokens.push({type:"space"})),i=this.rules.code.exec(e))e=e.substring(i[0].length),i=i[0].replace(/^ {4}/gm,""),this.tokens.push({type:"code",text:this.options.pedantic?i:i.replace(/\n+$/,"")});else if(i=this.rules.fences.exec(e))e=e.substring(i[0].length),this.tokens.push({type:"code",lang:i[2],text:i[3]||""});else if(i=this.rules.heading.exec(e))e=e.substring(i[0].length),this.tokens.push({type:"heading",depth:i[1].length,text:i[2]});else if(n&&(i=this.rules.nptable.exec(e))){for(e=e.substring(i[0].length),a={type:"table",header:i[1].replace(/^ *| *\| *$/g,"").split(/ *\| */),align:i[2].replace(/^ *|\| *$/g,"").split(/ *\| */),cells:i[3].replace(/\n$/,"").split("\n")},p=0;p<a.align.length;p++)/^ *-+: *$/.test(a.align[p])?a.align[p]="right":/^ *:-+: *$/.test(a.align[p])?a.align[p]="center":/^ *:-+ *$/.test(a.align[p])?a.align[p]="left":a.align[p]=null;for(p=0;p<a.cells.length;p++)a.cells[p]=a.cells[p].split(/ *\| */);this.tokens.push(a)}else if(i=this.rules.hr.exec(e))e=e.substring(i[0].length),this.tokens.push({type:"hr"});else if(i=this.rules.blockquote.exec(e))e=e.substring(i[0].length),this.tokens.push({type:"blockquote_start"}),i=i[0].replace(/^ *> ?/gm,""),this.token(i,n),this.tokens.push({type:"blockquote_end"});else if(i=this.rules.list.exec(e)){for(e=e.substring(i[0].length),g=(l=i[2]).length>1,this.tokens.push({type:"list_start",ordered:g,start:g?+l:""}),r=!1,c=(i=i[0].match(this.rules.item)).length,p=0;p<c;p++)h=(a=i[p]).length,~(a=a.replace(/^ *([*+-]|\d+\.) +/,"")).indexOf("\n ")&&(h-=a.length,a=this.options.pedantic?a.replace(/^ {1,4}/gm,""):a.replace(new RegExp("^ {1,"+h+"}","gm"),"")),this.options.smartLists&&p!==c-1&&(l===(o=t.bullet.exec(i[p+1])[0])||l.length>1&&o.length>1||(e=i.slice(p+1).join("\n")+e,p=c-1)),s=r||/\n\n(?!\s*$)/.test(a),p!==c-1&&(r="\n"===a.charAt(a.length-1),s||(s=r)),this.tokens.push({type:s?"loose_item_start":"list_item_start"}),this.token(a,!1),this.tokens.push({type:"list_item_end"});this.tokens.push({type:"list_end"})}else if(i=this.rules.html.exec(e))e=e.substring(i[0].length),this.tokens.push({type:this.options.sanitize?"paragraph":"html",pre:!this.options.sanitizer&&("pre"===i[1]||"script"===i[1]||"style"===i[1]),text:i[0]});else if(n&&(i=this.rules.def.exec(e)))e=e.substring(i[0].length),i[3]&&(i[3]=i[3].substring(1,i[3].length-1)),u=i[1].toLowerCase(),this.tokens.links[u]||(this.tokens.links[u]={href:i[2],title:i[3]});else if(n&&(i=this.rules.table.exec(e))){for(e=e.substring(i[0].length),a={type:"table",header:i[1].replace(/^ *| *\| *$/g,"").split(/ *\| */),align:i[2].replace(/^ *|\| *$/g,"").split(/ *\| */),cells:i[3].replace(/(?: *\| *)?\n$/,"").split("\n")},p=0;p<a.align.length;p++)/^ *-+: *$/.test(a.align[p])?a.align[p]="right":/^ *:-+: *$/.test(a.align[p])?a.align[p]="center":/^ *:-+ *$/.test(a.align[p])?a.align[p]="left":a.align[p]=null;for(p=0;p<a.cells.length;p++)a.cells[p]=a.cells[p].replace(/^ *\| *| *\| *$/g,"").split(/ *\| */);this.tokens.push(a)}else if(i=this.rules.lheading.exec(e))e=e.substring(i[0].length),this.tokens.push({type:"heading",depth:"="===i[2]?1:2,text:i[1]});else if(n&&(i=this.rules.paragraph.exec(e)))e=e.substring(i[0].length),this.tokens.push({type:"paragraph",text:"\n"===i[1].charAt(i[1].length-1)?i[1].slice(0,-1):i[1]});else if(i=this.rules.text.exec(e))e=e.substring(i[0].length),this.tokens.push({type:"text",text:i[0]});else if(e)throw new Error("Infinite loop on byte: "+e.charCodeAt(0));return this.tokens};var r={escape:/^\\([\\`*{}\[\]()#+\-.!_>])/,autolink:/^<(scheme:[^\s\x00-\x1f<>]*|email)>/,url:f,tag:/^<!--[\s\S]*?-->|^<\/?[a-zA-Z0-9\-]+(?:"[^"]*"|'[^']*'|\s[^<'">\/\s]*)*?\/?>/,link:/^!?\[(inside)\]\(href\)/,reflink:/^!?\[(inside)\]\s*\[([^\]]*)\]/,nolink:/^!?\[((?:\[[^\[\]]*\]|\\[\[\]]|[^\[\]])*)\]/,strong:/^__([\s\S]+?)__(?!_)|^\*\*([\s\S]+?)\*\*(?!\*)/,em:/^_([^\s_](?:[^_]|__)+?[^\s_])_\b|^\*((?:\*\*|[^*])+?)\*(?!\*)/,code:/^(`+)\s*([\s\S]*?[^`]?)\s*\1(?!`)/,br:/^ {2,}\n(?!\s*$)/,del:f,text:/^[\s\S]+?(?=[\\<!\[`*]|\b_| {2,}\n|$)/};function s(e,t){if(this.options=t||k.defaults,this.links=e,this.rules=r.normal,this.renderer=this.options.renderer||new i,this.renderer.options=this.options,!this.links)throw new Error("Tokens array requires a `links` property.");this.options.gfm?this.options.breaks?this.rules=r.breaks:this.rules=r.gfm:this.options.pedantic&&(this.rules=r.pedantic)}function i(e){this.options=e||{}}function l(){}function o(e){this.tokens=[],this.token=null,this.options=e||k.defaults,this.options.renderer=this.options.renderer||new i,this.renderer=this.options.renderer,this.renderer.options=this.options}function a(e,t){return e.replace(t?/&/g:/&(?!#?\w+;)/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function h(e){return e.replace(/&(#(?:\d+)|(?:#x[0-9A-Fa-f]+)|(?:\w+));?/gi,function(e,t){return"colon"===(t=t.toLowerCase())?":":"#"===t.charAt(0)?"x"===t.charAt(1)?String.fromCharCode(parseInt(t.substring(2),16)):String.fromCharCode(+t.substring(1)):""})}function p(e,t){return e=e.source,t=t||"",{replace:function(t,n){return n=(n=n.source||n).replace(/(^|[^\[])\^/g,"$1"),e=e.replace(t,n),this},getRegex:function(){return new RegExp(e,t)}}}function u(e,t){return c[" "+e]||(/^[^:]+:\/*[^/]*$/.test(e)?c[" "+e]=e+"/":c[" "+e]=e.replace(/[^/]*$/,"")),e=c[" "+e],"//"===t.slice(0,2)?e.replace(/:[\s\S]*/,":")+t:"/"===t.charAt(0)?e.replace(/(:\/*[^/]*)[\s\S]*/,"$1")+t:e+t}r._scheme=/[a-zA-Z][a-zA-Z0-9+.-]{1,31}/,r._email=/[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+(@)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+(?![-_])/,r.autolink=p(r.autolink).replace("scheme",r._scheme).replace("email",r._email).getRegex(),r._inside=/(?:\[[^\[\]]*\]|\\[\[\]]|[^\[\]]|\](?=[^\[]*\]))*/,r._href=/\s*<?([\s\S]*?)>?(?:\s+['"]([\s\S]*?)['"])?\s*/,r.link=p(r.link).replace("inside",r._inside).replace("href",r._href).getRegex(),r.reflink=p(r.reflink).replace("inside",r._inside).getRegex(),r.normal=d({},r),r.pedantic=d({},r.normal,{strong:/^__(?=\S)([\s\S]*?\S)__(?!_)|^\*\*(?=\S)([\s\S]*?\S)\*\*(?!\*)/,em:/^_(?=\S)([\s\S]*?\S)_(?!_)|^\*(?=\S)([\s\S]*?\S)\*(?!\*)/}),r.gfm=d({},r.normal,{escape:p(r.escape).replace("])","~|])").getRegex(),url:p(/^((?:ftp|https?):\/\/|www\.)(?:[a-zA-Z0-9\-]+\.?)+[^\s<]*|^email/).replace("email",r._email).getRegex(),_backpedal:/(?:[^?!.,:;*_~()&]+|\([^)]*\)|&(?![a-zA-Z0-9]+;$)|[?!.,:;*_~)]+(?!$))+/,del:/^~~(?=\S)([\s\S]*?\S)~~/,text:p(r.text).replace("]|","~]|").replace("|","|https?://|ftp://|www\\.|[a-zA-Z0-9.!#$%&'*+/=?^_`{\\|}~-]+@|").getRegex()}),r.breaks=d({},r.gfm,{br:p(r.br).replace("{2,}","*").getRegex(),text:p(r.gfm.text).replace("{2,}","*").getRegex()}),s.rules=r,s.output=function(e,t,n){return new s(t,n).output(e)},s.prototype.output=function(e){for(var t,n,r,s,i="";e;)if(s=this.rules.escape.exec(e))e=e.substring(s[0].length),i+=s[1];else if(s=this.rules.autolink.exec(e))e=e.substring(s[0].length),r="@"===s[2]?"mailto:"+(n=a(this.mangle(s[1]))):n=a(s[1]),i+=this.renderer.link(r,null,n);else if(this.inLink||!(s=this.rules.url.exec(e))){if(s=this.rules.tag.exec(e))!this.inLink&&/^<a /i.test(s[0])?this.inLink=!0:this.inLink&&/^<\/a>/i.test(s[0])&&(this.inLink=!1),e=e.substring(s[0].length),i+=this.options.sanitize?this.options.sanitizer?this.options.sanitizer(s[0]):a(s[0]):s[0];else if(s=this.rules.link.exec(e))e=e.substring(s[0].length),this.inLink=!0,i+=this.outputLink(s,{href:s[2],title:s[3]}),this.inLink=!1;else if((s=this.rules.reflink.exec(e))||(s=this.rules.nolink.exec(e))){if(e=e.substring(s[0].length),t=(s[2]||s[1]).replace(/\s+/g," "),!(t=this.links[t.toLowerCase()])||!t.href){i+=s[0].charAt(0),e=s[0].substring(1)+e;continue}this.inLink=!0,i+=this.outputLink(s,t),this.inLink=!1}else if(s=this.rules.strong.exec(e))e=e.substring(s[0].length),i+=this.renderer.strong(this.output(s[2]||s[1]));else if(s=this.rules.em.exec(e))e=e.substring(s[0].length),i+=this.renderer.em(this.output(s[2]||s[1]));else if(s=this.rules.code.exec(e))e=e.substring(s[0].length),i+=this.renderer.codespan(a(s[2].trim(),!0));else if(s=this.rules.br.exec(e))e=e.substring(s[0].length),i+=this.renderer.br();else if(s=this.rules.del.exec(e))e=e.substring(s[0].length),i+=this.renderer.del(this.output(s[1]));else if(s=this.rules.text.exec(e))e=e.substring(s[0].length),i+=this.renderer.text(a(this.smartypants(s[0])));else if(e)throw new Error("Infinite loop on byte: "+e.charCodeAt(0))}else s[0]=this.rules._backpedal.exec(s[0])[0],e=e.substring(s[0].length),"@"===s[2]?r="mailto:"+(n=a(s[0])):(n=a(s[0]),r="www."===s[1]?"http://"+n:n),i+=this.renderer.link(r,null,n);return i},s.prototype.outputLink=function(e,t){var n=a(t.href),r=t.title?a(t.title):null;return"!"!==e[0].charAt(0)?this.renderer.link(n,r,this.output(e[1])):this.renderer.image(n,r,a(e[1]))},s.prototype.smartypants=function(e){return this.options.smartypants?e.replace(/---/g,"—").replace(/--/g,"–").replace(/(^|[-\u2014/(\[{"\s])'/g,"$1‘").replace(/'/g,"’").replace(/(^|[-\u2014/(\[{\u2018\s])"/g,"$1“").replace(/"/g,"”").replace(/\.{3}/g,"…"):e},s.prototype.mangle=function(e){if(!this.options.mangle)return e;for(var t,n="",r=e.length,s=0;s<r;s++)t=e.charCodeAt(s),Math.random()>.5&&(t="x"+t.toString(16)),n+="&#"+t+";";return n},i.prototype.code=function(e,t,n){if(this.options.highlight){var r=this.options.highlight(e,t);null!=r&&r!==e&&(n=!0,e=r)}return t?'<pre><code class="'+this.options.langPrefix+a(t,!0)+'">'+(n?e:a(e,!0))+"\n</code></pre>\n":"<pre><code>"+(n?e:a(e,!0))+"\n</code></pre>"},i.prototype.blockquote=function(e){return"<blockquote>\n"+e+"</blockquote>\n"},i.prototype.html=function(e){return e},i.prototype.heading=function(e,t,n){return"<h"+t+' id="'+this.options.headerPrefix+n.toLowerCase().replace(/[^\w]+/g,"-")+'">'+e+"</h"+t+">\n"},i.prototype.hr=function(){return this.options.xhtml?"<hr/>\n":"<hr>\n"},i.prototype.list=function(e,t,n){var r=t?"ol":"ul";return"<"+r+(t&&1!==n?' start="'+n+'"':"")+">\n"+e+"</"+r+">\n"},i.prototype.listitem=function(e){return"<li>"+e+"</li>\n"},i.prototype.paragraph=function(e){return"<p>"+e+"</p>\n"},i.prototype.table=function(e,t){return"<table>\n<thead>\n"+e+"</thead>\n<tbody>\n"+t+"</tbody>\n</table>\n"},i.prototype.tablerow=function(e){return"<tr>\n"+e+"</tr>\n"},i.prototype.tablecell=function(e,t){var n=t.header?"th":"td";return(t.align?"<"+n+' style="text-align:'+t.align+'">':"<"+n+">")+e+"</"+n+">\n"},i.prototype.strong=function(e){return"<strong>"+e+"</strong>"},i.prototype.em=function(e){return"<em>"+e+"</em>"},i.prototype.codespan=function(e){return"<code>"+e+"</code>"},i.prototype.br=function(){return this.options.xhtml?"<br/>":"<br>"},i.prototype.del=function(e){return"<del>"+e+"</del>"},i.prototype.link=function(e,t,n){if(this.options.sanitize){try{var r=decodeURIComponent(h(e)).replace(/[^\w:]/g,"").toLowerCase()}catch(e){return n}if(0===r.indexOf("javascript:")||0===r.indexOf("vbscript:")||0===r.indexOf("data:"))return n}this.options.baseUrl&&!g.test(e)&&(e=u(this.options.baseUrl,e));var s='<a href="'+e+'"';return t&&(s+=' title="'+t+'"'),s+=">"+n+"</a>"},i.prototype.image=function(e,t,n){this.options.baseUrl&&!g.test(e)&&(e=u(this.options.baseUrl,e));var r='<img src="'+e+'" alt="'+n+'"';return t&&(r+=' title="'+t+'"'),r+=this.options.xhtml?"/>":">"},i.prototype.text=function(e){return e},l.prototype.strong=l.prototype.em=l.prototype.codespan=l.prototype.del=l.prototype.text=function(e){return e},l.prototype.link=l.prototype.image=function(e,t,n){return""+n},l.prototype.br=function(){return""},o.parse=function(e,t){return new o(t).parse(e)},o.prototype.parse=function(e){this.inline=new s(e.links,this.options),this.inlineText=new s(e.links,d({},this.options,{renderer:new l})),this.tokens=e.reverse();for(var t="";this.next();)t+=this.tok();return t},o.prototype.next=function(){return this.token=this.tokens.pop()},o.prototype.peek=function(){return this.tokens[this.tokens.length-1]||0},o.prototype.parseText=function(){for(var e=this.token.text;"text"===this.peek().type;)e+="\n"+this.next().text;return this.inline.output(e)},o.prototype.tok=function(){switch(this.token.type){case"space":return"";case"hr":return this.renderer.hr();case"heading":return this.renderer.heading(this.inline.output(this.token.text),this.token.depth,h(this.inlineText.output(this.token.text)));case"code":return this.renderer.code(this.token.text,this.token.lang,this.token.escaped);case"table":var e,t,n,r,s="",i="";for(n="",e=0;e<this.token.header.length;e++)n+=this.renderer.tablecell(this.inline.output(this.token.header[e]),{header:!0,align:this.token.align[e]});for(s+=this.renderer.tablerow(n),e=0;e<this.token.cells.length;e++){for(t=this.token.cells[e],n="",r=0;r<t.length;r++)n+=this.renderer.tablecell(this.inline.output(t[r]),{header:!1,align:this.token.align[r]});i+=this.renderer.tablerow(n)}return this.renderer.table(s,i);case"blockquote_start":for(i="";"blockquote_end"!==this.next().type;)i+=this.tok();return this.renderer.blockquote(i);case"list_start":i="";for(var l=this.token.ordered,o=this.token.start;"list_end"!==this.next().type;)i+=this.tok();return this.renderer.list(i,l,o);case"list_item_start":for(i="";"list_item_end"!==this.next().type;)i+="text"===this.token.type?this.parseText():this.tok();return this.renderer.listitem(i);case"loose_item_start":for(i="";"list_item_end"!==this.next().type;)i+=this.tok();return this.renderer.listitem(i);case"html":var a=this.token.pre||this.options.pedantic?this.token.text:this.inline.output(this.token.text);return this.renderer.html(a);case"paragraph":return this.renderer.paragraph(this.inline.output(this.token.text));case"text":return this.renderer.paragraph(this.parseText())}};var c={},g=/^$|^[a-z][a-z0-9+.-]*:|^[?#]/i;function f(){}function d(e){for(var t,n,r=1;r<arguments.length;r++)for(n in t=arguments[r])Object.prototype.hasOwnProperty.call(t,n)&&(e[n]=t[n]);return e}function k(e,t,r){if(null==e)throw new Error("marked(): input parameter is undefined or null");if("string"!=typeof e)throw new Error("marked(): input parameter is of type "+Object.prototype.toString.call(e)+", string expected");if(r||"function"==typeof t){r||(r=t,t=null);var s,i,l=(t=d({},k.defaults,t||{})).highlight,h=0;try{s=n.lex(e,t)}catch(e){return r(e)}i=s.length;var p=function(e){if(e)return t.highlight=l,r(e);var n;try{n=o.parse(s,t)}catch(t){e=t}return t.highlight=l,e?r(e):r(null,n)};if(!l||l.length<3)return p();if(delete t.highlight,!i)return p();for(;h<s.length;h++)!function(e){"code"!==e.type?--i||p():l(e.text,e.lang,function(t,n){return t?p(t):null==n||n===e.text?--i||p():(e.text=n,e.escaped=!0,void(--i||p()))})}(s[h])}else try{return t&&(t=d({},k.defaults,t)),o.parse(n.lex(e,t),t)}catch(e){if(e.message+="\nPlease report this to https://github.com/markedjs/marked.",(t||k.defaults).silent)return"<p>An error occurred:</p><pre>"+a(e.message+"",!0)+"</pre>";throw e}}f.exec=f,k.options=k.setOptions=function(e){return d(k.defaults,e),k},k.defaults={gfm:!0,tables:!0,breaks:!1,pedantic:!1,sanitize:!1,sanitizer:null,mangle:!0,smartLists:!1,silent:!1,highlight:null,langPrefix:"lang-",smartypants:!1,headerPrefix:"",renderer:new i,xhtml:!1,baseUrl:null},k.Parser=o,k.parser=o.parse,k.Renderer=i,k.TextRenderer=l,k.Lexer=n,k.lexer=n.lex,k.InlineLexer=s,k.inlineLexer=s.output,k.parse=k,"undefined"!=typeof module&&"object"==typeof exports?module.exports=k:"function"==typeof define&&define.amd?define(function(){return k}):e.marked=k}(this||("undefined"!=typeof window?window:global));
  return module.exports;
}
