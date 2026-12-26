#!/usr/bin/env node
// Online dev tool: expands every Canon FranchiseHub to a complete cross-media roster
// using TMDB + RAWG, auto-links matching local catalog entries, and writes offline fixtures
// (server/data/catalog-expanded.json + server/data/seed/franchises.json) so `npm run seed` stays 100% offline.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { fetchDetail } from '../server/services/upstream.js';

const ROOT = new URL('../', import.meta.url);
const DATA_DIR = new URL('server/data/', ROOT);
const EXPANDED_FILE = new URL('catalog-expanded.json', DATA_DIR);
const FRANCHISES_FILE = new URL('seed/franchises.json', DATA_DIR);
const TMDB = 'https://api.themoviedb.org/3';
const RAWG = 'https://api.rawg.io/api';
const THROTTLE_MS = 250;
const TIMEOUT_MS = 15000;
const TYPE_ORDER = { GAME: 0, MOVIE: 1, TV: 2 };

// Canonical cross-media rosters for every seeded FranchiseHub (exact real-world releases).
const FRANCHISE_ROSTERS = {
  'resident-evil': {
    autoLink: [/^resident evil\b/i, /^biohazard\b/i],
    entries: [
      // Mainline & key games
      { type: 'GAME', query: 'Resident Evil', year: 1996, match: /^resident evil(\s*\(1996\))?$/i },
      { type: 'GAME', query: 'Resident Evil 2', year: 1998, match: /^resident evil 2(\s*\(1998\))?$/i },
      { type: 'GAME', query: 'Resident Evil 3 Nemesis', year: 1999, match: /resident evil 3.*nemesis|^resident evil 3\s*\(1999\)$/i },
      { type: 'GAME', query: 'Resident Evil Code Veronica', year: 2000, yearTol: 2, match: /code[:\s–-]+veronica/i },
      { type: 'GAME', query: 'Resident Evil 0', year: 2002, yearTol: 14, match: /resident evil\s*(0|zero)/i },
      { type: 'GAME', query: 'Resident Evil 4', year: 2005, match: /^resident evil 4(\s*\(2005\))?$/i },
      { type: 'GAME', query: 'Resident Evil 5', year: 2009, match: /^resident evil 5$/i },
      { type: 'GAME', query: 'Resident Evil Revelations', year: 2012, match: /^resident evil:?\s*revelations$/i },
      { type: 'GAME', query: 'Resident Evil 6', year: 2012, match: /^resident evil 6$/i },
      { type: 'GAME', query: 'Resident Evil HD Remaster', year: 2015, yearTol: 1, match: /resident evil.*hd remaster/i },
      { type: 'GAME', query: 'Resident Evil Revelations 2', year: 2015, match: /^resident evil:?\s*revelations 2$/i },
      { type: 'GAME', query: 'Resident Evil 7 Biohazard', year: 2017, match: /resident evil\s*(7|vii).*biohazard|^resident evil 7$/i },
      { type: 'GAME', query: 'Resident Evil 2', year: 2019, match: /^resident evil 2(\s*\(2019\)|\s*remake)?$/i },
      { type: 'GAME', query: 'Resident Evil 3', year: 2020, match: /^resident evil 3(\s*\(2020\)|\s*remake)?$/i },
      { type: 'GAME', query: 'Resident Evil Village', year: 2021, match: /resident evil:?\s*village/i },
      { type: 'GAME', query: 'Resident Evil 4', year: 2023, match: /^resident evil 4(\s*\(2023\)|\s*remake)?$/i },
      {
        type: 'GAME',
        query: 'Resident Evil 9 Requiem',
        year: 2026,
        yearTol: 1,
        allowNullYear: true,
        match: /^resident evil(\s*9)?:?\s*requiem$/i,
        overrides: { title: 'Resident Evil Requiem', year: 2026, releaseDate: '2026-02-27T00:00:00.000Z', upcoming: false },
        fallback: {
          mediaKey: 'game-98000001',
          type: 'GAME',
          source: 'RAWG',
          externalId: 98000001,
          title: 'Resident Evil Requiem',
          originalTitle: 'Biohazard Requiem',
          releaseDate: '2026-02-27T00:00:00.000Z',
          year: 2026,
          upcoming: false,
          releaseWindow: null,
          overview: 'Capcom’s ninth mainline survival horror entry returns to the ruins of Raccoon City as FBI technical analyst Grace Ashcroft investigates a chain of unexplained deaths tied to Umbrella’s buried legacy.',
          posterUrl: null,
          backdropUrl: null,
          genres: ['Action', 'Horror', 'Survival Horror'],
          platforms: ['PC', 'PlayStation 5', 'Xbox Series S/X'],
          developers: ['Capcom'],
          avgPlaytimeHours: 16,
        },
      },
      {
        type: 'GAME',
        query: 'Resident Evil Veronica',
        year: 2027,
        yearTol: 2,
        allowNullYear: true,
        match: /resident evil:?\s*(code:?\s*)?veronica(\s*remake)?$/i,
        overrides: { title: 'Resident Evil Veronica', year: 2027, releaseDate: null, upcoming: true, releaseWindow: 'Fall 2027' },
        fallback: {
          mediaKey: 'game-98000002',
          type: 'GAME',
          source: 'RAWG',
          externalId: 98000002,
          title: 'Resident Evil Veronica',
          originalTitle: 'Resident Evil Code: Veronica Remake',
          releaseDate: null,
          year: 2027,
          upcoming: true,
          releaseWindow: 'Fall 2027',
          overview: 'Capcom’s RE Engine remake of Resident Evil Code: Veronica follows Claire and Chris Redfield from the isolated Rockfort Island prison to a frozen Umbrella research base in Antarctica.',
          posterUrl: null,
          backdropUrl: null,
          genres: ['Action', 'Horror', 'Survival Horror'],
          platforms: ['PC', 'PlayStation 5', 'Xbox Series S/X'],
          developers: ['Capcom'],
          avgPlaytimeHours: null,
        },
      },
      // Live-action films
      { type: 'MOVIE', query: 'Resident Evil', year: 2002, match: /^resident evil$/i },
      { type: 'MOVIE', query: 'Resident Evil: Apocalypse', year: 2004, match: /apocalypse/i },
      { type: 'MOVIE', query: 'Resident Evil: Extinction', year: 2007, match: /extinction/i },
      { type: 'MOVIE', query: 'Resident Evil: Afterlife', year: 2010, match: /afterlife/i },
      { type: 'MOVIE', query: 'Resident Evil: Retribution', year: 2012, match: /retribution/i },
      { type: 'MOVIE', query: 'Resident Evil: The Final Chapter', year: 2016, match: /final chapter/i },
      { type: 'MOVIE', query: 'Resident Evil: Welcome to Raccoon City', year: 2021, match: /welcome to raccoon city/i },
      {
        type: 'MOVIE',
        query: 'Resident Evil',
        year: 2026,
        yearTol: 1,
        match: /^resident evil$/i,
        fallback: {
          mediaKey: 'movie-98000003',
          type: 'MOVIE',
          source: 'TMDB',
          externalId: 98000003,
          title: 'Resident Evil',
          originalTitle: 'Resident Evil',
          releaseDate: '2026-09-18T00:00:00.000Z',
          year: 2026,
          upcoming: false,
          releaseWindow: null,
          overview: 'Directed by Zach Cregger, this live-action reboot returns Capcom’s biohazard survival-horror saga to its claustrophobic roots as a courier is caught inside a sudden outbreak.',
          posterUrl: null,
          backdropUrl: null,
          genres: ['Horror', 'Science Fiction', 'Action'],
          runtimeMinutes: null,
          directors: ['Zach Cregger'],
          originalLanguage: 'en',
        },
      },
      // CGI animated films
      { type: 'MOVIE', query: 'Resident Evil: Degeneration', year: 2008, match: /degeneration/i },
      { type: 'MOVIE', query: 'Resident Evil: Damnation', year: 2012, match: /damnation/i },
      { type: 'MOVIE', query: 'Resident Evil: Vendetta', year: 2017, match: /vendetta/i },
      { type: 'MOVIE', query: 'Resident Evil: Death Island', year: 2023, match: /death island/i },
      // TV series
      { type: 'TV', query: 'Resident Evil: Infinite Darkness', year: 2021, match: /infinite darkness/i },
      { type: 'TV', query: 'Resident Evil', year: 2022, match: /^resident evil$/i },
    ],
  },
  'the-witcher': {
    autoLink: [/^the witcher\b/i, /\bthronebreaker\b/i, /\bgwent: the witcher\b/i],
    entries: [
      // Games
      { type: 'GAME', query: 'The Witcher', year: 2007, yearTol: 1, match: /^the witcher(\s*enhanced edition)?$/i },
      { type: 'GAME', query: 'The Witcher 2: Assassins of Kings', year: 2011, yearTol: 1, match: /witcher 2/i },
      { type: 'GAME', query: 'The Witcher 3: Wild Hunt', year: 2015, match: /^the witcher 3:\s*wild hunt$/i },
      { type: 'GAME', query: 'The Witcher 3 Hearts of Stone', year: 2015, match: /hearts of stone/i },
      { type: 'GAME', query: 'The Witcher 3 Blood and Wine', year: 2016, match: /blood and wine/i },
      { type: 'GAME', query: 'GWENT: The Witcher Card Game', year: 2018, yearTol: 2, match: /^gwent.*witcher card game$/i },
      { type: 'GAME', query: 'Thronebreaker: The Witcher Tales', year: 2018, match: /thronebreaker/i },
      {
        type: 'GAME',
        query: 'The Witcher 4',
        year: 2028,
        yearTol: 3,
        allowNullYear: true,
        match: /^the witcher\s*(iv|4|\(a new saga begins\))/i,
        overrides: { title: 'The Witcher IV', year: 2028, releaseDate: null, upcoming: true, releaseWindow: '2028' },
        fallback: {
          mediaKey: 'game-98000004',
          type: 'GAME',
          source: 'RAWG',
          externalId: 98000004,
          title: 'The Witcher IV',
          originalTitle: 'The Witcher IV',
          releaseDate: null,
          year: 2028,
          upcoming: true,
          releaseWindow: '2028',
          overview: 'A single-player open-world RPG from CD PROJEKT RED beginning a new saga on the Continent with Ciri as the protagonist stepping into her own path as a monster slayer.',
          posterUrl: null,
          backdropUrl: null,
          genres: ['Action', 'RPG', 'Adventure'],
          platforms: ['PC', 'PlayStation 5', 'Xbox Series S/X'],
          developers: ['CD PROJEKT RED'],
          avgPlaytimeHours: null,
        },
      },
      // Films
      { type: 'MOVIE', query: 'The Hexer', year: 2001, match: /hexer|wiedźmin/i },
      { type: 'MOVIE', query: 'The Witcher: Nightmare of the Wolf', year: 2021, match: /nightmare of the wolf/i },
      { type: 'MOVIE', query: 'The Witcher: Sirens of the Deep', year: 2025, match: /sirens of the deep/i },
      {
        type: 'MOVIE',
        query: 'The Rats: A Witcher Tale',
        year: 2025,
        yearTol: 1,
        match: /rats.*witcher/i,
        fallback: {
          mediaKey: 'movie-98000005',
          type: 'MOVIE',
          source: 'TMDB',
          externalId: 98000005,
          title: 'The Rats: A Witcher Tale',
          originalTitle: 'The Rats: A Witcher Tale',
          releaseDate: '2025-10-30T00:00:00.000Z',
          year: 2025,
          upcoming: false,
          releaseWindow: null,
          overview: 'To pull off an impossible heist against the largest crime ring in the kingdom, six teenage misfits known as the Rats team up with a washed-up witcher.',
          posterUrl: null,
          backdropUrl: null,
          genres: ['Fantasy', 'Action', 'Adventure'],
          runtimeMinutes: 82,
          directors: ['Mairzee Almas'],
          originalLanguage: 'en',
        },
      },
      // TV series
      { type: 'TV', query: 'Wiedźmin', year: 2002, match: /hexer|wiedźmin|witcher/i },
      { type: 'TV', query: 'The Witcher', year: 2019, match: /^the witcher$/i },
      { type: 'TV', query: 'The Witcher: Blood Origin', year: 2022, match: /blood origin/i },
    ],
  },
  'the-last-of-us': {
    autoLink: [/^the last of us\b/i],
    entries: [
      // Games
      { type: 'GAME', query: 'The Last of Us', year: 2013, match: /^the last of us$/i },
      { type: 'GAME', query: 'The Last of Us: Left Behind', year: 2014, match: /left behind/i },
      { type: 'GAME', query: 'The Last of Us Remastered', year: 2014, match: /^the last of us remastered$/i },
      { type: 'GAME', query: 'The Last of Us Part II', year: 2020, match: /^the last of us part ii$/i },
      { type: 'GAME', query: 'The Last of Us Part I', year: 2022, match: /^the last of us part i$/i },
      { type: 'GAME', query: 'The Last of Us Part II Remastered', year: 2024, match: /part ii remastered/i },
      // Official documentaries (films)
      { type: 'MOVIE', query: 'Grounded: Making The Last of Us', year: 2013, yearTol: 1, match: /grounded.*last of us/i },
      { type: 'MOVIE', query: 'Grounded II: Making The Last of Us Part II', year: 2024, match: /grounded ii/i },
      // TV series
      { type: 'TV', query: 'The Last of Us', year: 2023, match: /^the last of us$/i },
    ],
  },
  cyberpunk: {
    autoLink: [/^cyberpunk 2077\b/i, /^cyberpunk: edgerunners\b/i],
    entries: [
      // Games
      { type: 'GAME', query: 'Cyberpunk 2077', year: 2020, match: /^cyberpunk 2077$/i },
      { type: 'GAME', query: 'Cyberpunk 2077: Phantom Liberty', year: 2023, match: /phantom liberty/i },
      // TV series
      { type: 'TV', query: 'Cyberpunk: Edgerunners', year: 2022, match: /edgerunners/i },
    ],
  },
  'the-walking-dead': {
    entries: [
      { type: 'TV', query: 'The Walking Dead', year: 2010, match: /^the walking dead$/i },
      { type: 'TV', query: 'Fear the Walking Dead', year: 2015, match: /fear the walking dead/i },
      { type: 'TV', query: 'The Walking Dead: Dead City', year: 2023, match: /dead city/i },
      { type: 'TV', query: 'The Walking Dead: Daryl Dixon', year: 2023, match: /daryl dixon/i },
      { type: 'TV', query: 'The Walking Dead: The Ones Who Live', year: 2024, match: /ones who live/i },
      { type: 'GAME', query: 'The Walking Dead: Season 1', year: 2012, yearTol: 1, match: /^the walking dead(\s*:?\s*season\s*(1|one))?$/i },
      { type: 'GAME', query: 'The Walking Dead: Season Two', year: 2013, yearTol: 1, match: /walking dead.*season\s*(2|two)/i },
      { type: 'GAME', query: 'The Walking Dead: A New Frontier', year: 2016, yearTol: 1, match: /a new frontier/i },
      { type: 'GAME', query: 'The Walking Dead: The Final Season', year: 2018, yearTol: 1, match: /the final season/i },
      { type: 'GAME', query: 'The Walking Dead: Saints & Sinners', year: 2020, yearTol: 1, match: /saints.*sinners/i },
    ],
  },
  'spider-man': {
    entries: [
      { type: 'TV', query: 'Spider-Man', year: 1994, match: /^spider-man/i },
      { type: 'MOVIE', query: 'Spider-Man', year: 2002, match: /^spider-man$/i },
      { type: 'MOVIE', query: 'Spider-Man 2', year: 2004, match: /^spider-man 2$/i },
      { type: 'MOVIE', query: 'Spider-Man 3', year: 2007, match: /^spider-man 3$/i },
      { type: 'TV', query: 'The Spectacular Spider-Man', year: 2008, match: /spectacular spider-man/i },
      { type: 'MOVIE', query: 'The Amazing Spider-Man', year: 2012, match: /^the amazing spider-man$/i },
      { type: 'MOVIE', query: 'The Amazing Spider-Man 2', year: 2014, match: /amazing spider-man 2/i },
      { type: 'MOVIE', query: 'Spider-Man: Homecoming', year: 2017, match: /homecoming/i },
      { type: 'GAME', query: "Marvel's Spider-Man", year: 2018, match: /spider-man/i },
      { type: 'MOVIE', query: 'Spider-Man: Into the Spider-Verse', year: 2018, match: /into the spider-verse/i },
      { type: 'MOVIE', query: 'Spider-Man: Far From Home', year: 2019, match: /far from home/i },
      { type: 'GAME', query: "Marvel's Spider-Man: Miles Morales", year: 2020, match: /miles morales/i },
      { type: 'MOVIE', query: 'Spider-Man: No Way Home', year: 2021, match: /no way home/i },
      { type: 'MOVIE', query: 'Spider-Man: Across the Spider-Verse', year: 2023, match: /across the spider-verse/i },
      { type: 'GAME', query: "Marvel's Spider-Man 2", year: 2023, match: /spider-man 2/i },
    ],
  },
  batman: {
    entries: [
      { type: 'MOVIE', query: 'Batman', year: 1989, match: /^batman$/i },
      { type: 'MOVIE', query: 'Batman Returns', year: 1992, match: /^batman returns$/i },
      { type: 'TV', query: 'Batman: The Animated Series', year: 1992, match: /animated series/i },
      { type: 'MOVIE', query: 'Batman Begins', year: 2005, match: /^batman begins$/i },
      { type: 'MOVIE', query: 'The Dark Knight', year: 2008, match: /^the dark knight$/i },
      { type: 'GAME', query: 'Batman: Arkham Asylum', year: 2009, yearTol: 1, match: /arkham asylum/i },
      { type: 'GAME', query: 'Batman: Arkham City', year: 2011, yearTol: 1, match: /arkham city/i },
      { type: 'MOVIE', query: 'The Dark Knight Rises', year: 2012, match: /^the dark knight rises$/i },
      { type: 'GAME', query: 'Batman: Arkham Origins', year: 2013, match: /arkham origins/i },
      { type: 'GAME', query: 'Batman: Arkham Knight', year: 2015, match: /arkham knight/i },
      { type: 'MOVIE', query: 'The Batman', year: 2022, match: /^the batman$/i },
      { type: 'TV', query: 'The Penguin', year: 2024, match: /^the penguin$/i },
    ],
  },
  'star-wars': {
    entries: [
      { type: 'MOVIE', query: 'Star Wars', year: 1977, match: /^star wars/i },
      { type: 'MOVIE', query: 'The Empire Strikes Back', year: 1980, match: /empire strikes back/i },
      { type: 'MOVIE', query: 'Return of the Jedi', year: 1983, match: /return of the jedi/i },
      { type: 'MOVIE', query: 'Star Wars: Episode I - The Phantom Menace', year: 1999, match: /phantom menace/i },
      { type: 'MOVIE', query: 'Star Wars: Episode II - Attack of the Clones', year: 2002, match: /attack of the clones/i },
      { type: 'GAME', query: 'Star Wars: Knights of the Old Republic', year: 2003, match: /knights of the old republic$/i },
      { type: 'MOVIE', query: 'Star Wars: Episode III - Revenge of the Sith', year: 2005, match: /revenge of the sith/i },
      { type: 'TV', query: 'Star Wars: The Clone Wars', year: 2008, match: /clone wars/i },
      { type: 'MOVIE', query: 'Star Wars: The Force Awakens', year: 2015, match: /force awakens/i },
      { type: 'MOVIE', query: 'Rogue One: A Star Wars Story', year: 2016, match: /rogue one/i },
      { type: 'MOVIE', query: 'Star Wars: The Last Jedi', year: 2017, match: /last jedi/i },
      { type: 'TV', query: 'The Mandalorian', year: 2019, match: /^the mandalorian$/i },
      { type: 'GAME', query: 'Star Wars Jedi: Fallen Order', year: 2019, match: /fallen order/i },
      { type: 'MOVIE', query: 'Star Wars: The Rise of Skywalker', year: 2019, match: /rise of skywalker/i },
      { type: 'TV', query: 'Andor', year: 2022, match: /^andor$/i },
      { type: 'GAME', query: 'Star Wars Jedi: Survivor', year: 2023, match: /jedi.*survivor/i },
    ],
  },
  'the-lord-of-the-rings': {
    entries: [
      { type: 'MOVIE', query: 'The Lord of the Rings: The Fellowship of the Ring', year: 2001, match: /fellowship of the ring/i },
      { type: 'MOVIE', query: 'The Lord of the Rings: The Two Towers', year: 2002, match: /two towers/i },
      { type: 'MOVIE', query: 'The Lord of the Rings: The Return of the King', year: 2003, match: /return of the king/i },
      { type: 'MOVIE', query: 'The Hobbit: An Unexpected Journey', year: 2012, match: /unexpected journey/i },
      { type: 'MOVIE', query: 'The Hobbit: The Desolation of Smaug', year: 2013, match: /desolation of smaug/i },
      { type: 'GAME', query: 'Middle-earth: Shadow of Mordor', year: 2014, match: /shadow of mordor/i },
      { type: 'MOVIE', query: 'The Hobbit: The Battle of the Five Armies', year: 2014, match: /battle of the five armies/i },
      { type: 'GAME', query: 'Middle-earth: Shadow of War', year: 2017, match: /shadow of war/i },
      { type: 'TV', query: 'The Lord of the Rings: The Rings of Power', year: 2022, match: /rings of power/i },
      { type: 'MOVIE', query: 'The Lord of the Rings: The War of the Rohirrim', year: 2024, match: /war of the rohirrim/i },
    ],
  },
  'silent-hill': {
    entries: [
      { type: 'GAME', query: 'Silent Hill', year: 1999, match: /^silent hill(\s*\(1999\))?$/i },
      { type: 'GAME', query: 'Silent Hill 2', year: 2001, match: /^silent hill 2(\s*\(2001\))?$/i },
      { type: 'GAME', query: 'Silent Hill 3', year: 2003, match: /^silent hill 3$/i },
      { type: 'GAME', query: 'Silent Hill 4: The Room', year: 2004, match: /silent hill 4/i },
      { type: 'MOVIE', query: 'Silent Hill', year: 2006, match: /^silent hill$/i },
      { type: 'MOVIE', query: 'Silent Hill: Revelation', year: 2012, match: /revelation/i },
      { type: 'GAME', query: 'Silent Hill 2', year: 2024, match: /^silent hill 2(\s*\(2024\)|\s*remake)?$/i },
      {
        type: 'GAME',
        query: 'Silent Hill f',
        year: 2025,
        yearTol: 1,
        allowNullYear: true,
        match: /^silent hill\s*f$/i,
        fallback: {
          mediaKey: 'game-98000006',
          type: 'GAME',
          source: 'RAWG',
          externalId: 98000006,
          title: 'Silent Hill f',
          originalTitle: 'Silent Hill f',
          releaseDate: '2025-09-25T00:00:00.000Z',
          year: 2025,
          upcoming: false,
          releaseWindow: null,
          overview: 'Set in 1960s rural Japan and penned by Ryukishi07, Silent Hill f reimagines psychological survival horror through eerie floral corruption and folklore.',
          posterUrl: null,
          backdropUrl: null,
          genres: ['Horror', 'Adventure', 'Action'],
          platforms: ['PC', 'PlayStation 5', 'Xbox Series S/X'],
          developers: ['NeoBards Entertainment'],
          avgPlaytimeHours: 14,
        },
      },
    ],
  },
  fallout: {
    entries: [
      { type: 'GAME', query: 'Fallout', year: 1997, match: /^fallout(\s*:?\s*a post nuclear role playing game)?$/i },
      { type: 'GAME', query: 'Fallout 2', year: 1998, match: /^fallout 2/i },
      { type: 'GAME', query: 'Fallout 3', year: 2008, match: /^fallout 3$/i },
      { type: 'GAME', query: 'Fallout: New Vegas', year: 2010, match: /new vegas/i },
      { type: 'GAME', query: 'Fallout 4', year: 2015, match: /^fallout 4$/i },
      { type: 'GAME', query: 'Fallout 76', year: 2018, match: /^fallout 76$/i },
      { type: 'TV', query: 'Fallout', year: 2024, match: /^fallout$/i },
    ],
  },
  'final-fantasy': {
    entries: [
      { type: 'GAME', query: 'Final Fantasy VII', year: 1997, match: /^final fantasy vii(\s*\(1997\))?$/i },
      { type: 'GAME', query: 'Final Fantasy X', year: 2001, match: /^final fantasy x$/i },
      { type: 'MOVIE', query: 'Final Fantasy VII: Advent Children', year: 2005, match: /advent children/i },
      { type: 'GAME', query: 'Final Fantasy XIV Online', year: 2013, yearTol: 3, match: /final fantasy xiv/i },
      { type: 'MOVIE', query: 'Kingsglaive: Final Fantasy XV', year: 2016, match: /kingsglaive/i },
      { type: 'GAME', query: 'Final Fantasy VII Remake', year: 2020, match: /^final fantasy vii(\s*remake)?$/i, overrides: { title: 'Final Fantasy VII Remake' } },
      { type: 'GAME', query: 'Final Fantasy XVI', year: 2023, match: /^final fantasy xvi$/i },
      { type: 'GAME', query: 'Final Fantasy VII Rebirth', year: 2024, match: /final fantasy vii rebirth/i },
    ],
  },
  'dragon-ball': {
    entries: [
      { type: 'TV', query: 'Dragon Ball', year: 1986, match: /^dragon ball$/i },
      { type: 'TV', query: 'Dragon Ball Z', year: 1989, match: /^dragon ball z$/i },
      { type: 'TV', query: 'Dragon Ball Super', year: 2015, match: /^dragon ball super$/i },
      { type: 'GAME', query: 'Dragon Ball Xenoverse 2', year: 2016, match: /xenoverse 2/i },
      { type: 'MOVIE', query: 'Dragon Ball Super: Broly', year: 2018, match: /broly/i },
      { type: 'GAME', query: 'Dragon Ball Z: Kakarot', year: 2020, match: /kakarot/i },
      { type: 'MOVIE', query: 'Dragon Ball Super: Super Hero', year: 2022, match: /super hero/i },
      { type: 'GAME', query: 'DRAGON BALL: Sparking! ZERO', year: 2024, match: /sparking.*zero/i },
    ],
  },
  'tomb-raider': {
    entries: [
      { type: 'GAME', query: 'Tomb Raider', year: 1996, match: /^tomb raider(\s*\(1996\))?$/i },
      { type: 'MOVIE', query: 'Lara Croft: Tomb Raider', year: 2001, match: /lara croft.*tomb raider$/i },
      { type: 'MOVIE', query: 'Lara Croft: Tomb Raider - The Cradle of Life', year: 2003, match: /cradle of life/i },
      { type: 'GAME', query: 'Tomb Raider', year: 2013, match: /^tomb raider(\s*\(2013\))?$/i },
      { type: 'GAME', query: 'Rise of the Tomb Raider', year: 2015, match: /rise of the tomb raider/i },
      { type: 'MOVIE', query: 'Tomb Raider', year: 2018, match: /^tomb raider$/i },
      { type: 'GAME', query: 'Shadow of the Tomb Raider', year: 2018, match: /shadow of the tomb raider/i },
      { type: 'TV', query: 'Tomb Raider: The Legend of Lara Croft', year: 2024, match: /legend of lara croft/i },
    ],
  },
  castlevania: {
    entries: [
      { type: 'GAME', query: 'Castlevania: Rondo of Blood', year: 1993, yearTol: 2, match: /rondo of blood/i },
      { type: 'GAME', query: 'Castlevania: Symphony of the Night', year: 1997, match: /symphony of the night/i },
      { type: 'GAME', query: 'Castlevania: Lords of Shadow', year: 2010, match: /^castlevania:\s*lords of shadow$/i },
      { type: 'TV', query: 'Castlevania', year: 2017, match: /^castlevania$/i },
      { type: 'TV', query: 'Castlevania: Nocturne', year: 2023, match: /nocturne/i },
    ],
  },
  'sonic-the-hedgehog': {
    entries: [
      { type: 'GAME', query: 'Sonic the Hedgehog', year: 1991, match: /^sonic the hedgehog(\s*\(1991\))?$/i },
      { type: 'GAME', query: 'Sonic the Hedgehog 2', year: 1992, match: /^sonic the hedgehog 2$/i },
      { type: 'GAME', query: 'Sonic Adventure 2', year: 2001, match: /^sonic adventure 2$/i },
      { type: 'GAME', query: 'Sonic Mania', year: 2017, match: /^sonic mania$/i },
      { type: 'MOVIE', query: 'Sonic the Hedgehog', year: 2020, match: /^sonic the hedgehog$/i },
      { type: 'MOVIE', query: 'Sonic the Hedgehog 2', year: 2022, match: /^sonic the hedgehog 2$/i },
      { type: 'GAME', query: 'Sonic Frontiers', year: 2022, match: /^sonic frontiers$/i },
      { type: 'TV', query: 'Knuckles', year: 2024, match: /^knuckles$/i },
      { type: 'MOVIE', query: 'Sonic the Hedgehog 3', year: 2024, match: /^sonic the hedgehog 3$/i },
    ],
  },
  'super-mario': {
    entries: [
      { type: 'GAME', query: 'Super Mario 64', year: 1996, match: /^super mario 64$/i },
      { type: 'GAME', query: 'Super Mario Sunshine', year: 2002, match: /^super mario sunshine$/i },
      { type: 'GAME', query: 'Super Mario Galaxy', year: 2007, match: /^super mario galaxy$/i },
      { type: 'GAME', query: 'Super Mario Galaxy 2', year: 2010, match: /^super mario galaxy 2$/i },
      { type: 'GAME', query: 'Super Mario Odyssey', year: 2017, match: /^super mario odyssey$/i },
      { type: 'MOVIE', query: 'The Super Mario Bros. Movie', year: 2023, match: /super mario bros\.?\s*movie/i },
      { type: 'GAME', query: 'Super Mario Bros. Wonder', year: 2023, match: /super mario bros\.?\s*wonder/i },
    ],
  },
  'street-fighter': {
    entries: [
      { type: 'GAME', query: 'Street Fighter II', year: 1991, yearTol: 2, match: /^street fighter ii/i },
      { type: 'MOVIE', query: 'Street Fighter II: The Animated Movie', year: 1994, match: /animated movie|street fighter ii/i },
      { type: 'MOVIE', query: 'Street Fighter', year: 1994, match: /^street fighter$/i },
      { type: 'GAME', query: 'Street Fighter III: 3rd Strike', year: 1999, yearTol: 1, match: /3rd strike/i },
      { type: 'GAME', query: 'Street Fighter IV', year: 2008, yearTol: 1, match: /^street fighter iv$/i },
      { type: 'GAME', query: 'Street Fighter 6', year: 2023, match: /^street fighter 6$/i },
    ],
  },
  tekken: {
    entries: [
      { type: 'GAME', query: 'Tekken 3', year: 1997, yearTol: 1, match: /^tekken 3$/i },
      { type: 'GAME', query: 'Tekken 5', year: 2004, yearTol: 2, match: /^tekken 5/i },
      { type: 'MOVIE', query: 'Tekken: Blood Vengeance', year: 2011, match: /blood vengeance/i },
      { type: 'GAME', query: 'Tekken 7', year: 2015, yearTol: 2, match: /^tekken 7$/i },
      { type: 'TV', query: 'Tekken: Bloodline', year: 2022, match: /bloodline/i },
      { type: 'GAME', query: 'Tekken 8', year: 2024, match: /^tekken 8$/i },
    ],
  },
  'mortal-kombat': {
    entries: [
      { type: 'MOVIE', query: 'Mortal Kombat', year: 1995, match: /^mortal kombat$/i },
      { type: 'GAME', query: 'Mortal Kombat', year: 2011, match: /^mortal kombat(\s*\(2011\)|\s*komplete edition)?$/i },
      { type: 'GAME', query: 'Mortal Kombat X', year: 2015, match: /^mortal kombat x$/i },
      { type: 'GAME', query: 'Mortal Kombat 11', year: 2019, match: /^mortal kombat 11$/i },
      { type: 'MOVIE', query: "Mortal Kombat Legends: Scorpion's Revenge", year: 2020, match: /scorpion's revenge/i },
      { type: 'MOVIE', query: 'Mortal Kombat', year: 2021, match: /^mortal kombat$/i },
      { type: 'GAME', query: 'Mortal Kombat 1', year: 2023, match: /^mortal kombat 1$/i },
    ],
  },
  alien: {
    entries: [
      { type: 'MOVIE', query: 'Alien', year: 1979, match: /^alien$/i },
      { type: 'MOVIE', query: 'Aliens', year: 1986, match: /^aliens$/i },
      { type: 'MOVIE', query: 'Alien 3', year: 1992, match: /^alien[³3\s]/i },
      { type: 'MOVIE', query: 'Prometheus', year: 2012, match: /^prometheus$/i },
      { type: 'GAME', query: 'Alien: Isolation', year: 2014, match: /alien:\s*isolation/i },
      { type: 'MOVIE', query: 'Alien: Romulus', year: 2024, match: /romulus/i },
      { type: 'TV', query: 'Alien: Earth', year: 2025, yearTol: 1, match: /alien:\s*earth/i },
    ],
  },
  dune: {
    entries: [
      { type: 'MOVIE', query: 'Dune', year: 1984, match: /^dune$/i },
      { type: 'MOVIE', query: 'Dune', year: 2021, match: /^dune$/i },
      { type: 'GAME', query: 'Dune: Spice Wars', year: 2022, yearTol: 1, match: /spice wars/i },
      { type: 'MOVIE', query: 'Dune: Part Two', year: 2024, match: /dune:\s*part two/i },
      { type: 'TV', query: 'Dune: Prophecy', year: 2024, match: /prophecy/i },
      { type: 'GAME', query: 'Dune: Awakening', year: 2025, yearTol: 1, allowNullYear: true, match: /dune:\s*awakening/i },
    ],
  },
  'arcane-league-of-legends': {
    entries: [
      { type: 'GAME', query: 'League of Legends', year: 2009, match: /^league of legends$/i },
      { type: 'GAME', query: 'Teamfight Tactics', year: 2019, match: /teamfight tactics/i },
      { type: 'TV', query: 'Arcane', year: 2021, match: /^arcane$/i },
      { type: 'GAME', query: 'Ruined King: A League of Legends Story', year: 2021, match: /ruined king/i },
    ],
  },
  halo: {
    entries: [
      { type: 'GAME', query: 'Halo: Combat Evolved', year: 2001, match: /combat evolved/i },
      { type: 'GAME', query: 'Halo 2', year: 2004, match: /^halo 2$/i },
      { type: 'GAME', query: 'Halo 3', year: 2007, match: /^halo 3$/i },
      { type: 'GAME', query: 'Halo: Reach', year: 2010, match: /halo:\s*reach/i },
      { type: 'TV', query: 'Halo 4: Forward Unto Dawn', year: 2012, match: /forward unto dawn/i },
      { type: 'GAME', query: 'Halo Infinite', year: 2021, match: /^halo infinite$/i },
      { type: 'TV', query: 'Halo', year: 2022, match: /^halo$/i },
    ],
  },
  'god-of-war': {
    entries: [
      { type: 'GAME', query: 'God of War 2005', year: 2005, match: /^god of war(\s*i|\s*\(2005\))?$/i },
      { type: 'GAME', query: 'God of War II', year: 2007, match: /^god of war (ii|2)$/i },
      { type: 'GAME', query: 'God of War III', year: 2010, match: /^god of war (iii|3)$/i },
      { type: 'GAME', query: 'God of War', year: 2018, match: /^god of war(\s*\(2018\))?$/i },
      { type: 'MOVIE', query: 'Raising Kratos', year: 2019, match: /raising kratos/i },
      { type: 'GAME', query: 'God of War Ragnarök', year: 2022, match: /god of war.*ragnar/i },
    ],
  },
};

const NEW_FRANCHISE_HUBS = [
  { slug: 'the-walking-dead', name: 'The Walking Dead', description: 'AMC’s zombie survival saga, its spin-offs, and Telltale’s choice-driven narrative games.' },
  { slug: 'spider-man', name: 'Spider-Man', description: 'Live-action trilogies, Spider-Verse features, animated classics, and Insomniac’s open-world games.' },
  { slug: 'batman', name: 'Batman', description: 'Gotham across cinema, animated television, HBO’s underworld spin-off, and Rocksteady’s Arkham games.' },
  { slug: 'star-wars', name: 'Star Wars', description: 'The Skywalker Saga, Rogue One, prestige TV series, and landmark Jedi & Old Republic RPGs.' },
  { slug: 'the-lord-of-the-rings', name: 'The Lord of the Rings', description: 'Middle-earth across Peter Jackson’s trilogies, animated and live-action series, and Monolith’s Nemesis games.' },
  { slug: 'silent-hill', name: 'Silent Hill', description: 'Konami’s fog-drenched psychological horror games, modern revivals, and theatrical adaptations.' },
  { slug: 'fallout', name: 'Fallout', description: 'Post-nuclear RPGs from the original Wasteland classics to Bethesda’s open worlds and Amazon’s TV series.' },
  { slug: 'final-fantasy', name: 'Final Fantasy', description: 'Square Enix’s flagship JRPGs, the FFVII remake trilogy, MMO realms, and feature-length CG films.' },
  { slug: 'dragon-ball', name: 'Dragon Ball', description: 'Akira Toriyama’s martial-arts saga across anime series, theatrical films, and arena fighters.' },
  { slug: 'tomb-raider', name: 'Tomb Raider', description: 'Lara Croft’s classic and Survivor-trilogy expeditions alongside live-action films and Netflix animation.' },
  { slug: 'castlevania', name: 'Castlevania', description: 'Gothic vampire-hunting games from Rondo of Blood and Symphony of the Night to Netflix’s animated epics.' },
  { slug: 'sonic-the-hedgehog', name: 'Sonic the Hedgehog', description: 'Sega’s high-speed platformers, modern revivals, blockbuster Paramount films, and the Knuckles series.' },
  { slug: 'super-mario', name: 'Super Mario', description: 'Nintendo’s landmark 3D and 2D platformers paired with Illumination’s theatrical Mushroom Kingdom adventure.' },
  { slug: 'street-fighter', name: 'Street Fighter', description: 'Capcom’s foundational fighting games alongside the iconic 1994 animated and live-action films.' },
  { slug: 'tekken', name: 'Tekken', description: 'The Mishima saga across King of Iron Fist Tournament games, CG cinema, and Netflix anime.' },
  { slug: 'mortal-kombat', name: 'Mortal Kombat', description: 'NetherRealm’s modern fighting reboot era alongside live-action films and animated features.' },
  { slug: 'alien', name: 'Alien', description: 'Ridley Scott and James Cameron’s sci-fi horror classics, modern entries, Alien: Earth, and Alien: Isolation.' },
  { slug: 'dune', name: 'Dune', description: 'Arrakis across Lynch and Villeneuve’s epics, HBO’s Dune: Prophecy, and strategy and survival games.' },
  { slug: 'arcane-league-of-legends', name: 'Arcane / League of Legends', description: 'Runeterra across Riot’s flagship games and the Emmy-winning animated series Arcane.' },
  { slug: 'halo', name: 'Halo', description: 'Master Chief’s sci-fi shooter legacy alongside live-action web and television adaptations.' },
  { slug: 'god-of-war', name: 'God of War', description: 'Kratos’s journey from Greek mythology to the Norse realms and the Raising Kratos feature documentary.' },
];

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanTitle = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const parseYear = (d) => (typeof d === 'string' && /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : typeof d === 'number' ? d : null);
const dateKey = (m) => {
  if (typeof m.releaseDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(m.releaseDate)) return m.releaseDate.slice(0, 10);
  if (m.releaseDate instanceof Date && !Number.isNaN(m.releaseDate.getTime())) return m.releaseDate.toISOString().slice(0, 10);
  return m.year ? `${String(m.year).padStart(4, '0')}-12-31` : '9999-12-31';
};

function loadServerEnv() {
  const envPath = new URL('server/.env', ROOT);
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Za-z0-9_]+)=(.*)$/.exec(line.trim());
    if (!m || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].trim().replace(/^(['"])(.*)\1$/, '$2');
  }
}

async function fetchJson(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    } catch (err) {
      if (attempt === 1) throw err;
      await pause(1000);
    }
  }
}

async function fetchDetailRetry(mediaKey, config) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await fetchDetail(mediaKey, config);
    } catch (err) {
      if (attempt === 1) throw err;
      await pause(1000);
    }
  }
}

function scoreCandidate(cand, entry) {
  const title = cand.title || '';
  const orig = cand.originalTitle || '';
  const tol = entry.yearTol ?? 1;
  if (entry.match && !entry.match.test(title) && !entry.match.test(orig)) return -1;
  if (entry.year != null && cand.year != null && Math.abs(cand.year - entry.year) > tol) return -1;
  if (entry.year != null && cand.year == null && !entry.allowNullYear) return -1;
  let score = 0;
  if (cleanTitle(title) === cleanTitle(entry.query)) score += 60;
  else if (cleanTitle(title).startsWith(cleanTitle(entry.query))) score += 30;
  else score += 15;
  if (entry.year != null && cand.year === entry.year) score += 40;
  else if (entry.year != null && cand.year != null) score += Math.max(0, 20 - Math.abs(cand.year - entry.year) * 5);
  if (cand.hasPoster) score += 15;
  score += Math.min(20, (cand.popularity || 0) / 10);
  return score;
}

function findLocalMatch(entry, catalog) {
  let best = null;
  let bestScore = -1;
  for (const m of catalog.values()) {
    if (m.source === 'CANON') continue;
    if (m.type !== entry.type) continue;
    const s = scoreCandidate({ title: m.title, originalTitle: m.originalTitle, year: m.year, hasPoster: Boolean(m.posterUrl), popularity: 10 }, entry);
    if (s > bestScore) {
      bestScore = s;
      best = m;
    }
  }
  return best;
}

async function searchEntry(entry, config) {
  if (entry.type === 'GAME') {
    if (!config.rawgApiKey) return null;
    const url = `${RAWG}/games?key=${encodeURIComponent(config.rawgApiKey)}&search=${encodeURIComponent(entry.query)}&page_size=20`;
    const json = await fetchJson(url);
    await pause(THROTTLE_MS);
    const cands = (json.results ?? [])
      .filter((g) => Number.isInteger(g?.id) && typeof g.name === 'string')
      .map((g) => ({
        mediaKey: `game-${g.id}`,
        title: g.name,
        originalTitle: g.name_original || '',
        year: parseYear(g.released),
        hasPoster: Boolean(g.background_image),
        popularity: g.added ? Math.log10(g.added + 1) * 40 : 0,
      }));
    let best = null;
    let bestScore = -1;
    for (const c of cands) {
      const s = scoreCandidate(c, entry);
      if (s > bestScore) {
        bestScore = s;
        best = c;
      }
    }
    return best?.mediaKey ?? null;
  }

  if (!config.tmdbApiKey) return null;
  const kind = entry.type === 'MOVIE' ? 'movie' : 'tv';
  const yearParam = entry.year && (entry.yearTol ?? 1) <= 1 ? (kind === 'movie' ? `&primary_release_year=${entry.year}` : `&first_air_date_year=${entry.year}`) : '';
  const searchOnce = async (withYear) => {
    const url = `${TMDB}/search/${kind}?api_key=${encodeURIComponent(config.tmdbApiKey)}&query=${encodeURIComponent(entry.query)}&include_adult=false&language=en-US${withYear ? yearParam : ''}`;
    const json = await fetchJson(url);
    await pause(THROTTLE_MS);
    return (json.results ?? [])
      .filter((r) => Number.isInteger(r?.id))
      .map((r) => ({
        mediaKey: `${kind}-${r.id}`,
        title: kind === 'movie' ? r.title : r.name,
        originalTitle: kind === 'movie' ? r.original_title : r.original_name,
        year: parseYear(kind === 'movie' ? r.release_date : r.first_air_date),
        hasPoster: Boolean(r.poster_path),
        popularity: r.popularity || 0,
      }));
  };

  let cands = await searchOnce(Boolean(yearParam));
  let best = null;
  let bestScore = -1;
  for (const c of cands) {
    const s = scoreCandidate(c, entry);
    if (s > bestScore) {
      bestScore = s;
      best = c;
    }
  }
  if (!best && yearParam) {
    cands = await searchOnce(false);
    for (const c of cands) {
      const s = scoreCandidate(c, entry);
      if (s > bestScore) {
        bestScore = s;
        best = c;
      }
    }
  }
  return best?.mediaKey ?? null;
}

export function sortChronologically(mediaItems) {
  return [...mediaItems].sort(
    (a, b) =>
      dateKey(a).localeCompare(dateKey(b)) ||
      (TYPE_ORDER[a.type] ?? 9) - (TYPE_ORDER[b.type] ?? 9) ||
      a.title.localeCompare(b.title) ||
      a.mediaKey.localeCompare(b.mediaKey),
  );
}

async function main() {
  loadServerEnv();
  const config = {
    tmdbApiKey: process.env.TMDB_API_KEY || '',
    rawgApiKey: process.env.RAWG_API_KEY || '',
  };
  if (!config.tmdbApiKey) console.error('TMDB_API_KEY missing: skipping live TMDB franchise fetches (local catalog linking still runs).');
  if (!config.rawgApiKey) console.error('RAWG_API_KEY missing: skipping live RAWG franchise fetches (local catalog linking still runs).');

  const core = JSON.parse(readFileSync(new URL('seed/media.json', DATA_DIR), 'utf8'));
  const arcade = JSON.parse(readFileSync(new URL('seed/arcade.json', DATA_DIR), 'utf8'));
  const expanded = existsSync(EXPANDED_FILE) ? JSON.parse(readFileSync(EXPANDED_FILE, 'utf8')) : [];
  const franchises = JSON.parse(readFileSync(FRANCHISES_FILE, 'utf8'));
  const existingSlugs = new Set(franchises.map((h) => h.slug));
  for (const def of NEW_FRANCHISE_HUBS) {
    if (!existingSlugs.has(def.slug)) {
      franchises.push({ ...def, items: [] });
      existingSlugs.add(def.slug);
    }
  }

  const coreKeys = new Set(core.map((m) => m.mediaKey));
  const arcadeKeys = new Set(arcade.map((m) => m.mediaKey));
  const catalog = new Map();
  for (const m of expanded) catalog.set(m.mediaKey, m);
  for (const m of core) catalog.set(m.mediaKey, m);
  for (const m of arcade) catalog.set(m.mediaKey, m);

  const newlyFetched = [];
  const summary = [];

  for (const hub of franchises) {
    const beforeCount = hub.items.length;
    const roster = FRANCHISE_ROSTERS[hub.slug];
    const hubKeys = new Set(hub.items.map((i) => i.mediaKey).filter((k) => catalog.has(k)));

    // 1. Auto-link any matching items already in the local catalog so nothing is orphaned.
    if (roster?.autoLink?.length) {
      for (const m of catalog.values()) {
        if (m.source === 'CANON') continue;
        if (roster.autoLink.some((re) => re.test(m.title) || (m.originalTitle && re.test(m.originalTitle)))) {
          hubKeys.add(m.mediaKey);
        }
      }
    }

    // 2. Ensure every canonical entry in the franchise roster is present & hydrated.
    if (roster?.entries?.length) {
      console.log(`\nExpanding ${hub.name} (${hub.slug})...`);
      for (const entry of roster.entries) {
        const local = findLocalMatch(entry, catalog);
        if (local) {
          if (entry.overrides && !coreKeys.has(local.mediaKey)) {
            const patched = { ...local, ...entry.overrides };
            catalog.set(local.mediaKey, patched);
            newlyFetched.push(patched);
          }
          hubKeys.add(local.mediaKey);
          continue;
        }
        let doc = null;
        try {
          const mediaKey = await searchEntry(entry, config);
          if (mediaKey) {
            if (catalog.has(mediaKey)) {
              doc = catalog.get(mediaKey);
            } else {
              doc = await fetchDetailRetry(mediaKey, config);
              await pause(THROTTLE_MS);
            }
          }
        } catch (err) {
          console.error(`  ! failed [${entry.type}] ${entry.query}: ${err.message}`);
        }
        if (!doc?.title && entry.fallback) {
          doc = { ...entry.fallback };
          console.log(`  + fallback ${doc.mediaKey}: ${doc.title} (${doc.year ?? '?'}) [${doc.type}]${doc.upcoming ? ` [upcoming: ${doc.releaseWindow}]` : ''}`);
        } else if (!doc?.title) {
          console.error(`  - not found: [${entry.type}] ${entry.query} (${entry.year ?? '?'})`);
          continue;
        } else {
          if (entry.overrides) doc = { ...doc, ...entry.overrides };
          if (!catalog.has(doc.mediaKey)) {
            console.log(`  + fetched ${doc.mediaKey}: ${doc.title} (${doc.year ?? '?'}) [${doc.type}]${doc.posterUrl ? '' : ' (no poster)'}`);
          }
        }
        if (!coreKeys.has(doc.mediaKey) && !arcadeKeys.has(doc.mediaKey)) {
          catalog.set(doc.mediaKey, doc);
          newlyFetched.push(doc);
        }
        hubKeys.add(doc.mediaKey);
      }
    }

    // 3. Deduplicate and sort chronologically by release date (cap at 60 per FranchiseHub schema).
    const resolved = sortChronologically([...hubKeys].map((k) => catalog.get(k)).filter(Boolean)).slice(0, 60);
    hub.items = resolved.map((m, idx) => ({ mediaKey: m.mediaKey, order: idx + 1 }));

    const counts = resolved.reduce((acc, m) => ((acc[m.type] = (acc[m.type] || 0) + 1), acc), { GAME: 0, MOVIE: 0, TV: 0 });
    summary.push({ slug: hub.slug, name: hub.name, before: beforeCount, after: hub.items.length, counts });
  }

  // Persist expanded catalog (existing expanded + newly fetched franchise entries, excluding core & arcade).
  const expandedMap = new Map();
  for (const m of [...expanded, ...newlyFetched]) {
    if (coreKeys.has(m.mediaKey) || arcadeKeys.has(m.mediaKey)) continue;
    const clean = { ...m };
    delete clean.playable;
    expandedMap.set(clean.mediaKey, clean);
  }
  const finalExpanded = [...expandedMap.values()].sort((a, b) => a.type.localeCompare(b.type) || a.mediaKey.localeCompare(b.mediaKey));

  writeFileSync(EXPANDED_FILE, `${JSON.stringify(finalExpanded, null, 2)}\n`, 'utf8');
  writeFileSync(FRANCHISES_FILE, `${JSON.stringify(franchises, null, 2)}\n`, 'utf8');

  console.log('\n=== Franchise Expansion Summary ===');
  for (const s of summary) {
    console.log(`  ${s.name} (${s.slug}): ${s.before} -> ${s.after} (${s.counts.GAME} Games · ${s.counts.MOVIE} Films · ${s.counts.TV} TV)`);
  }
  console.log(`Newly hydrated items: ${newlyFetched.length}`);
  console.log(`Total catalog-expanded.json: ${finalExpanded.length} | Total unique catalog: ${catalog.size}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
