export interface Theme {
  ground: number[];
  rock: number;
  walls: number[];
  roofs: number[];
  gabled: boolean;
  window: { width: number; height: number; gap: number; colour: number };
  balcony: number | null;
  stone: number;
  verge: number;
  tufts: number;
  flowers: number | null;
  shutter: number | null;
  trees: { forest: [TreeKind, number][]; single: TreeKind; treeScale: number };
  alps: boolean;
  treeline: number | null;
  gardens: number;
  avenue: number | null;
}

export type TreeKind = "pine" | "spruce" | "leafy" | "olive" | "scots";

export const THEMES: Record<string, Theme> = {
  mallorca: {
    ground: [0x9aa35a, 0x4f6639, 0xc2a566, 0x9ea078, 0xa8a399, 0xe3cf98, 0x1f86a8, 0x93905a],
    rock: 0xc3b8a4,
    walls: [0xd9b27c, 0xe3c08a, 0xcfa271, 0xe8d2a8],
    roofs: [0xb8663f, 0xc2774a, 0xa95a38],
    gabled: true,
    window: { width: 0.8, height: 1.25, gap: 3, colour: 0x2b3640 },
    balcony: null,
    stone: 0xc0b095,
    verge: 0xc8b48c,
    tufts: 1,
    flowers: 0xc8402f,
    shutter: 0x2f5a46,
    trees: { forest: [["pine", 0.65], ["olive", 0.35]], single: "olive", treeScale: 0.85 },
    alps: false,
    treeline: null,
    gardens: 1.6,
    avenue: null,
  },
  berlin: {
    ground: [0x74935a, 0x45663f, 0xa9a468, 0xa3a3a0, 0x9b9a96, 0xcdbd93, 0x4a6f86, 0x7f8a5c],
    rock: 0x9b9a96,
    walls: [0xd6cbb6, 0xcdb891, 0xc2a798, 0xdad3c8, 0xa9b0b2, 0xb9a48c],
    roofs: [0x45474d, 0x55585e, 0x6e4a40],
    gabled: false,
    window: { width: 1, height: 1.8, gap: 2.4, colour: 0x39424f },
    balcony: 0x6b6e73,
    stone: 0x8d8a86,
    verge: 0xb4b2ad,
    tufts: 0.35,
    flowers: null,
    shutter: null,
    trees: { forest: [["leafy", 0.9], ["scots", 0.1]], single: "leafy", treeScale: 1 },
    alps: false,
    treeline: 0x5d7a68,
    gardens: 1,
    avenue: 13,
  },
  brandenburg: {
    ground: [0x86985a, 0x4a6040, 0xc9b66a, 0x8f9a66, 0xa89c86, 0xd8c690, 0x3f647c, 0x9a9660],
    rock: 0xa89c86,
    walls: [0xa5533d, 0xb5664a, 0xe9e0cb, 0xd8c9a8],
    roofs: [0x9c4231, 0x8a3b2e, 0x55585e],
    gabled: true,
    window: { width: 0.9, height: 1.2, gap: 2.8, colour: 0x3a4552 },
    balcony: null,
    stone: 0x9d7a66,
    verge: 0xc9b98e,
    tufts: 1,
    flowers: 0xf2d64b,
    shutter: null,
    trees: { forest: [["scots", 0.85], ["leafy", 0.15]], single: "leafy", treeScale: 1.1 },
    alps: false,
    treeline: 0x4e6b57,
    gardens: 1.6,
    avenue: null,
  },
  bavaria: {
    ground: [0x6e9c4a, 0x34583a, 0xaeb35e, 0x87a860, 0x9d968a, 0xcfc29a, 0x2f7f9e, 0x6f9a45],
    rock: 0x9d968a,
    walls: [0xfbf8ef, 0xf6efdc, 0xfdfdfa, 0xf1dfa8],
    roofs: [0x8e3f2c, 0x6f3a2a, 0xa34b32],
    gabled: true,
    window: { width: 0.85, height: 1.1, gap: 2.6, colour: 0x4a3526 },
    balcony: 0x6b4426,
    stone: 0xa8a498,
    verge: 0xb9ad92,
    tufts: 1.4,
    flowers: 0xfafaf2,
    shutter: 0x2f5a3a,
    trees: { forest: [["spruce", 0.75], ["leafy", 0.25]], single: "leafy", treeScale: 1.15 },
    alps: true,
    treeline: null,
    gardens: 1.4,
    avenue: null,
  },
};

export const themeFor = (name: string): Theme => THEMES[name] ?? THEMES.brandenburg;
