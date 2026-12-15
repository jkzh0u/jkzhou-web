// The bottles on the /fragrances shelf. Notes and note pictures are from Fragrantica, credited in
// the panel. `take` is my own note on each one.

export type Note = { name: string; img?: string };
export type Fragrance = {
  id: "swy" | "jm" | "lb" | "ns" | "ps";
  house: string;
  name: string;
  kind: string;
  year: number;
  mark?: string;
  // a pyramid of top, middle and base notes, or a single group when Fragrantica lists them flat
  notes: { label: string; items: Note[] }[];
  take: string;
  // my rating out of 5 (halves allowed), and how I wear it: seasons, when, and projection / longevity out of 5, from my own wearing
  wear?: { rating: number; seasons: string; when: string; projection: number; longevity: number };
  source: { name: string; url: string };
};

const note = (name: string, id: number): Note => ({ name, img: `https://fimgs.net/mdimg/sastojci/t.${id}.jpg` });

export const COLLECTION: Fragrance[] = [
  {
    id: "jm",
    house: "Jo Malone London",
    name: "Wood Sage & Sea Salt",
    kind: "Cologne",
    year: 2014,
    mark: "/jm-mark.png",
    notes: [
      {
        label: "fragrance notes",
        items: [note("Sea Salt", 231), note("Sage", 52), note("Grapefruit", 76), note("Ambrette (Musk Mallow)", 107), note("Seaweed", 409)],
      },
    ],
    take: "my first ever buy. it's very fresh, cool and clean, it smells like a brand new day. it's a really relaxing scent that I can smell all day without feeling overwhelmed. the sillage is extremely intimate, it barely projects at all, and on my skin it doesn't last very long either. very expensive for the performance. still, it's the one I reach for on when I just want to smell nice.",
    wear: { rating: 4.2, seasons: "spring, summer", when: "daytime, everyday", projection: 1, longevity: 2 },
    source: { name: "Fragrantica", url: "https://www.fragrantica.com/search/?query=Wood%20Sage%20%26%20Sea%20Salt" },
  },
  {
    id: "swy",
    house: "Giorgio Armani",
    name: "Stronger With You Intensely",
    kind: "Eau de Parfum",
    year: 2019,
    mark: "/swy-mark.png",
    notes: [
      { label: "top notes", items: [note("Pink Pepper", 91), note("Juniper", 142), note("Violet", 116)] },
      { label: "middle notes", items: [note("Toffee", 434), note("Cinnamon", 65), note("Lavender", 1), note("Sage", 52)] },
      { label: "base notes", items: [note("Vanilla", 74), note("Amber", 54), note("Tonka Bean", 73), note("Suede", 196)] },
    ],
    take: "my first ever winter fragrance. when I first smelled this on paper, I didn't like it. the pink pepper in the opening felt too strong to me, but over time I started enjoying it more. once it settles it's warm and sweet, all toffee and vanilla, and it works so well when it's cold out. great projection and longevity too! a couple of sprays is plenty, it fills a room.",
    wear: { rating: 4.5, seasons: "fall, winter", when: "evenings", projection: 4, longevity: 4 },
    source: {
      name: "Fragrantica",
      url: "https://www.fragrantica.com/perfume/Giorgio-Armani/Emporio-Armani-Stronger-With-You-Intensely-52802.html",
    },
  },
  {
    id: "lb",
    house: "French Avenue",
    name: "Liquid Brun",
    kind: "Eau de Parfum",
    year: 2024,
    notes: [
      { label: "top notes", items: [note("Cinnamon", 65), note("Orange Blossom", 16), note("Cardamom", 63), note("Bergamot", 75)] },
      { label: "middle notes", items: [note("Bourbon Vanilla", 74), note("Elemi", 390)] },
      { label: "base notes", items: [note("Praline", 198), note("Ambroxan", 563), note("Musk", 4), note("Guaiac Wood", 36)] },
    ],
    take: "write what you think about it here.",
    source: { name: "Fragrantica", url: "https://www.fragrantica.com/search/?query=French%20Avenue%20Liquid%20Brun" },
  },
  {
    id: "ns",
    house: "Bujairami",
    name: "NonStop",
    kind: "Extrait de Parfum",
    year: 2026,
    mark: "/ns-mark.png",
    notes: [
      { label: "top notes", items: [note("Mint", 160), note("Orange", 80), note("Lemon", 77), note("Black Currant", 132)] },
      { label: "middle notes", items: [note("Apricot", 175), note("Basil", 119), note("May Rose", 105)] },
      { label: "base notes", items: [note("Fig", 247), note("Ambergris", 524), note("Dates", 355), note("Moss", 39)] },
    ],
    take: "write what you think about it here.",
    source: { name: "Fragrantica", url: "https://www.fragrantica.com/search/?query=Bujairami%20NonStop" },
  },
  {
    id: "ps",
    house: "Bujairami",
    name: "Psycho",
    kind: "Extrait de Parfum",
    year: 2024,
    mark: "/ns-mark.png",
    notes: [
      { label: "top notes", items: [note("Grapefruit", 76), note("Bergamot", 75)] },
      { label: "middle notes", items: [{ name: "Ginger" }] },
      { label: "base notes", items: [{ name: "Citrus Accord" }, note("Musk", 4)] },
    ],
    take: "write what you think about it here.",
    source: { name: "Parfumo", url: "https://www.parfumo.com/Perfumes/bujairami/psycho" },
  },
];
