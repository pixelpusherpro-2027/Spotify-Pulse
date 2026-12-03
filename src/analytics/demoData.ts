import type {
  CleanStreamRecord,
  RawStreamEntry,
  SpotifyApiArtist,
  SpotifyApiSnapshot,
  SpotifyApiTrack,
} from './types';
import { parseRawStreamEntries } from './engine';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface CatalogArtist {
  id: string;
  name: string;
  genre: string;
  weight: number;
  cohortMonth: number; // 0 = baseline, 1..15 = discovered later
  decayMonth: number | null; // month index after which artist fades
  tracks: Array<{
    id: string;
    name: string;
    album: string;
    durationMs: number;
    year: number;
  }>;
}

const SYNTHETIC_CATALOG: CatalogArtist[] = [
  {
    id: 'art_01',
    name: 'Radiohead',
    genre: 'art rock',
    weight: 165,
    cohortMonth: 0,
    decayMonth: null,
    tracks: [
      { id: 'tr_01', name: 'Weird Fishes/Arpeggi', album: 'In Rainbows', durationMs: 318_000, year: 2007 },
      { id: 'tr_02', name: 'Reckoner', album: 'In Rainbows', durationMs: 290_000, year: 2007 },
      { id: 'tr_03', name: 'Everything In Its Right Place', album: 'Kid A', durationMs: 251_000, year: 2000 },
      { id: 'tr_04', name: 'Paranoid Android', album: 'OK Computer', durationMs: 387_000, year: 1997 },
      { id: 'tr_05', name: 'Jigsaw Falling Into Place', album: 'In Rainbows', durationMs: 249_000, year: 2007 },
    ],
  },
  {
    id: 'art_02',
    name: 'Khruangbin',
    genre: 'psychedelic funk',
    weight: 132,
    cohortMonth: 0,
    decayMonth: null,
    tracks: [
      { id: 'tr_06', name: 'Time (You and I)', album: 'Mordechai', durationMs: 342_000, year: 2020 },
      { id: 'tr_07', name: 'White Gloves', album: 'The Universe Smiles Upon You', durationMs: 218_000, year: 2015 },
      { id: 'tr_08', name: 'Maria Tambien', album: 'Con Todo El Mundo', durationMs: 191_000, year: 2018 },
      { id: 'tr_09', name: 'Evan Finds the Third Room', album: 'Con Todo El Mundo', durationMs: 240_000, year: 2018 },
    ],
  },
  {
    id: 'art_03',
    name: 'Fred again..',
    genre: 'uk electronic',
    weight: 118,
    cohortMonth: 2,
    decayMonth: null,
    tracks: [
      { id: 'tr_10', name: 'Delilah (pull me out of this)', album: 'Actual Life 3', durationMs: 251_000, year: 2022 },
      { id: 'tr_11', name: 'Marea (weve lost dancing)', album: 'Actual Life', durationMs: 285_000, year: 2021 },
      { id: 'tr_12', name: 'Danielle (smile on my face)', album: 'Actual Life 3', durationMs: 201_000, year: 2022 },
      { id: 'tr_13', name: 'ten', album: 'ten', durationMs: 184_000, year: 2023 },
    ],
  },
  {
    id: 'art_04',
    name: 'Floating Points',
    genre: 'microhouse',
    weight: 96,
    cohortMonth: 0,
    decayMonth: null,
    tracks: [
      { id: 'tr_14', name: 'Silhouettes (I, II & III)', album: 'Elaenia', durationMs: 642_000, year: 2015 },
      { id: 'tr_15', name: 'Movement 6', album: 'Promises', durationMs: 534_000, year: 2021 },
      { id: 'tr_16', name: 'LesAlpx', album: 'Crush', durationMs: 280_000, year: 2019 },
      { id: 'tr_17', name: 'Birth4000', album: 'Cascade', durationMs: 288_000, year: 2024 },
    ],
  },
  {
    id: 'art_05',
    name: 'Frank Ocean',
    genre: 'alternative r&b',
    weight: 88,
    cohortMonth: 0,
    decayMonth: null,
    tracks: [
      { id: 'tr_18', name: 'Nights', album: 'Blonde', durationMs: 307_000, year: 2016 },
      { id: 'tr_19', name: 'Pyramids', album: 'channel ORANGE', durationMs: 593_000, year: 2012 },
      { id: 'tr_20', name: 'Pink + White', album: 'Blonde', durationMs: 184_000, year: 2016 },
      { id: 'tr_21', name: 'Solo', album: 'Blonde', durationMs: 257_000, year: 2016 },
    ],
  },
  {
    id: 'art_06',
    name: 'Nujabes',
    genre: 'jazz hop',
    weight: 76,
    cohortMonth: 0,
    decayMonth: null,
    tracks: [
      { id: 'tr_22', name: 'Feather', album: 'Modal Soul', durationMs: 175_000, year: 2005 },
      { id: 'tr_23', name: 'Aruarian Dance', album: 'Samurai Champloo', durationMs: 250_000, year: 2004 },
      { id: 'tr_24', name: 'Luv(sic) pt3', album: 'Modal Soul', durationMs: 336_000, year: 2005 },
    ],
  },
  {
    id: 'art_07',
    name: 'Four Tet',
    genre: 'folktronica',
    weight: 68,
    cohortMonth: 3,
    decayMonth: null,
    tracks: [
      { id: 'tr_25', name: 'Lush', album: 'New Energy', durationMs: 308_000, year: 2017 },
      { id: 'tr_26', name: 'Two Thousand and Seventeen', album: 'New Energy', durationMs: 252_000, year: 2017 },
      { id: 'tr_27', name: 'Loved', album: 'Three', durationMs: 243_000, year: 2024 },
    ],
  },
  {
    id: 'art_08',
    name: 'PinkPantheress',
    genre: 'alt pop',
    weight: 64,
    cohortMonth: 4,
    decayMonth: null,
    tracks: [
      { id: 'tr_28', name: 'Pain', album: 'to hell with it', durationMs: 98_000, year: 2021 },
      { id: 'tr_29', name: 'Break It Off', album: 'to hell with it', durationMs: 96_000, year: 2021 },
      { id: 'tr_30', name: 'Just for me', album: 'to hell with it', durationMs: 116_000, year: 2021 },
    ],
  },
  {
    id: 'art_09',
    name: 'Miles Davis',
    genre: 'modal jazz',
    weight: 56,
    cohortMonth: 0,
    decayMonth: null,
    tracks: [
      { id: 'tr_31', name: 'So What', album: 'Kind of Blue', durationMs: 562_000, year: 1959 },
      { id: 'tr_32', name: 'Blue in Green', album: 'Kind of Blue', durationMs: 337_000, year: 1959 },
      { id: 'tr_33', name: 'In a Silent Way', album: 'In a Silent Way', durationMs: 690_000, year: 1969 },
    ],
  },
  {
    id: 'art_10',
    name: 'Tame Impala',
    genre: 'neo-psychedelia',
    weight: 52,
    cohortMonth: 0,
    decayMonth: 9,
    tracks: [
      { id: 'tr_34', name: 'Let It Happen', album: 'Currents', durationMs: 467_000, year: 2015 },
      { id: 'tr_35', name: 'The Less I Know The Better', album: 'Currents', durationMs: 216_000, year: 2015 },
      { id: 'tr_36', name: 'Apocalypse Dreams', album: 'Lonerism', durationMs: 356_000, year: 2012 },
    ],
  },
  {
    id: 'art_11',
    name: 'Mk.gee',
    genre: 'indie r&b',
    weight: 60,
    cohortMonth: 10,
    decayMonth: null,
    tracks: [
      { id: 'tr_37', name: 'Alesis', album: 'Two Star & The Dream Police', durationMs: 198_000, year: 2024 },
      { id: 'tr_38', name: 'Are You Looking Up', album: 'Two Star & The Dream Police', durationMs: 166_000, year: 2024 },
      { id: 'tr_39', name: 'Dream police', album: 'Two Star & The Dream Police', durationMs: 170_000, year: 2024 },
    ],
  },
  {
    id: 'art_12',
    name: 'Daft Punk',
    genre: 'french house',
    weight: 48,
    cohortMonth: 0,
    decayMonth: 10,
    tracks: [
      { id: 'tr_40', name: 'Digital Love', album: 'Discovery', durationMs: 301_000, year: 2001 },
      { id: 'tr_41', name: 'Giorgio by Moroder', album: 'Random Access Memories', durationMs: 544_000, year: 2013 },
      { id: 'tr_42', name: 'Veridis Quo', album: 'Discovery', durationMs: 345_000, year: 2001 },
    ],
  },
  {
    id: 'art_13',
    name: 'Sampha',
    genre: 'uk soul',
    weight: 45,
    cohortMonth: 6,
    decayMonth: null,
    tracks: [
      { id: 'tr_43', name: 'Spirit 2.0', album: 'Lahai', durationMs: 289_000, year: 2023 },
      { id: 'tr_44', name: 'Blood On Me', album: 'Process', durationMs: 246_000, year: 2017 },
      { id: 'tr_45', name: 'Suspended', album: 'Lahai', durationMs: 185_000, year: 2023 },
    ],
  },
  {
    id: 'art_14',
    name: 'Steely Dan',
    genre: 'jazz rock',
    weight: 42,
    cohortMonth: 0,
    decayMonth: null,
    tracks: [
      { id: 'tr_46', name: 'Aja', album: 'Aja', durationMs: 477_000, year: 1977 },
      { id: 'tr_47', name: 'Deacon Blues', album: 'Aja', durationMs: 457_000, year: 1977 },
      { id: 'tr_48', name: 'Peg', album: 'Aja', durationMs: 237_000, year: 1977 },
    ],
  },
  {
    id: 'art_15',
    name: 'Nia Archives',
    genre: 'jungle',
    weight: 44,
    cohortMonth: 11,
    decayMonth: null,
    tracks: [
      { id: 'tr_49', name: 'Baiana', album: 'Sunrise Bang Ur Head Against Tha Wall', durationMs: 173_000, year: 2023 },
      { id: 'tr_50', name: 'Crowded Roomz', album: 'Silence Is Loud', durationMs: 162_000, year: 2024 },
      { id: 'tr_51', name: 'Forbidden Feelingz', album: 'Forbidden Feelingz', durationMs: 158_000, year: 2022 },
    ],
  },
  {
    id: 'art_16',
    name: 'Talking Heads',
    genre: 'new wave',
    weight: 38,
    cohortMonth: 0,
    decayMonth: 11,
    tracks: [
      { id: 'tr_52', name: 'This Must Be the Place', album: 'Speaking in Tongues', durationMs: 296_000, year: 1983 },
      { id: 'tr_53', name: 'Once in a Lifetime', album: 'Remain in Light', durationMs: 259_000, year: 1980 },
    ],
  },
  {
    id: 'art_17',
    name: 'Jamie xx',
    genre: 'electronic',
    weight: 50,
    cohortMonth: 12,
    decayMonth: null,
    tracks: [
      { id: 'tr_54', name: 'Baddy On The Floor', album: 'In Waves', durationMs: 222_000, year: 2024 },
      { id: 'tr_55', name: 'Gosh', album: 'In Colour', durationMs: 291_000, year: 2015 },
      { id: 'tr_56', name: 'Treat Each Other Right', album: 'In Waves', durationMs: 241_000, year: 2024 },
    ],
  },
  {
    id: 'art_18',
    name: 'Sade',
    genre: 'sophisti-pop',
    weight: 36,
    cohortMonth: 1,
    decayMonth: null,
    tracks: [
      { id: 'tr_57', name: 'Smooth Operator', album: 'Diamond Life', durationMs: 298_000, year: 1984 },
      { id: 'tr_58', name: 'Kiss of Life', album: 'Love Deluxe', durationMs: 350_000, year: 1992 },
    ],
  },
  {
    id: 'art_19',
    name: 'BADBADNOTGOOD',
    genre: 'nu-jazz',
    weight: 34,
    cohortMonth: 5,
    decayMonth: 13,
    tracks: [
      { id: 'tr_59', name: 'Time Moves Slow', album: 'IV', durationMs: 273_000, year: 2016 },
      { id: 'tr_60', name: 'Speaking Gently', album: 'IV', durationMs: 243_000, year: 2016 },
    ],
  },
  {
    id: 'art_20',
    name: 'Tierra Whack',
    genre: 'experimental hip hop',
    weight: 35,
    cohortMonth: 7,
    decayMonth: null,
    tracks: [
      { id: 'tr_61', name: 'Hungry Hippo', album: 'Whack World', durationMs: 60_000, year: 2018 },
      { id: 'tr_62', name: 'Cable Guy', album: 'Whack World', durationMs: 60_000, year: 2018 },
      { id: 'tr_63', name: 'Flea Market', album: 'Whack World', durationMs: 60_000, year: 2018 },
    ],
  },
  {
    id: 'art_21',
    name: 'Arctic Monkeys',
    genre: 'indie rock',
    weight: 32,
    cohortMonth: 0,
    decayMonth: 7,
    tracks: [
      { id: 'tr_64', name: 'Do I Wanna Know?', album: 'AM', durationMs: 272_000, year: 2013 },
      { id: 'tr_65', name: '505', album: 'Favourite Worst Nightmare', durationMs: 253_000, year: 2007 },
    ],
  },
  {
    id: 'art_22',
    name: 'Bjork',
    genre: 'art pop',
    weight: 28,
    cohortMonth: 2,
    decayMonth: 8,
    tracks: [
      { id: 'tr_66', name: 'Joga', album: 'Homogenic', durationMs: 306_000, year: 1997 },
      { id: 'tr_67', name: 'Hyperballad', album: 'Post', durationMs: 321_000, year: 1995 },
    ],
  },
  {
    id: 'art_23',
    name: 'Dijon',
    genre: 'indie soul',
    weight: 42,
    cohortMonth: 13,
    decayMonth: null,
    tracks: [
      { id: 'tr_68', name: 'The Dress', album: 'Absolutely', durationMs: 185_000, year: 2021 },
      { id: 'tr_69', name: 'Many Times', album: 'Absolutely', durationMs: 162_000, year: 2021 },
    ],
  },
  {
    id: 'art_24',
    name: 'Aphex Twin',
    genre: 'idm',
    weight: 26,
    cohortMonth: 3,
    decayMonth: 11,
    tracks: [
      { id: 'tr_70', name: 'Xtal', album: 'Selected Ambient Works 85-92', durationMs: 294_000, year: 1992 },
      { id: 'tr_71', name: 'Avril 14th', album: 'Drukqs', durationMs: 125_000, year: 2001 },
    ],
  },
];

// Generate long-tail discovery artists for realistic Pareto / Gini / Retention half-life curves
function buildLongTailArtists(): CatalogArtist[] {
  const names = [
    'Hiatus Kaiyote', 'Yussef Dayes', 'Ryuichi Sakamoto', 'MF DOOM', 'Cleo Sol',
    'Overmono', 'Bicep', 'Men I Trust', 'Parcels', 'Tom Misch',
    'Kaytranada', 'Sault', 'Nils Frahm', 'Bonobo', 'Caribou',
    'Rival Consoles', 'Burial', 'Boards of Canada', 'Portishead', 'Massive Attack',
    'Cocteau Twins', 'My Bloody Valentine', 'Slowdive', 'Beach House', 'Alvvays',
    'Little Simz', 'Loyle Carner', 'Noname', 'Smino', 'Anderson .Paak',
    'Thundercat', 'Flying Lotus', 'Kamasi Washington', 'Ezra Collective', 'Alfa Mist',
    'Kamaal Williams', 'Jordan Rakei', 'Masego', 'Blood Orange', 'Solange',
    'Kelela', 'FKA twigs', 'Caroline Polachek', 'Charli xcx', 'Magdalena Bay',
    'A. G. Cook', 'Ross from Friends', 'Barry Can\'t Swim', 'Peggy Gou', 'Disclosure',
    'RUFUS DU SOL', 'Roisin Murphy', 'Jessie Ware', 'Jungle', 'L\'Imperatrice',
    'Polo & Pan', 'Air', 'Phoenix', 'Metronomy', 'LCD Soundsystem',
    'Interpol', 'The Strokes', 'Vampire Weekend', 'Fleet Foxes', 'Bon Iver',
    'Big Thief', 'Phoebe Bridgers', 'Mitski', 'Japanese Breakfast', 'Weyes Blood',
    'Sufjan Stevens', 'Elliott Smith', 'Nick Drake', 'Joni Mitchell', 'Fleetwood Mac',
    'Marvin Gaye', 'Stevie Wonder', 'Bill Withers', 'Herbie Hancock', 'Ahmad Jamal',
  ];

  const genres = ['indie', 'electronic', 'jazz', 'soul', 'ambient', 'alternative', 'hip hop', 'folk'];
  const years = [1971, 1974, 1979, 1986, 1991, 1994, 1998, 2003, 2008, 2012, 2016, 2019, 2021, 2023, 2024, 2025];

  return names.map((name, i) => {
    const cohortMonth = i < 18 ? 0 : 1 + (i % 16);
    // Most long-tail discoveries drop out after 1 to 5 months (producing realistic ~3-month retention half-life)
    const lifespan = i % 7 === 0 ? null : 1 + (i % 5);
    const decayMonth = lifespan === null ? null : cohortMonth + lifespan;
    const year = years[i % years.length];
    return {
      id: `tail_${i}`,
      name,
      genre: genres[i % genres.length],
      weight: Math.max(2, Math.round(22 / Math.pow(i + 1, 0.52))),
      cohortMonth,
      decayMonth,
      tracks: [
        {
          id: `ttr_${i}_a`,
          name: `${name.split(' ')[0]} Session I`,
          album: `${name} Anthology`,
          durationMs: 185_000 + (i % 6) * 28_000,
          year,
        },
        {
          id: `ttr_${i}_b`,
          name: `Midnight over ${name.split(' ')[0]}`,
          album: `${name} Anthology`,
          durationMs: 160_000 + (i % 5) * 32_000,
          year: Math.min(2025, year + 1),
        },
      ],
    };
  });
}

const FULL_CATALOG: CatalogArtist[] = [...SYNTHETIC_CATALOG, ...buildLongTailArtists()];

export interface DemoDataset {
  records: CleanStreamRecord[];
  rawEntriesCount: number;
  apiSnapshot: SpotifyApiSnapshot;
}

let cachedDemo: DemoDataset | null = null;

export function generateSyntheticDemoDataset(): DemoDataset {
  if (cachedDemo) return cachedDemo;

  const rand = mulberry32(20261201);
  const rawEntries: RawStreamEntry[] = [];

  // 18 months ending November 2026 (June 2025 -> Nov 2026)
  const startMonthUtc = Date.UTC(2025, 5, 1, 0, 0, 0); // 2025-06-01
  const totalMonths = 18;
  const platforms = ['macOS 15.1 (arm64)', 'iOS 18.2 (iPhone16,2)', 'web_player chrome', 'Sonos Cast'];
  const platformWeights = [0.46, 0.34, 0.13, 0.07];

  const pickPlatform = () => {
    const r = rand();
    let acc = 0;
    for (let i = 0; i < platforms.length; i++) {
      acc += platformWeights[i];
      if (r <= acc) return platforms[i];
    }
    return platforms[0];
  };

  // Weighted circadian hour picker (weekday focus peaks 10-12 & 14-17; weekend peaks 11-14 & 20-23)
  const pickHour = (isWeekend: boolean): number => {
    const weights = isWeekend
      ? [2, 1, 0.5, 0.3, 0.2, 0.2, 0.5, 1, 2, 4, 7, 10, 11, 10, 8, 7, 6, 7, 9, 12, 15, 16, 13, 7]
      : [1.5, 0.8, 0.3, 0.2, 0.2, 0.5, 1.5, 4, 8, 12, 16, 15, 10, 11, 15, 16, 14, 11, 9, 8, 9, 8, 5, 2.5];
    const total = weights.reduce((a, b) => a + b, 0);
    let r = rand() * total;
    for (let h = 0; h < 24; h++) {
      r -= weights[h];
      if (r <= 0) return h;
    }
    return 14;
  };

  // Generate ~3,700 realistic music plays + 35 podcast entries (which cleaning filters out)
  for (let m = 0; m < totalMonths; m++) {
    const monthDate = new Date(startMonthUtc);
    monthDate.setUTCMonth(monthDate.getUTCMonth() + m);
    const year = monthDate.getUTCFullYear();
    const month = monthDate.getUTCMonth();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

    // Eligible artists in month m
    const eligible = FULL_CATALOG.filter((a) => {
      if (a.cohortMonth > m) return false;
      if (a.decayMonth !== null && m > a.decayMonth) return rand() < 0.08;
      return true;
    });

    const artistWeights = eligible.map((a) => {
      let w = a.weight;
      // Boost newly discovered artists in their arrival month
      if (a.cohortMonth === m && m > 0) w *= 2.4;
      // Boost rising artists in recent months
      if ((a.name === 'Mk.gee' || a.name === 'Nia Archives' || a.name === 'Jamie xx' || a.name === 'Dijon') && m >= 13) {
        w *= 1.8;
      }
      return w;
    });
    const totalW = artistWeights.reduce((a, b) => a + b, 0);

    const pickArtist = () => {
      let r = rand() * totalW;
      for (let i = 0; i < eligible.length; i++) {
        r -= artistWeights[i];
        if (r <= 0) return eligible[i];
      }
      return eligible[0];
    };

    // ~24-30 sessions per month
    const sessionsThisMonth = 24 + Math.floor(rand() * 7);
    for (let s = 0; s < sessionsThisMonth; s++) {
      const day = 1 + Math.floor(rand() * daysInMonth);
      const probeDate = new Date(year, month, day, 12, 0, 0);
      const isWeekend = probeDate.getDay() === 0 || probeDate.getDay() === 6;
      const startHour = pickHour(isWeekend);
      const startMin = Math.floor(rand() * 55);
      let cursorMs = new Date(year, month, day, startHour, startMin, Math.floor(rand() * 50)).getTime();

      const tracksInSession = 4 + Math.floor(rand() * 9);
      const sessionShuffle = rand() < 0.36;
      const sessionPlatform = pickPlatform();

      for (let t = 0; t < tracksInSession; t++) {
        const artist = pickArtist();
        const track = artist.tracks[Math.floor(rand() * artist.tracks.length)];

        // Determine reason_start
        let reasonStart = 'trackdone';
        if (t === 0) {
          const r0 = rand();
          reasonStart = r0 < 0.56 ? 'clickrow' : r0 < 0.82 ? 'playbtn' : 'remote';
        } else {
          const rt = rand();
          if (sessionShuffle) {
            reasonStart = rt < 0.44 ? 'trackdone' : rt < 0.78 ? 'fwdbtn' : rt < 0.93 ? 'clickrow' : 'remote';
          } else {
            reasonStart = rt < 0.66 ? 'trackdone' : rt < 0.80 ? 'clickrow' : rt < 0.94 ? 'fwdbtn' : 'playbtn';
          }
        }

        // Realistic skip probability depending on shuffle & reason_start
        let skipProb = 0.14;
        if (sessionShuffle) skipProb += 0.17;
        if (reasonStart === 'fwdbtn') skipProb += 0.24;
        if (reasonStart === 'clickrow') skipProb -= 0.08;
        if (reasonStart === 'playbtn') skipProb -= 0.04;
        if (reasonStart === 'remote') skipProb += 0.05;
        skipProb = Math.max(0.04, Math.min(0.68, skipProb));

        const skipped = rand() < skipProb;
        let msPlayed: number;
        let reasonEnd: string;

        if (skipped) {
          // Exponentially clustered early skips (many <30s, some 30-110s)
          const earlyDraw = rand();
          if (earlyDraw < 0.52) {
            msPlayed = Math.round((3 + rand() * 25) * 1000);
          } else if (earlyDraw < 0.82) {
            msPlayed = Math.round((28 + rand() * 62) * 1000);
          } else {
            msPlayed = Math.round((90 + rand() * Math.max(30, track.durationMs / 1000 - 110)) * 1000);
          }
          msPlayed = Math.min(msPlayed, Math.max(4000, track.durationMs - 8000));
          reasonEnd = 'fwdbtn';
        } else {
          msPlayed = Math.round(track.durationMs * (0.94 + rand() * 0.06));
          reasonEnd = 'trackdone';
        }

        rawEntries.push({
          ts: new Date(cursorMs).toISOString(),
          ms_played: msPlayed,
          master_metadata_track_name: track.name,
          master_metadata_album_artist_name: artist.name,
          master_metadata_album_album_name: track.album,
          platform: sessionPlatform,
          shuffle: sessionShuffle,
          skipped,
          reason_start: reasonStart,
          reason_end: reasonEnd,
          release_year: track.year,
        });

        cursorMs += msPlayed + 1500;
      }
    }

    // Add 2 podcast rows per month (to exercise null track_name data cleaning)
    rawEntries.push({
      ts: new Date(year, month, 12, 8, 30, 0).toISOString(),
      ms_played: 1_840_000,
      master_metadata_track_name: null,
      master_metadata_album_artist_name: null,
      master_metadata_album_album_name: null,
      platform: 'iOS 18.2 (iPhone16,2)',
      shuffle: false,
      skipped: false,
      reason_start: 'playbtn',
      reason_end: 'trackdone',
    });
  }

  // Inject deliberate, authentic Micro-Loop / Reference Listening clusters (>= 3 consecutive plays)
  const microLoopScenarios = [
    {
      date: new Date(2026, 9, 14, 15, 10, 0),
      track: 'Weird Fishes/Arpeggi',
      artist: 'Radiohead',
      album: 'In Rainbows',
      ms: 318_000,
      year: 2007,
      repeats: 6,
      platform: 'macOS 15.1 (arm64)',
    },
    {
      date: new Date(2026, 8, 22, 21, 20, 0),
      track: 'Alesis',
      artist: 'Mk.gee',
      album: 'Two Star & The Dream Police',
      ms: 198_000,
      year: 2024,
      repeats: 5,
      platform: 'macOS 15.1 (arm64)',
    },
    {
      date: new Date(2026, 10, 4, 11, 5, 0),
      track: 'Pain',
      artist: 'PinkPantheress',
      album: 'to hell with it',
      ms: 98_000,
      year: 2021,
      repeats: 7,
      platform: 'iOS 18.2 (iPhone16,2)',
    },
    {
      date: new Date(2026, 7, 19, 16, 40, 0),
      track: 'Aja',
      artist: 'Steely Dan',
      album: 'Aja',
      ms: 477_000,
      year: 1977,
      repeats: 4,
      platform: 'macOS 15.1 (arm64)',
    },
    {
      date: new Date(2026, 10, 18, 22, 15, 0),
      track: 'Delilah (pull me out of this)',
      artist: 'Fred again..',
      album: 'Actual Life 3',
      ms: 251_000,
      year: 2022,
      repeats: 4,
      platform: 'iOS 18.2 (iPhone16,2)',
    },
    {
      date: new Date(2026, 6, 8, 10, 30, 0),
      track: 'Feather',
      artist: 'Nujabes',
      album: 'Modal Soul',
      ms: 175_000,
      year: 2005,
      repeats: 4,
      platform: 'web_player chrome',
    },
  ];

  for (const loop of microLoopScenarios) {
    let cursor = loop.date.getTime();
    for (let k = 0; k < loop.repeats; k++) {
      rawEntries.push({
        ts: new Date(cursor).toISOString(),
        ms_played: loop.ms,
        master_metadata_track_name: loop.track,
        master_metadata_album_artist_name: loop.artist,
        master_metadata_album_album_name: loop.album,
        platform: loop.platform,
        shuffle: false,
        skipped: false,
        reason_start: k === 0 ? 'clickrow' : 'trackdone',
        reason_end: 'trackdone',
        release_year: loop.year,
      });
      cursor += loop.ms + 1000;
    }
  }

  const records = parseRawStreamEntries(rawEntries);

  // Build matching Mode A Spotify API Snapshot with explicit Rising / Evergreen / Decaying rank drift
  const toApiArtist = (name: string): SpotifyApiArtist => {
    const found = FULL_CATALOG.find((a) => a.name === name);
    return {
      id: found?.id ?? name.toLowerCase().replace(/\s+/g, '_'),
      name,
      genres: found ? [found.genre] : ['alternative'],
    };
  };

  const longArtistNames = [
    'Radiohead', 'Khruangbin', 'Frank Ocean', 'Floating Points', 'Tame Impala',
    'Nujabes', 'Daft Punk', 'Miles Davis', 'Steely Dan', 'Talking Heads',
    'Arctic Monkeys', 'Fred again..', 'Four Tet', 'Sade', 'Bjork',
    'BADBADNOTGOOD', 'PinkPantheress', 'Aphex Twin', 'Sampha', 'Tierra Whack',
  ];
  const medArtistNames = [
    'Radiohead', 'Khruangbin', 'Fred again..', 'Floating Points', 'Frank Ocean',
    'Four Tet', 'PinkPantheress', 'Nujabes', 'Sampha', 'Miles Davis',
    'Steely Dan', 'Mk.gee', 'Tame Impala', 'Sade', 'Daft Punk',
    'Tierra Whack', 'Nia Archives', 'BADBADNOTGOOD', 'Talking Heads', 'Jamie xx',
  ];
  const shortArtistNames = [
    'Radiohead', 'Mk.gee', 'Fred again..', 'Khruangbin', 'Jamie xx',
    'Nia Archives', 'Floating Points', 'Dijon', 'PinkPantheress', 'Frank Ocean',
    'Four Tet', 'Sampha', 'Nujabes', 'Steely Dan', 'Miles Davis',
    'Sade', 'Tierra Whack', 'Overmono', 'Barry Can\'t Swim', 'Magdalena Bay',
  ];

  const allCatalogTracks: SpotifyApiTrack[] = FULL_CATALOG.flatMap((a, artistIdx) =>
    a.tracks.map((t, trackIdx) => {
      // Spread saved-track added_at dates deterministically across 2023-01 to 2026-11
      const totalSpanMonths = 47;
      const monthOffset = Math.min(
        totalSpanMonths - 1,
        Math.max(
          0,
          a.cohortMonth > 0
            ? 24 + Math.min(22, a.cohortMonth + (trackIdx % 3))
            : Math.floor(((artistIdx * 7 + trackIdx * 11) % totalSpanMonths))
        )
      );
      const addedDate = new Date(Date.UTC(2023, monthOffset, 4 + ((artistIdx + trackIdx * 5) % 23), 18, 20, 0));
      return {
        id: t.id,
        name: t.name,
        artistName: a.name,
        artists: [a.name],
        albumId: `alb_${a.id}_${t.album.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        albumName: t.album,
        releaseDate: `${t.year}-05-15`,
        releaseYear: t.year,
        durationMs: t.durationMs,
        addedAt: addedDate.toISOString(),
      };
    })
  );

  // Add realistic catalog depth variations so Artist Catalog Depth contrasts Evergreen, Rising, Decaying & Outside Top-50 artists
  const extraDepthTracks: SpotifyApiTrack[] = [];
  const depthSpecs: Array<{ artist: string; album: string; year: number; extraCount: number; startYear: number }> = [
    { artist: 'Radiohead', album: 'A Moon Shaped Pool', year: 2016, extraCount: 14, startYear: 2023 },
    { artist: 'Khruangbin', album: 'A LA SALA', year: 2024, extraCount: 11, startYear: 2024 },
    { artist: 'Frank Ocean', album: 'channel ORANGE', year: 2012, extraCount: 9, startYear: 2023 },
    { artist: 'Floating Points', album: 'Cascade', year: 2024, extraCount: 8, startYear: 2024 },
    { artist: 'Fred again..', album: 'ten days', year: 2024, extraCount: 10, startYear: 2024 },
    { artist: 'Mk.gee', album: 'Two Star & The Dream Police', year: 2024, extraCount: 9, startYear: 2025 },
    { artist: 'Steely Dan', album: 'Gaucho', year: 1980, extraCount: 8, startYear: 2023 },
    { artist: 'Miles Davis', album: 'Bitches Brew', year: 1970, extraCount: 7, startYear: 2023 },
    { artist: 'Tame Impala', album: 'The Slow Rush', year: 2020, extraCount: 10, startYear: 2023 },
    { artist: 'Daft Punk', album: 'Homework', year: 1997, extraCount: 8, startYear: 2023 },
    { artist: 'Nujabes', album: 'Metaphorical Music', year: 2003, extraCount: 6, startYear: 2024 },
    { artist: 'Jamie xx', album: 'In Waves', year: 2024, extraCount: 7, startYear: 2025 },
    { artist: 'Nia Archives', album: 'Silence Is Loud', year: 2024, extraCount: 6, startYear: 2025 },
    // High saved-track artists outside Top-50 ("Deep Archive")
    { artist: 'Ryuichi Sakamoto', album: '12', year: 2023, extraCount: 12, startYear: 2023 },
    { artist: 'Boards of Canada', album: 'Music Has the Right to Children', year: 1998, extraCount: 11, startYear: 2024 },
    { artist: 'Nils Frahm', album: 'All Melody', year: 2018, extraCount: 9, startYear: 2024 },
  ];

  depthSpecs.forEach((spec, sIdx) => {
    for (let k = 0; k < spec.extraCount; k++) {
      const mOff = (sIdx * 3 + k * 2) % 12;
      const yr = Math.min(2026, spec.startYear + Math.floor((k + sIdx) / 6));
      const addedDate = new Date(Date.UTC(yr, yr === 2026 ? Math.min(10, mOff) : mOff, 5 + ((k * 3) % 22), 14, 0, 0));
      extraDepthTracks.push({
        id: `depth_${sIdx}_${k}`,
        name: `${spec.album} Cut ${k + 1}`,
        artistName: spec.artist,
        artists: [spec.artist],
        albumId: `alb_depth_${sIdx}`,
        albumName: spec.album,
        releaseDate: `${spec.year}-06-01`,
        releaseYear: spec.year,
        durationMs: 215_000 + (k % 5) * 24_000,
        addedAt: addedDate.toISOString(),
      });
    }
  });

  const demoSavedTracks: SpotifyApiTrack[] = [...allCatalogTracks, ...extraDepthTracks];

  // Build deduplicated saved albums list
  const albumMap = new Map<string, SpotifyApiTrack[]>();
  for (const t of demoSavedTracks) {
    const key = t.albumId || `${t.albumName}|||${t.artistName}`;
    if (!albumMap.has(key)) albumMap.set(key, []);
    albumMap.get(key)!.push(t);
  }

  const demoSavedAlbums = Array.from(albumMap.entries())
    .slice(0, 48)
    .map(([albumId, tracks]) => ({
      id: albumId,
      name: tracks[0].albumName,
      artistName: tracks[0].artistName,
      artists: [tracks[0].artistName],
      releaseDate: tracks[0].releaseDate,
      releaseYear: tracks[0].releaseYear,
      totalTracks: Math.max(tracks.length, 8),
      addedAt: tracks[0].addedAt ?? '2024-03-15T12:00:00.000Z',
      tracks,
    }));

  const demoFollowedArtists: SpotifyApiArtist[] = [
    ...longArtistNames.slice(0, 14),
    'Mk.gee',
    'Nia Archives',
    'Jamie xx',
    'Dijon',
    'Ryuichi Sakamoto',
    'Boards of Canada',
    'Nils Frahm',
    'Hiatus Kaiyote',
    'Yussef Dayes',
    'Cleo Sol',
    'Overmono',
    'Kaytranada',
  ]
    .filter((v, idx, arr) => arr.indexOf(v) === idx)
    .map(toApiArtist);

  const demoOwnedPlaylists = [
    {
      id: 'pl_late_night',
      name: 'Late Night Studio References',
      ownerId: 'demo_analyst_01',
      ownerName: 'Demo Analyst Profile',
      collaborative: false,
      totalReportedItems: 26,
      tracks: demoSavedTracks.slice(0, 26),
    },
    {
      id: 'pl_focus_groove',
      name: 'Deep Work / Instrumental Grooves',
      ownerId: 'demo_analyst_01',
      ownerName: 'Demo Analyst Profile',
      collaborative: false,
      totalReportedItems: 24,
      tracks: [
        ...demoSavedTracks.slice(18, 36),
        // Add 6 playlist-only tracks not in savedTracks to verify cross-source deduplication
        ...Array.from({ length: 6 }, (_, i) => ({
          id: `pl_only_${i}`,
          name: `Studio Tape Sketch ${i + 1}`,
          artistName: i % 2 === 0 ? 'Khruangbin' : 'Yussef Dayes',
          artists: [i % 2 === 0 ? 'Khruangbin' : 'Yussef Dayes'],
          albumId: `alb_pl_only_${i}`,
          albumName: `Live Session Vol. ${i + 1}`,
          releaseDate: '2025-02-10',
          releaseYear: 2025,
          durationMs: 245_000,
          addedAt: `2025-0${i + 3}-14T20:00:00.000Z`,
        })),
      ],
    },
    {
      id: 'pl_collab_crate',
      name: 'Weekend Crate Digging (Collab)',
      ownerId: 'friend_curator_99',
      ownerName: 'Studio Partner',
      collaborative: true,
      totalReportedItems: 18,
      tracks: demoSavedTracks.slice(50, 68),
    },
  ];

  const pickTrackByName = (name: string): SpotifyApiTrack =>
    allCatalogTracks.find((t) => t.name === name) ?? allCatalogTracks[0];

  const apiSnapshot: SpotifyApiSnapshot = {
    fetchedAt: new Date(2026, 11, 1, 22, 30, 0).toISOString(),
    userId: 'demo_analyst_01',
    userDisplayName: 'Demo Analyst Profile',
    topArtists: {
      long_term: longArtistNames.map(toApiArtist),
      medium_term: medArtistNames.map(toApiArtist),
      short_term: shortArtistNames.map(toApiArtist),
    },
    topTracks: {
      long_term: [
        'Weird Fishes/Arpeggi', 'Time (You and I)', 'Nights', 'Silhouettes (I, II & III)',
        'Let It Happen', 'Feather', 'Digital Love', 'So What', 'Aja', 'This Must Be the Place',
      ].map(pickTrackByName),
      medium_term: [
        'Weird Fishes/Arpeggi', 'Delilah (pull me out of this)', 'Time (You and I)', 'Pain',
        'Alesis', 'Nights', 'Lush', 'Spirit 2.0', 'Aja', 'Movement 6',
      ].map(pickTrackByName),
      short_term: [
        'Alesis', 'Weird Fishes/Arpeggi', 'Baddy On The Floor', 'Delilah (pull me out of this)',
        'Crowded Roomz', 'The Dress', 'Pain', 'Birth4000', 'Time (You and I)', 'Spirit 2.0',
      ].map(pickTrackByName),
    },
    recentlyPlayed: records.slice(-50).reverse().map((r, idx) => ({
      playedAt: r.isoTs,
      track: {
        id: `recent_${idx}`,
        name: r.trackName,
        artistName: r.artistName,
        artists: [r.artistName],
        albumName: r.albumName,
        releaseDate: `${r.releaseYear ?? 2020}-01-01`,
        releaseYear: r.releaseYear,
        durationMs: r.msPlayed,
      },
    })),
    savedTracks: demoSavedTracks,
    savedAlbums: demoSavedAlbums,
    savedAlbumsCount: demoSavedAlbums.length,
    savedAlbumYears: demoSavedAlbums
      .map((a) => a.releaseYear)
      .filter((y): y is number => y !== null),
    followedArtists: demoFollowedArtists,
    ownedPlaylists: demoOwnedPlaylists,
  };

  cachedDemo = {
    records,
    rawEntriesCount: rawEntries.length,
    apiSnapshot,
  };
  return cachedDemo;
}
